"""Base entities for the ASUSTOR integration."""

from __future__ import annotations

from collections.abc import Awaitable, Callable, Iterable, Mapping
from typing import Any, override

from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity import Entity, EntityDescription
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .aioasustor import (
    App,
    AsustorAdmClient,
    AsustorBusyError,
    AsustorError,
    BackupJob,
    DataSource,
    Disk,
    NasData,
    SyncConnection,
)
from .const import DOMAIN
from .coordinator import AsustorConfigEntry, AsustorCoordinator

type Collection[T] = Callable[[NasData], Mapping[str, T]]


def volumes(data: NasData) -> Mapping[str, Any]:
    """Volumes by key."""
    return data.volumes


def disks(data: NasData) -> Mapping[str, Disk]:
    """Drives by key."""
    return data.disks


def interfaces(data: NasData) -> Mapping[str, Any]:
    """Network ports by key (MAC address without colons)."""
    return data.interfaces


def apps(data: NasData) -> Mapping[str, App]:
    """Installed App Central apps by package name."""
    return data.apps


def backups(data: NasData) -> Mapping[str, BackupJob]:
    """Backup jobs by kind and name."""
    return data.backups


def sync_connections(data: NasData) -> Mapping[str, SyncConnection]:
    """DataSync Center connections by connection id."""
    return data.sync_connections


def fans(data: NasData) -> Mapping[str, int]:
    """Fan speeds by fan number."""
    return data.resources.fans


def cores(data: NasData) -> Mapping[str, float]:
    """CPU core usage by core number, counting from 1."""
    return {
        str(index): usage
        for index, usage in enumerate(data.resources.cpu_core_usage, start=1)
    }


def disk_device_id(serial: str, disk_key: str) -> str:
    """Device registry identifier of a drive."""
    return f"{serial}_disk_{disk_key}"


class AsustorEntity(CoordinatorEntity[AsustorCoordinator]):
    """An entity that belongs to the NAS itself."""

    _attr_has_entity_name = True

    def __init__(
        self,
        coordinator: AsustorCoordinator,
        description: EntityDescription,
        key_suffix: str | None = None,
    ) -> None:
        """Attach the entity to the NAS device."""
        super().__init__(coordinator)
        self.entity_description = description
        serial = coordinator.serial
        unique = f"{serial}_{description.key}"
        if key_suffix:
            unique = f"{unique}_{key_suffix}"
        self._attr_unique_id = unique
        self._attr_device_info = DeviceInfo(identifiers={(DOMAIN, serial)})


class AsustorItemEntity[T](AsustorEntity):
    """An entity for one item of a collection: a volume, port, fan or core."""

    def __init__(
        self,
        coordinator: AsustorCoordinator,
        description: EntityDescription,
        collection: Collection[T],
        item_key: str,
        placeholders: dict[str, str] | None = None,
    ) -> None:
        """Remember which item this entity follows."""
        super().__init__(coordinator, description, item_key)
        self._collection = collection
        self.item_key = item_key
        if placeholders:
            self._attr_translation_placeholders = placeholders

    @property
    def item(self) -> T:
        """The current reading of the item."""
        return self._collection(self.coordinator.data)[self.item_key]

    @property
    @override
    def available(self) -> bool:
        """Unavailable while the item is missing (a pulled drive, a gone port)."""
        return super().available and self.item_key in self._collection(
            self.coordinator.data
        )


class AsustorDiskEntity(AsustorItemEntity[Disk]):
    """An entity of one drive, shown under the drive's own device."""

    def __init__(
        self,
        coordinator: AsustorCoordinator,
        description: EntityDescription,
        disk_key: str,
    ) -> None:
        """Attach the entity to the drive's device, under the NAS."""
        super().__init__(coordinator, description, disks, disk_key)
        disk = coordinator.data.disks[disk_key]
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, disk_device_id(coordinator.serial, disk_key))},
            manufacturer=drive_maker(disk.model),
            model=disk.model,
            name=f"{coordinator.config_entry.title} {disk.bay}",
            serial_number=disk.serial,
            sw_version=disk.firmware,
        )
        if coordinator.device_id is not None:
            self._attr_device_info["via_device_id"] = coordinator.device_id


@callback
def async_sync_disk_devices(
    hass: HomeAssistant, coordinator: AsustorCoordinator
) -> None:
    """Keep each drive's device in step with the drive now in its bay.

    Entities only describe their device when they are added, so a drive
    swapped into the same bay would otherwise keep the old model and serial.
    """
    # SNMP's drive table has no serial or firmware: while it stands in for
    # ADM, nothing can tell that another drive is in the bay.
    if coordinator.data.sources.get("disks") is DataSource.SNMP:
        return
    registry = dr.async_get(hass)
    entry_id = coordinator.config_entry.entry_id
    for key, disk in coordinator.data.disks.items():
        device = registry.async_get_device_by_identifier(
            (DOMAIN, disk_device_id(coordinator.serial, key)), entry_id
        )
        if device is None:
            continue
        maker = drive_maker(disk.model)
        current = (device.model, device.serial_number, device.manufacturer)
        if current != (disk.model, disk.serial, maker) or (
            disk.firmware is not None and device.sw_version != disk.firmware
        ):
            registry.async_update_device(
                device.id,
                model=disk.model,
                serial_number=disk.serial,
                manufacturer=maker,
                sw_version=disk.firmware or device.sw_version,
            )


@callback
def async_add_for_each[T](
    entry: AsustorConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
    collection: Collection[T],
    create: Callable[[str], Iterable[Entity]],
) -> None:
    """Add entities for every item now, and for new items as they appear."""
    coordinator = entry.runtime_data
    known: set[str] = set()

    @callback
    def _add_new() -> None:
        data: NasData | None = coordinator.data  # None until the first refresh
        if data is None:
            return
        new = [key for key in collection(data) if key not in known]
        if not new:
            return
        known.update(new)
        async_add_entities(entity for key in new for entity in create(key))

    _add_new()
    entry.async_on_unload(coordinator.async_add_listener(_add_new))


def adm_client(coordinator: AsustorCoordinator) -> AsustorAdmClient:
    """The ADM client, which every action needs."""
    if coordinator.adm is None:  # pragma: no cover - ADM is always set up
        raise HomeAssistantError(
            translation_domain=DOMAIN, translation_key="adm_required"
        )
    return coordinator.adm


async def async_run_action(action: Awaitable[None]) -> None:
    """Run an action on the NAS and explain failures to the user."""
    try:
        await action
    except AsustorBusyError as err:
        raise HomeAssistantError(
            translation_domain=DOMAIN,
            translation_key="nas_busy",
            translation_placeholders={"task": err.task or ""},
        ) from err
    except AsustorError as err:
        raise HomeAssistantError(
            translation_domain=DOMAIN,
            translation_key="action_failed",
            translation_placeholders={"error": str(err)},
        ) from err


DRIVE_MAKERS = {
    "samsung": "Samsung",
    "wd": "Western Digital",
    "wdc": "Western Digital",
    "wd_black": "Western Digital",
    "seagate": "Seagate",
    "st": "Seagate",
    "crucial": "Crucial",
    "ct": "Crucial",
    "kingston": "Kingston",
    "intel": "Intel",
    "sk": "SK hynix",
    "toshiba": "Toshiba",
    "kioxia": "KIOXIA",
    "sabrent": "Sabrent",
    "teamgroup": "TEAMGROUP",
    "lexar": "Lexar",
    "solidigm": "Solidigm",
    "micron": "Micron",
    "corsair": "Corsair",
    "hgst": "HGST",
}


def drive_maker(model: str | None) -> str | None:
    """Best effort: the first word of a drive model usually names the maker."""
    if not model:
        return None
    return DRIVE_MAKERS.get(model.split()[0].lower())
