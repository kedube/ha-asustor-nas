"""Binary sensors for an ASUSTOR NAS."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, override

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
    BinarySensorEntityDescription,
)
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .aioasustor import Disk, NasData, NetworkInterface, Volume
from .coordinator import AsustorConfigEntry, AsustorCoordinator
from .entity import (
    AsustorDiskEntity,
    AsustorEntity,
    AsustorItemEntity,
    async_add_for_each,
    disks,
    interfaces,
    volumes,
)

PARALLEL_UPDATES = 0


@dataclass(frozen=True, kw_only=True)
class AsustorBinarySensorDescription(BinarySensorEntityDescription):
    """A binary sensor of the NAS itself."""

    value_fn: Callable[[NasData], bool | None]
    exists_fn: Callable[[NasData], bool] = lambda _: True


@dataclass(frozen=True, kw_only=True)
class AsustorItemBinarySensorDescription[T](BinarySensorEntityDescription):
    """A binary sensor of one volume, drive or port."""

    value_fn: Callable[[T], bool | None]
    exists_fn: Callable[[T], bool] = lambda _: True


def _disk_problem(disk: Disk) -> bool | None:
    """A drive has a problem if S.M.A.R.T. or ADM says so."""
    smart = disk.smart_ok
    status = disk.status.lower() if disk.status else None
    if smart is None and status is None:
        return None
    return smart is False or status == "abnormal"


NAS_BINARY_SENSORS: tuple[AsustorBinarySensorDescription, ...] = (
    AsustorBinarySensorDescription(
        key="ups_on_battery",
        translation_key="ups_on_battery",
        value_fn=lambda data: data.ups.on_battery if data.ups else None,
        exists_fn=lambda data: data.ups is not None and data.ups.on_battery is not None,
    ),
)

VOLUME_BINARY_SENSOR = AsustorItemBinarySensorDescription[Volume](
    key="volume_degraded",
    translation_key="volume_degraded",
    device_class=BinarySensorDeviceClass.PROBLEM,
    value_fn=lambda volume: volume.degraded,
)

DISK_BINARY_SENSOR = AsustorItemBinarySensorDescription[Disk](
    key="disk_problem",
    translation_key="disk_problem",
    device_class=BinarySensorDeviceClass.PROBLEM,
    value_fn=_disk_problem,
)

PORT_BINARY_SENSOR = AsustorItemBinarySensorDescription[NetworkInterface](
    key="network_link",
    translation_key="network_link",
    device_class=BinarySensorDeviceClass.CONNECTIVITY,
    entity_category=EntityCategory.DIAGNOSTIC,
    value_fn=lambda port: port.link_up,
    exists_fn=lambda port: port.link_up is not None,
)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: AsustorConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up binary sensors for one NAS."""
    coordinator = entry.runtime_data

    async_add_entities(
        AsustorBinarySensor(coordinator, description)
        for description in NAS_BINARY_SENSORS
        if description.exists_fn(coordinator.data)
    )

    def _volume(key: str) -> list[AsustorItemBinarySensor[Any]]:
        name = coordinator.data.volumes[key].name
        return [
            AsustorItemBinarySensor(
                coordinator, VOLUME_BINARY_SENSOR, volumes, key, {"volume": name}
            )
        ]

    def _disk(key: str) -> list[AsustorDiskBinarySensor]:
        return [AsustorDiskBinarySensor(coordinator, DISK_BINARY_SENSOR, key)]

    def _port(key: str) -> list[AsustorItemBinarySensor[Any]]:
        port = coordinator.data.interfaces[key]
        if not PORT_BINARY_SENSOR.exists_fn(port):
            return []
        return [
            AsustorItemBinarySensor(
                coordinator, PORT_BINARY_SENSOR, interfaces, key, {"port": port.name}
            )
        ]

    async_add_for_each(entry, async_add_entities, volumes, _volume)
    async_add_for_each(entry, async_add_entities, disks, _disk)
    async_add_for_each(entry, async_add_entities, interfaces, _port)


class AsustorBinarySensor(AsustorEntity, BinarySensorEntity):
    """A binary sensor of the NAS itself."""

    entity_description: AsustorBinarySensorDescription

    @property
    @override
    def is_on(self) -> bool | None:
        """Current state."""
        return self.entity_description.value_fn(self.coordinator.data)


class AsustorItemBinarySensor[T](AsustorItemEntity[T], BinarySensorEntity):
    """A binary sensor of one volume or port."""

    entity_description: AsustorItemBinarySensorDescription[T]

    def __init__(
        self,
        coordinator: AsustorCoordinator,
        description: AsustorItemBinarySensorDescription[T],
        collection: Callable[[NasData], Any],
        item_key: str,
        placeholders: dict[str, str],
    ) -> None:
        """Follow one item of a collection."""
        super().__init__(coordinator, description, collection, item_key, placeholders)

    @property
    @override
    def is_on(self) -> bool | None:
        """Current state."""
        return self.entity_description.value_fn(self.item)


class AsustorDiskBinarySensor(AsustorDiskEntity, BinarySensorEntity):
    """A binary sensor of one drive."""

    entity_description: AsustorItemBinarySensorDescription[Disk]

    @property
    @override
    def is_on(self) -> bool | None:
        """Current state."""
        return self.entity_description.value_fn(self.item)
