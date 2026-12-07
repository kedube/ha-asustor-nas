"""Polling coordinator for one ASUSTOR NAS."""

from __future__ import annotations

import logging
from typing import override

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers import issue_registry as ir
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .aioasustor import (
    AsustorAuthenticationError,
    AsustorError,
    AsustorNas,
    NasData,
)
from .const import BOOT_TIME_TOLERANCE, DOMAIN, UPDATE_INTERVAL

_LOGGER = logging.getLogger(__name__)

type AsustorConfigEntry = ConfigEntry[AsustorCoordinator]


class AsustorCoordinator(DataUpdateCoordinator[NasData]):
    """Polls the NAS and hands the merged readings to every entity."""

    config_entry: AsustorConfigEntry

    def __init__(
        self, hass: HomeAssistant, entry: AsustorConfigEntry, nas: AsustorNas
    ) -> None:
        """Set up polling for one NAS."""
        super().__init__(
            hass,
            _LOGGER,
            config_entry=entry,
            name=f"{DOMAIN} {entry.title}",
            update_interval=UPDATE_INTERVAL,
        )
        self.nas = nas

    @property
    def serial(self) -> str:
        """Serial number of the NAS; the config entry's unique ID."""
        assert self.config_entry.unique_id is not None
        return self.config_entry.unique_id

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
        if self.data is None:
            return
        previous = self.data.system.boot_time
        current = data.system.boot_time
        if (
            previous is not None
            and current is not None
            and abs(current - previous) < BOOT_TIME_TOLERANCE
        ):
            data.system.boot_time = previous
