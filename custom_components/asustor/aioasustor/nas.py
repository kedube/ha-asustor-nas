"""One NAS, read through the ADM web API, SNMP, or both.

When both sources are set up, ADM is the primary source and SNMP fills in
whatever ADM did not return. If ADM fails for a poll (for example because a
firmware update changed an endpoint), SNMP alone keeps the readings coming.
Authentication errors from ADM are never hidden this way: they surface so
the user can fix the credentials.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, fields, replace
from datetime import datetime, timedelta
import logging
from time import monotonic
from typing import Any, Protocol

from .exceptions import AsustorAuthenticationError, AsustorError
from .models import (
    DataSource,
    Disk,
    NasData,
    NetworkInterface,
    Resources,
    SourceData,
    SystemInfo,
)

_LOGGER = logging.getLogger(__name__)

# Sections that are collections of items with keys (and so, entities).
COLLECTIONS = ("disks", "volumes", "interfaces")

# SNMP uptime is a 32-bit counter of hundredths of a second: it wraps to 0
# after about 497 days, which would look like a reboot.
UPTIME_WRAP = timedelta(seconds=2**32 / 100)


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
    return value is None or value in ([], {})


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
    pair the wrong values. Ports are the exception: both sources key them by
    MAC address, so ADM's ports get SNMP's byte counters.
    """
    if primary is None and secondary is None:
        raise ValueError("At least one source is needed")
    if primary is not None:
        first, second = primary, secondary
    else:
        assert secondary is not None  # noqa: S101 - checked above
        first, second = secondary, None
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
    if sources.get("interfaces") is not DataSource.SNMP and second is not None:
        _add_byte_counters(data.interfaces, second.interfaces or {})

    if first.ups_supported:
        data.ups = first.ups
        sources["ups"] = primary_source
    elif second is not None and second.ups_supported:
        data.ups = second.ups
        sources["ups"] = DataSource.SNMP

    # Apps, backup jobs, DataSync Center and firmware only exist in the ADM
    # web API.
    if primary is not None:
        for section in ("apps", "backups", "sync_connections"):
            if (items := getattr(primary, section)) is not None:
                setattr(data, section, items)
                sources[section] = DataSource.ADM
        if primary.firmware is not None:
            data.firmware = primary.firmware
            sources["firmware"] = DataSource.ADM

    data.sources = sources
    return data


def _add_byte_counters(
    ports: dict[str, NetworkInterface], others: dict[str, NetworkInterface]
) -> None:
    """Give ports without byte counters (ADM's) those of the other source.

    ADM reports each port's rates but not how much it has moved in all;
    SNMP has those counters. Both sources key ports by MAC address.
    """
    for key, port in ports.items():
        other = others.get(key)
        if other is None or port.rx_bytes is not None or port.tx_bytes is not None:
            continue
        port.rx_bytes = other.rx_bytes
        port.tx_bytes = other.tx_bytes
        port.sampled_at = other.sampled_at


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
        # Keys of each collection the last time ADM provided it.
        self._adm_keys: dict[str, set[str]] = {}
        # ADM's key and name for each drive, by ADM's drive number.
        self._adm_drives: dict[int, tuple[str, str]] = {}
        self.last_errors: dict[DataSource, AsustorError] = {}

    def _failed(self, source: DataSource, err: AsustorError) -> None:
        if source not in self.last_errors:
            _LOGGER.warning("Reading the NAS over %s failed: %s", source, err)
        self.last_errors[source] = err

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
            self._failed(source, err)
            return None
        except Exception as err:
            # A bug in one source must not take the other one down with it.
            _LOGGER.exception("Unexpected error reading the NAS over %s", source)
            self._failed(source, AsustorError(f"Unexpected error: {err!r}"))
            return None
        if source in self.last_errors:
            _LOGGER.info("Reading the NAS over %s works again", source)
            self.last_errors.pop(source)
        return data

    async def async_update(self) -> NasData:
        """Poll every configured source and merge the results."""
        # return_exceptions: let both reads finish (no orphaned task) and
        # decide afterwards; an authentication error still wins.
        results = await asyncio.gather(
            self._read(DataSource.ADM, self.adm),
            self._read(DataSource.SNMP, self.snmp),
            return_exceptions=True,
        )
        adm_data, snmp_data = results
        if isinstance(adm_data, BaseException):
            raise adm_data
        if isinstance(snmp_data, BaseException):
            raise snmp_data
        if adm_data is None and snmp_data is None:
            # Every source failed: report the primary source's error.
            error = self.last_errors.get(DataSource.ADM) or self.last_errors.get(
                DataSource.SNMP
            )
            raise error or AsustorError("No data source returned data")
        data = merge_sources(adm_data, snmp_data)
        self._keep_known_items(data)
        self._add_rates(data.interfaces)
        return data

    def _keep_known_items(self, data: NasData) -> None:
        """When SNMP stands in for ADM, show only items ADM also reported.

        The two sources may name an item differently. Without this, every
        switch between them would add new entities and devices for the other
        spelling. Drives get ADM's names back through ADM's drive numbers;
        volumes and ports have the same keys in both. Until ADM has answered
        once, SNMP cannot tell which item is which, so it shows none.
        """
        if self.adm is None:
            return
        for section in COLLECTIONS:
            items: dict[str, Any] = getattr(data, section)
            source = data.sources.get(section)
            if source is DataSource.ADM:
                self._adm_keys[section] = set(items)
                if section == "disks":
                    self._adm_drives = {
                        disk.number: (key, disk.bay)
                        for key, disk in items.items()
                        if disk.number is not None
                    }
            elif source is DataSource.SNMP:
                if section == "disks":
                    items = self._with_adm_names(items)
                known = self._adm_keys.get(section, set())
                setattr(
                    data,
                    section,
                    {key: item for key, item in items.items() if key in known},
                )

    def _with_adm_names(self, disks: dict[str, Disk]) -> dict[str, Disk]:
        """Give SNMP's drives the key and name ADM uses for them."""
        renamed: dict[str, Disk] = {}
        for key, disk in disks.items():
            adm = self._adm_drives.get(disk.number) if disk.number is not None else None
            if adm is None:
                renamed[key] = disk
            else:
                renamed[adm[0]] = replace(disk, key=adm[0], bay=adm[1])
        return renamed

    def _add_rates(self, interfaces: dict[str, NetworkInterface]) -> None:
        """Turn byte counters into bytes per second since the last sample.

        Interfaces that already carry a rate (ADM reports rates directly)
        are left alone. A counter that went down (reboot, wrap) gives no rate
        for that poll rather than a bogus spike. The time base is when the
        counters were read, not when this poll finished, so a slow SNMP walk
        does not skew the result.
        """
        now = monotonic()
        for key, port in interfaces.items():
            at = port.sampled_at if port.sampled_at is not None else now
            previous = self._counters.get(key)
            self._counters[key] = _Counter(at, port.rx_bytes, port.tx_bytes)
            if previous is None or at <= previous.at:
                continue
            elapsed = at - previous.at
            if port.rx_rate is None:
                port.rx_rate = _rate(previous.rx, port.rx_bytes, elapsed)
            if port.tx_rate is None:
                port.tx_rate = _rate(previous.tx, port.tx_bytes, elapsed)


def _rate(before: int | None, after: int | None, elapsed: float) -> float | None:
    if before is None or after is None or after < before:
        return None
    return round((after - before) / elapsed, 1)


def same_boot(
    previous: datetime,
    current: datetime,
    tolerance: timedelta = timedelta(seconds=60),
) -> bool:
    """Whether two boot times describe the same boot.

    They match when they are within ``tolerance``, or when they differ by a
    whole number of SNMP uptime wraps (about 497 days each).
    """
    difference = abs(current - previous)
    wraps = round(difference / UPTIME_WRAP)
    return abs(difference - wraps * UPTIME_WRAP) < tolerance
