"""Polling coordinator for one ASUSTOR NAS."""

from __future__ import annotations

import logging
from typing import override

from yarl import URL

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import CONF_HOST, CONF_PORT, CONF_SSL
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers import issue_registry as ir
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .aioasustor import (
    AsustorAdmClient,
    AsustorAuthenticationError,
    AsustorError,
    AsustorNas,
    NasData,
)
from .aioasustor.nas import same_boot
from .const import BOOT_TIME_TOLERANCE, DEFAULT_HTTPS_PORT, DOMAIN, UPDATE_INTERVAL

_LOGGER = logging.getLogger(__name__)

type AsustorConfigEntry = ConfigEntry[AsustorCoordinator]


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
        # Device registry id of the NAS, set once its device is registered.
        self.device_id: str | None = None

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
        self._steady_boot_time(data)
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

    def _steady_boot_time(self, data: NasData) -> None:
        """Keep the last boot time unless it really moved (a reboot)."""
        last: NasData | None = self.data  # None before the first refresh
        if last is None:
            return
        previous = last.system.boot_time
        current = data.system.boot_time
        if (
            previous is not None
            and current is not None
            and same_boot(previous, current, BOOT_TIME_TOLERANCE)
        ):
            data.system.boot_time = previous
