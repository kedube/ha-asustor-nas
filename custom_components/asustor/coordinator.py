"""Polling coordinator for one ASUSTOR NAS."""

from __future__ import annotations

from datetime import datetime
import logging
from typing import override

from yarl import URL

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import CONF_HOST, CONF_PORT, CONF_SSL
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers import issue_registry as ir
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed
from homeassistant.util import dt as dt_util

from .aioasustor import (
    AsustorAdmClient,
    AsustorAuthenticationError,
    AsustorError,
    AsustorNas,
    DataSource,
    NasData,
)
from .const import DEFAULT_HTTPS_PORT, DOMAIN, SNMP_FALLBACK_GRACE, UPDATE_INTERVAL

_LOGGER = logging.getLogger(__name__)

type AsustorConfigEntry = ConfigEntry[AsustorCoordinator]

# Readings that come from ADM whenever it answers. SNMP standing in for any
# of them means ADM, or one of its pages, is not answering. (A UPS can come
# from SNMP alone on models whose ADM does not report one.)
ADM_SECTIONS = ("system", "disks", "volumes", "interfaces")


class AsustorCoordinator(DataUpdateCoordinator[NasData]):
    """Polls the NAS and hands the merged readings to every entity."""

    config_entry: AsustorConfigEntry

    def __init__(
        self,
        hass: HomeAssistant,
        entry: AsustorConfigEntry,
        nas: AsustorNas,
        adm: AsustorAdmClient | None = None,
    ) -> None:
        """Set up polling for one NAS; ``adm`` is also used for actions."""
        super().__init__(
            hass,
            _LOGGER,
            config_entry=entry,
            name=f"{DOMAIN} {entry.title}",
            update_interval=UPDATE_INTERVAL,
        )
        self.nas = nas
        self.adm = adm
        # Device registry id of the NAS. Setup registers its device before
        # anything reads this.
        self.device_id: str
        # Since when SNMP has stood in for ADM, if it does.
        self._fallback_since: datetime | None = None

    @property
    def configuration_url(self) -> str:
        """Address of ADM's web interface."""
        data = self.config_entry.data
        scheme = "https" if data.get(CONF_SSL, True) else "http"
        port = int(data.get(CONF_PORT, DEFAULT_HTTPS_PORT))
        return str(URL.build(scheme=scheme, host=data[CONF_HOST], port=port))

    @property
    def serial(self) -> str:
        """Serial number of the NAS; the config entry's unique ID."""
        return self.config_entry.unique_id or ""

    @override
    async def _async_update_data(self) -> NasData:
        try:
            data = await self.nas.async_update()
        except AsustorAuthenticationError as err:
            raise ConfigEntryAuthFailed(
                translation_domain=DOMAIN, translation_key="invalid_auth"
            ) from err
        except AsustorError as err:
            raise UpdateFailed(
                translation_domain=DOMAIN,
                translation_key="update_failed",
                translation_placeholders={"error": str(err)},
            ) from err

        self._check_serial(data)
        self._report_fallback(data)
        return data

    def _check_serial(self, data: NasData) -> None:
        """Raise a repair issue if the address now answers as another NAS."""
        issue_id = f"wrong_device_{self.config_entry.entry_id}"
        if data.system.serial == self.serial:
            ir.async_delete_issue(self.hass, DOMAIN, issue_id)
            return
        ir.async_create_issue(
            self.hass,
            DOMAIN,
            issue_id,
            is_fixable=False,
            severity=ir.IssueSeverity.ERROR,
            translation_key="wrong_device",
            translation_placeholders={
                "title": self.config_entry.title,
                "expected": self.serial,
                "found": data.system.serial,
            },
        )
        raise UpdateFailed(
            translation_domain=DOMAIN,
            translation_key="wrong_device",
            translation_placeholders={
                "expected": self.serial,
                "found": data.system.serial,
            },
        )

    def _report_fallback(self, data: NasData) -> None:
        """Raise a repair issue while SNMP stands in for ADM.

        The readings keep coming over SNMP when ADM stops answering, so
        without this nothing would show it until an action failed. A short
        outage, such as ADM restarting, is not worth an issue.
        """
        issue_id = f"snmp_fallback_{self.config_entry.entry_id}"
        standing_in = sorted(
            section
            for section in ADM_SECTIONS
            if data.sources.get(section) is DataSource.SNMP
        )
        if self.nas.adm is None or not standing_in:
            self._fallback_since = None
            ir.async_delete_issue(self.hass, DOMAIN, issue_id)
            return
        now = dt_util.utcnow()
        if self._fallback_since is None:
            self._fallback_since = now
        if now - self._fallback_since < SNMP_FALLBACK_GRACE:
            return
        if ir.async_get(self.hass).async_get_issue(DOMAIN, issue_id) is None:
            error = self.nas.last_errors.get(DataSource.ADM)
            _LOGGER.warning(
                "SNMP has stood in for ADM since %s, for: %s%s",
                self._fallback_since.isoformat(timespec="seconds"),
                ", ".join(standing_in),
                f". Last ADM error: {error}" if error else "",
            )
        ir.async_create_issue(
            self.hass,
            DOMAIN,
            issue_id,
            is_fixable=False,
            severity=ir.IssueSeverity.WARNING,
            translation_key="snmp_fallback",
            translation_placeholders={"title": self.config_entry.title},
        )
