"""Buttons to restart, shut down, sleep and wake an ASUSTOR NAS."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import override

from homeassistant.components.button import (
    ButtonDeviceClass,
    ButtonEntity,
    ButtonEntityDescription,
)
from homeassistant.const import CONF_MAC, EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .aioasustor import AsustorAdmClient, NasData, async_send_magic_packet
from .coordinator import AsustorConfigEntry, AsustorCoordinator
from .entity import AsustorEntity, adm_client, async_add_for_each, async_run_action

# One action at a time: these restart or power off the whole NAS.
PARALLEL_UPDATES = 1


@dataclass(frozen=True, kw_only=True)
class AsustorButtonDescription(ButtonEntityDescription):
    """A power action of the NAS."""

    press_fn: Callable[[AsustorAdmClient], Awaitable[None]]
    exists_fn: Callable[[NasData], bool] = lambda _: True


BUTTONS: tuple[AsustorButtonDescription, ...] = (
    AsustorButtonDescription(
        key="reboot",
        device_class=ButtonDeviceClass.RESTART,
        entity_category=EntityCategory.CONFIG,
        press_fn=lambda adm: adm.async_reboot(),
    ),
    AsustorButtonDescription(
        key="shutdown",
        translation_key="shutdown",
        entity_category=EntityCategory.CONFIG,
        press_fn=lambda adm: adm.async_shutdown(),
    ),
    AsustorButtonDescription(
        key="sleep",
        translation_key="sleep",
        entity_category=EntityCategory.CONFIG,
        entity_registry_enabled_default=False,
        press_fn=lambda adm: adm.async_sleep(),
        exists_fn=lambda data: bool(data.system.can_suspend),
    ),
)

WAKE_BUTTON = ButtonEntityDescription(
    key="wake",
    translation_key="wake",
    entity_category=EntityCategory.CONFIG,
)


def wake_mac(entry: AsustorConfigEntry) -> str | None:
    """The MAC address to send Wake-on-LAN packets to, if known."""
    data = entry.runtime_data.data
    if data.system.can_wake_on_lan is False:
        return None
    mac: str | None = data.system.mac or entry.data.get(CONF_MAC)
    return mac


async def async_setup_entry(
    hass: HomeAssistant,
    entry: AsustorConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up the power buttons of one NAS."""
    coordinator = entry.runtime_data

    def _present(data: NasData) -> dict[str, AsustorButtonDescription]:
        return {desc.key: desc for desc in BUTTONS if desc.exists_fn(data)}

    def _create(key: str) -> list[AsustorButton]:
        return [AsustorButton(coordinator, _present(coordinator.data)[key])]

    async_add_for_each(entry, async_add_entities, _present, _create)
    if (mac := wake_mac(entry)) is not None:
        async_add_entities([AsustorWakeButton(coordinator, WAKE_BUTTON, mac)])


class AsustorButton(AsustorEntity, ButtonEntity):
    """Restart, shut down or sleep the NAS through ADM."""

    entity_description: AsustorButtonDescription

    @override
    async def async_press(self) -> None:
        """Ask ADM to do it; refused while a volume operation runs."""
        await async_run_action(
            self.entity_description.press_fn(adm_client(self.coordinator))
        )


class AsustorWakeButton(AsustorEntity, ButtonEntity):
    """Send a Wake-on-LAN packet; works while the NAS is off or asleep."""

    def __init__(
        self,
        coordinator: AsustorCoordinator,
        description: ButtonEntityDescription,
        mac: str,
    ) -> None:
        """Remember the MAC address to wake."""
        super().__init__(coordinator, description)
        self._mac = mac

    @property
    @override
    def available(self) -> bool:
        """Always: waking a NAS that does not answer is the point."""
        return True

    @override
    async def async_press(self) -> None:
        """Broadcast the magic packet."""
        await async_run_action(async_send_magic_packet(self._mac))
