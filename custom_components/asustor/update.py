"""Update entities for ADM and App Central apps on an ASUSTOR NAS."""

from __future__ import annotations

from typing import Any, override

from homeassistant.components.update import (
    UpdateDeviceClass,
    UpdateEntity,
    UpdateEntityDescription,
    UpdateEntityFeature,
)
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .aioasustor import App, NasData
from .coordinator import AsustorConfigEntry, AsustorCoordinator
from .entity import (
    AsustorEntity,
    AsustorItemEntity,
    adm_client,
    apps,
    async_add_for_each,
    async_run_action,
)

# Installing restarts services or the NAS: one at a time.
PARALLEL_UPDATES = 1

# App Central states in which an app is being installed or updated.
APP_INSTALLING = {"queue", "downloading", "installing"}

FIRMWARE_UPDATE = UpdateEntityDescription(
    key="firmware",
    translation_key="firmware",
    device_class=UpdateDeviceClass.FIRMWARE,
)
APP_UPDATE = UpdateEntityDescription(key="app_update", translation_key="app_update")


async def async_setup_entry(
    hass: HomeAssistant,
    entry: AsustorConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up update entities for ADM and each installed app."""
    coordinator = entry.runtime_data

    def _firmware(data: NasData) -> dict[str, None]:
        return {"firmware": None} if data.firmware is not None else {}

    def _create_firmware(_: str) -> list[AsustorFirmwareUpdate]:
        return [AsustorFirmwareUpdate(coordinator, FIRMWARE_UPDATE)]

    def _create_app(key: str) -> list[AsustorAppUpdate]:
        return [AsustorAppUpdate(coordinator, key)]

    async_add_for_each(entry, async_add_entities, _firmware, _create_firmware)
    async_add_for_each(entry, async_add_entities, apps, _create_app)


class AsustorUpdateEntity(UpdateEntity):
    """An update that shows its icon rather than the integration's logo."""

    @property
    @override
    def entity_picture(self) -> str | None:
        """None: what updates is ADM or an app, not this integration."""
        return None


class AsustorFirmwareUpdate(AsustorEntity, AsustorUpdateEntity):
    """ADM, the NAS's operating system."""

    _attr_supported_features = (
        UpdateEntityFeature.INSTALL | UpdateEntityFeature.PROGRESS
    )
    _attr_title = "ADM"

    @property
    @override
    def installed_version(self) -> str | None:
        """The running ADM version."""
        return self.coordinator.data.system.adm_version

    @property
    @override
    def latest_version(self) -> str | None:
        """The newest ADM, as ASUSTOR's server last said."""
        firmware = self.coordinator.data.firmware
        if firmware is not None and firmware.latest_version:
            return firmware.latest_version
        if self.coordinator.data.system.update_available is False:
            return self.installed_version
        return None

    @property
    @override
    def release_url(self) -> str | None:
        """ASUSTOR's release notes for the newest ADM."""
        firmware = self.coordinator.data.firmware
        return firmware.release_url if firmware is not None else None

    @property
    @override
    def in_progress(self) -> bool:
        """Whether ADM is downloading or installing an update."""
        firmware = self.coordinator.data.firmware
        return firmware is not None and firmware.updating

    @property
    @override
    def update_percentage(self) -> int | None:
        """How far the update has come."""
        firmware = self.coordinator.data.firmware
        if firmware is None or not firmware.updating:
            return None
        return firmware.update_progress

    @override
    async def async_install(
        self, version: str | None, backup: bool, **kwargs: Any
    ) -> None:
        """Download and install the newest ADM; the NAS restarts when done."""
        await async_run_action(adm_client(self.coordinator).async_update_firmware())
        await self.coordinator.async_request_refresh()


class AsustorAppUpdate(AsustorItemEntity[App], AsustorUpdateEntity):
    """One App Central app."""

    _attr_supported_features = (
        UpdateEntityFeature.INSTALL | UpdateEntityFeature.PROGRESS
    )

    def __init__(self, coordinator: AsustorCoordinator, package: str) -> None:
        """Follow one app."""
        name = coordinator.data.apps[package].name
        super().__init__(coordinator, APP_UPDATE, apps, package, {"app": name})
        self._attr_title = name

    @property
    @override
    def installed_version(self) -> str | None:
        """The installed version."""
        return self.item.installed_version

    @property
    @override
    def latest_version(self) -> str | None:
        """The newest version App Central offers."""
        return self.item.latest_version

    @property
    @override
    def release_summary(self) -> str | None:
        """What the new version changes, from App Central's release notes."""
        return self.item.release_summary

    @property
    @override
    def in_progress(self) -> bool:
        """Whether App Central is installing the app."""
        return self.item.status in APP_INSTALLING

    @property
    @override
    def update_percentage(self) -> int | None:
        """Download or install progress, when App Central reports it."""
        return self.item.progress if self.in_progress else None

    @override
    async def async_install(
        self, version: str | None, backup: bool, **kwargs: Any
    ) -> None:
        """Install the newest version from App Central."""
        await async_run_action(adm_client(self.coordinator).async_update_app(self.item))
        await self.coordinator.async_request_refresh()
