"""Switches that start and stop App Central apps on an ASUSTOR NAS."""

from __future__ import annotations

from typing import Any, override

from homeassistant.components.switch import SwitchEntity, SwitchEntityDescription
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .aioasustor import App
from .coordinator import AsustorConfigEntry, AsustorCoordinator
from .entity import (
    AsustorItemEntity,
    adm_client,
    apps,
    async_add_for_each,
    async_run_action,
)

PARALLEL_UPDATES = 1

APP_SWITCH = SwitchEntityDescription(
    key="app",
    translation_key="app",
    entity_category=EntityCategory.CONFIG,
    # A NAS can have dozens of apps; turn on the ones you want to control.
    entity_registry_enabled_default=False,
)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: AsustorConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up a switch for each installed app that can be turned off."""
    coordinator = entry.runtime_data

    def _create(key: str) -> list[AsustorAppSwitch]:
        app = coordinator.data.apps[key]
        if app.enabled is None:
            return []
        return [AsustorAppSwitch(coordinator, key)]

    async_add_for_each(entry, async_add_entities, apps, _create)


class AsustorAppSwitch(AsustorItemEntity[App], SwitchEntity):
    """On while the app is enabled (running)."""

    def __init__(self, coordinator: AsustorCoordinator, package: str) -> None:
        """Follow one app."""
        name = coordinator.data.apps[package].name
        super().__init__(coordinator, APP_SWITCH, apps, package, {"app": name})

    @property
    @override
    def is_on(self) -> bool | None:
        """Whether App Central has the app enabled."""
        return self.item.enabled

    @override
    async def async_turn_on(self, **kwargs: Any) -> None:
        """Enable the app."""
        await self._async_set(enabled=True)

    @override
    async def async_turn_off(self, **kwargs: Any) -> None:
        """Disable the app."""
        await self._async_set(enabled=False)

    async def _async_set(self, *, enabled: bool) -> None:
        adm = adm_client(self.coordinator)
        await async_run_action(adm.async_set_app_enabled(self.item.package, enabled))
        await self.coordinator.async_request_refresh()
