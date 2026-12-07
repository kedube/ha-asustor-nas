"""One NAS, read through the ADM web API, SNMP, or both.

When both sources are set up, ADM is the primary source and SNMP fills in
whatever ADM did not return. If ADM fails for a poll (for example because a
firmware update changed an endpoint), SNMP alone keeps the readings coming.
Authentication errors from ADM are never hidden this way: they surface so
the user can fix the credentials.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, fields
import logging
from time import monotonic
from typing import Any, Protocol

from .exceptions import AsustorAuthenticationError, AsustorError
from .models import (
    DataSource,
    NasData,
    NetworkInterface,
    Resources,
    SourceData,
    SystemInfo,
)

_LOGGER = logging.getLogger(__name__)


class DataProvider(Protocol):
    """Anything that can read the NAS once."""

    async def async_fetch(self) -> SourceData:
        """Read the NAS and return what this source knows."""


@dataclass(slots=True)
class _Counter:
    at: float
    rx: int | None
    tx: int | None


def _empty(value: Any) -> bool:
    return value is None or value == [] or value == {}


def fill_missing[T: (SystemInfo, Resources)](primary: T, secondary: T) -> T:
    """Copy into ``primary`` every field it lacks and ``secondary`` has."""
    for item in fields(primary):
        if _empty(getattr(primary, item.name)):
            setattr(primary, item.name, getattr(secondary, item.name))
    return primary


def merge_sources(primary: SourceData | None, secondary: SourceData | None) -> NasData:
    """Merge two sources' readings into one NasData.

    System info and resources are merged field by field. Collections (disks,
    volumes, ports) and the UPS are taken whole from one source, because the
    two sources name drives and volumes differently and mixing rows would
    pair the wrong values.
    """
    if primary is None and secondary is None:
        raise ValueError("At least one source is needed")
    first = primary or secondary
    second = secondary if primary is not None else None
    assert first is not None
    primary_source = DataSource.ADM if primary is not None else DataSource.SNMP

    system = first.system
    if second is not None:
        system = fill_missing(system, second.system)

    data = NasData(system=system)
    sources: dict[str, DataSource] = {"system": primary_source}

    resources = first.resources
    if resources is not None and second is not None and second.resources:
        resources = fill_missing(resources, second.resources)
    elif resources is None and second is not None:
        resources = second.resources
    if resources is not None:
        data.resources = resources
        sources["resources"] = (
            primary_source if first.resources is not None else DataSource.SNMP
        )

    for section in ("disks", "volumes", "interfaces"):
        value = getattr(first, section)
        source = primary_source
        if value is None and second is not None:
            value = getattr(second, section)
            source = DataSource.SNMP
        if value is not None:
            setattr(data, section, value)
            sources[section] = source

    if first.ups_supported:
        data.ups = first.ups
        sources["ups"] = primary_source
    elif second is not None and second.ups_supported:
        data.ups = second.ups
        sources["ups"] = DataSource.SNMP

    data.sources = sources
    return data


class AsustorNas:
    """Reads one NAS and keeps the state needed between polls."""

    def __init__(
        self,
        *,
        adm: DataProvider | None = None,
        snmp: DataProvider | None = None,
    ) -> None:
        """Use ADM, SNMP or both. At least one is required."""
        if adm is None and snmp is None:
            raise ValueError("Configure the ADM API, SNMP, or both")
        self.adm = adm
        self.snmp = snmp
        self._counters: dict[str, _Counter] = {}
        self.last_errors: dict[DataSource, AsustorError] = {}

    async def _read(
        self, source: DataSource, provider: DataProvider | None
    ) -> SourceData | None:
        if provider is None:
            return None
        try:
            data = await provider.async_fetch()
        except AsustorAuthenticationError:
            raise
        except AsustorError as err:
            if source not in self.last_errors:
                _LOGGER.warning("Reading the NAS over %s failed: %s", source, err)
            self.last_errors[source] = err
            return None
        if source in self.last_errors:
            _LOGGER.info("Reading the NAS over %s works again", source)
            self.last_errors.pop(source)
        return data

    async def async_update(self) -> NasData:
        """Poll every configured source and merge the results."""
        adm_data, snmp_data = await asyncio.gather(
            self._read(DataSource.ADM, self.adm),
            self._read(DataSource.SNMP, self.snmp),
        )
        if adm_data is None and snmp_data is None:
            # Every source failed: report the primary source's error.
            error = self.last_errors.get(DataSource.ADM) or self.last_errors.get(
                DataSource.SNMP
            )
            raise error or AsustorError("No data source returned data")
        data = merge_sources(adm_data, snmp_data)
        self._add_rates(data.interfaces)
        return data

    def _add_rates(self, interfaces: dict[str, NetworkInterface]) -> None:
        """Turn byte counters into bytes per second since the last poll.

        Interfaces that already carry a rate (ADM reports rates directly)
        are left alone. A counter that went down (reboot, wrap) gives no rate
        for that poll rather than a bogus spike.
        """
        now = monotonic()
        for key, port in interfaces.items():
            previous = self._counters.get(key)
            self._counters[key] = _Counter(now, port.rx_bytes, port.tx_bytes)
            if previous is None or now <= previous.at:
                continue
            elapsed = now - previous.at
            if port.rx_rate is None:
                port.rx_rate = _rate(previous.rx, port.rx_bytes, elapsed)
            if port.tx_rate is None:
                port.tx_rate = _rate(previous.tx, port.tx_bytes, elapsed)


def _rate(before: int | None, after: int | None, elapsed: float) -> float | None:
    if before is None or after is None or after < before:
        return None
    return round((after - before) / elapsed, 1)
