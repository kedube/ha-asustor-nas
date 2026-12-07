"""Sensors for an ASUSTOR NAS."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from typing import Any, override

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.const import (
    PERCENTAGE,
    REVOLUTIONS_PER_MINUTE,
    EntityCategory,
    UnitOfDataRate,
    UnitOfInformation,
    UnitOfTemperature,
    UnitOfTime,
)
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.typing import StateType

from .aioasustor import Disk, NasData, NetworkInterface, Volume
from .coordinator import AsustorConfigEntry, AsustorCoordinator
from .entity import (
    AsustorDiskEntity,
    AsustorEntity,
    AsustorItemEntity,
    async_add_for_each,
    cores,
    disks,
    fans,
    interfaces,
    volumes,
)

# Reads come from the coordinator; nothing is fetched per entity.
PARALLEL_UPDATES = 0

VOLUME_STATUSES = [
    "healthy",
    "clean",
    "active",
    "resyncing",
    "recovering",
    "reshaping",
    "appending",
    "migrating",
    "fsexpanding",
    "fsiniting",
    "checking",
    "degraded",
    "failed",
    "inactive",
]
DISK_STATUSES = ["good", "idle", "abnormal"]
SMART_STATUSES = ["healthy", "normal", "risky", "dangerous", "bad"]


def _enum(value: str | None, options: list[str]) -> str | None:
    """Lowercase a status and drop it if Home Assistant cannot translate it."""
    if value is None:
        return None
    normalized = value.strip().lower().replace(" ", "")
    return normalized if normalized in options else None


@dataclass(frozen=True, kw_only=True)
class AsustorSensorDescription(SensorEntityDescription):
    """A sensor of the NAS itself."""

    value_fn: Callable[[NasData], StateType | datetime]
    exists_fn: Callable[[NasData], bool] = lambda _: True


@dataclass(frozen=True, kw_only=True)
class AsustorItemSensorDescription[T](SensorEntityDescription):
    """A sensor of one item: volume, drive, port, fan or core."""

    value_fn: Callable[[T], StateType]
    exists_fn: Callable[[T], bool] = lambda _: True


NAS_SENSORS: tuple[AsustorSensorDescription, ...] = (
    AsustorSensorDescription(
        key="cpu_usage",
        translation_key="cpu_usage",
        native_unit_of_measurement=PERCENTAGE,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
        value_fn=lambda data: data.resources.cpu_usage,
        exists_fn=lambda data: data.resources.cpu_usage is not None,
    ),
    AsustorSensorDescription(
        key="memory_usage",
        translation_key="memory_usage",
        native_unit_of_measurement=PERCENTAGE,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
        value_fn=lambda data: data.resources.memory_used_percent,
        exists_fn=lambda data: data.resources.memory_used_percent is not None,
    ),
    AsustorSensorDescription(
        key="memory_total",
        translation_key="memory_total",
        native_unit_of_measurement=UnitOfInformation.MEGABYTES,
        suggested_unit_of_measurement=UnitOfInformation.GIGABYTES,
        device_class=SensorDeviceClass.DATA_SIZE,
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
        suggested_display_precision=0,
        value_fn=lambda data: data.resources.memory_total_mb,
        exists_fn=lambda data: data.resources.memory_total_mb is not None,
    ),
    AsustorSensorDescription(
        key="cpu_temperature",
        translation_key="cpu_temperature",
        native_unit_of_measurement=UnitOfTemperature.CELSIUS,
        device_class=SensorDeviceClass.TEMPERATURE,
        state_class=SensorStateClass.MEASUREMENT,
        value_fn=lambda data: data.resources.cpu_temperature,
        exists_fn=lambda data: data.resources.cpu_temperature is not None,
    ),
    AsustorSensorDescription(
        key="system_temperature",
        translation_key="system_temperature",
        native_unit_of_measurement=UnitOfTemperature.CELSIUS,
        device_class=SensorDeviceClass.TEMPERATURE,
        state_class=SensorStateClass.MEASUREMENT,
        value_fn=lambda data: data.resources.system_temperature,
        exists_fn=lambda data: data.resources.system_temperature is not None,
    ),
    AsustorSensorDescription(
        key="last_boot",
        translation_key="last_boot",
        device_class=SensorDeviceClass.TIMESTAMP,
        entity_category=EntityCategory.DIAGNOSTIC,
        value_fn=lambda data: data.system.boot_time,
        exists_fn=lambda data: data.system.boot_time is not None,
    ),
    AsustorSensorDescription(
        key="ups_battery",
        translation_key="ups_battery",
        native_unit_of_measurement=PERCENTAGE,
        device_class=SensorDeviceClass.BATTERY,
        state_class=SensorStateClass.MEASUREMENT,
        value_fn=lambda data: data.ups.battery_charge if data.ups else None,
        exists_fn=lambda data: data.ups is not None,
    ),
    AsustorSensorDescription(
        key="ups_runtime",
        translation_key="ups_runtime",
        native_unit_of_measurement=UnitOfTime.SECONDS,
        suggested_unit_of_measurement=UnitOfTime.MINUTES,
        device_class=SensorDeviceClass.DURATION,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
        value_fn=lambda data: data.ups.runtime_seconds if data.ups else None,
        exists_fn=lambda data: data.ups is not None,
    ),
)

VOLUME_SENSORS: tuple[AsustorItemSensorDescription[Volume], ...] = (
    AsustorItemSensorDescription[Volume](
        key="volume_used_percent",
        translation_key="volume_used_percent",
        native_unit_of_measurement=PERCENTAGE,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=1,
        value_fn=lambda volume: volume.used_percent,
    ),
    AsustorItemSensorDescription[Volume](
        key="volume_used",
        translation_key="volume_used",
        native_unit_of_measurement=UnitOfInformation.GIGABYTES,
        device_class=SensorDeviceClass.DATA_SIZE,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
        value_fn=lambda volume: volume.used_gb,
    ),
    AsustorItemSensorDescription[Volume](
        key="volume_free",
        translation_key="volume_free",
        native_unit_of_measurement=UnitOfInformation.GIGABYTES,
        device_class=SensorDeviceClass.DATA_SIZE,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
        entity_registry_enabled_default=False,
        value_fn=lambda volume: volume.free_gb,
    ),
    AsustorItemSensorDescription[Volume](
        key="volume_total",
        translation_key="volume_total",
        native_unit_of_measurement=UnitOfInformation.GIGABYTES,
        device_class=SensorDeviceClass.DATA_SIZE,
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
        suggested_display_precision=0,
        value_fn=lambda volume: volume.total_gb,
    ),
    AsustorItemSensorDescription[Volume](
        key="volume_status",
        translation_key="volume_status",
        device_class=SensorDeviceClass.ENUM,
        options=VOLUME_STATUSES,
        value_fn=lambda volume: _enum(volume.status, VOLUME_STATUSES),
    ),
    AsustorItemSensorDescription[Volume](
        key="volume_raid_level",
        translation_key="volume_raid_level",
        entity_category=EntityCategory.DIAGNOSTIC,
        value_fn=lambda volume: volume.raid_level,
    ),
)

DISK_SENSORS: tuple[AsustorItemSensorDescription[Disk], ...] = (
    AsustorItemSensorDescription[Disk](
        key="disk_temperature",
        translation_key="disk_temperature",
        native_unit_of_measurement=UnitOfTemperature.CELSIUS,
        device_class=SensorDeviceClass.TEMPERATURE,
        state_class=SensorStateClass.MEASUREMENT,
        value_fn=lambda disk: disk.temperature,
    ),
    AsustorItemSensorDescription[Disk](
        key="disk_status",
        translation_key="disk_status",
        device_class=SensorDeviceClass.ENUM,
        options=DISK_STATUSES,
        value_fn=lambda disk: _enum(disk.status, DISK_STATUSES),
    ),
    AsustorItemSensorDescription[Disk](
        key="disk_smart_status",
        translation_key="disk_smart_status",
        device_class=SensorDeviceClass.ENUM,
        options=SMART_STATUSES,
        value_fn=lambda disk: _enum(disk.smart_status, SMART_STATUSES),
        exists_fn=lambda disk: disk.smart_status is not None,
    ),
    AsustorItemSensorDescription[Disk](
        key="disk_size",
        translation_key="disk_size",
        native_unit_of_measurement=UnitOfInformation.GIGABYTES,
        device_class=SensorDeviceClass.DATA_SIZE,
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
        suggested_display_precision=0,
        value_fn=lambda disk: disk.size_gb,
    ),
)

INTERFACE_SENSORS: tuple[AsustorItemSensorDescription[NetworkInterface], ...] = (
    AsustorItemSensorDescription[NetworkInterface](
        key="network_download",
        translation_key="network_download",
        native_unit_of_measurement=UnitOfDataRate.BYTES_PER_SECOND,
        suggested_unit_of_measurement=UnitOfDataRate.MEGABITS_PER_SECOND,
        device_class=SensorDeviceClass.DATA_RATE,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=1,
        value_fn=lambda port: port.rx_rate,
    ),
    AsustorItemSensorDescription[NetworkInterface](
        key="network_upload",
        translation_key="network_upload",
        native_unit_of_measurement=UnitOfDataRate.BYTES_PER_SECOND,
        suggested_unit_of_measurement=UnitOfDataRate.MEGABITS_PER_SECOND,
        device_class=SensorDeviceClass.DATA_RATE,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=1,
        value_fn=lambda port: port.tx_rate,
    ),
    AsustorItemSensorDescription[NetworkInterface](
        key="network_link_speed",
        translation_key="network_link_speed",
        native_unit_of_measurement=UnitOfDataRate.MEGABITS_PER_SECOND,
        device_class=SensorDeviceClass.DATA_RATE,
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
        value_fn=lambda port: port.speed_mbps,
        exists_fn=lambda port: port.speed_mbps is not None,
    ),
)

FAN_SENSOR = AsustorItemSensorDescription[int](
    key="fan_speed",
    translation_key="fan_speed",
    native_unit_of_measurement=REVOLUTIONS_PER_MINUTE,
    state_class=SensorStateClass.MEASUREMENT,
    value_fn=lambda rpm: rpm,
)

CORE_SENSOR = AsustorItemSensorDescription[float](
    key="cpu_core_usage",
    translation_key="cpu_core_usage",
    native_unit_of_measurement=PERCENTAGE,
    state_class=SensorStateClass.MEASUREMENT,
    entity_registry_enabled_default=False,
    suggested_display_precision=0,
    value_fn=lambda usage: usage,
)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: AsustorConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up sensors for one NAS."""
    coordinator = entry.runtime_data
    data = coordinator.data

    async_add_entities(
        AsustorSensor(coordinator, description)
        for description in NAS_SENSORS
        if description.exists_fn(data)
    )

    def _volume(key: str) -> list[AsustorItemSensor[Any]]:
        name = coordinator.data.volumes[key].name
        return [
            AsustorItemSensor(coordinator, desc, volumes, key, {"volume": name})
            for desc in VOLUME_SENSORS
        ]

    def _disk(key: str) -> list[AsustorDiskSensor]:
        disk = coordinator.data.disks[key]
        return [
            AsustorDiskSensor(coordinator, desc, key)
            for desc in DISK_SENSORS
            if desc.exists_fn(disk)
        ]

    def _port(key: str) -> list[AsustorItemSensor[Any]]:
        port = coordinator.data.interfaces[key]
        return [
            AsustorItemSensor(coordinator, desc, interfaces, key, {"port": port.name})
            for desc in INTERFACE_SENSORS
            if desc.exists_fn(port)
        ]

    def _fan(key: str) -> list[AsustorItemSensor[Any]]:
        return [AsustorItemSensor(coordinator, FAN_SENSOR, fans, key, {"fan": key})]

    def _core(key: str) -> list[AsustorItemSensor[Any]]:
        return [AsustorItemSensor(coordinator, CORE_SENSOR, cores, key, {"core": key})]

    async_add_for_each(entry, async_add_entities, volumes, _volume)
    async_add_for_each(entry, async_add_entities, disks, _disk)
    async_add_for_each(entry, async_add_entities, interfaces, _port)
    async_add_for_each(entry, async_add_entities, fans, _fan)
    async_add_for_each(entry, async_add_entities, cores, _core)


class AsustorSensor(AsustorEntity, SensorEntity):
    """A sensor of the NAS itself."""

    entity_description: AsustorSensorDescription

    @property
    @override
    def native_value(self) -> StateType | datetime:
        """Current reading."""
        return self.entity_description.value_fn(self.coordinator.data)


class AsustorItemSensor[T](AsustorItemEntity[T], SensorEntity):
    """A sensor of one volume, port, fan or core."""

    entity_description: AsustorItemSensorDescription[T]

    def __init__(
        self,
        coordinator: AsustorCoordinator,
        description: AsustorItemSensorDescription[T],
        collection: Callable[[NasData], Any],
        item_key: str,
        placeholders: dict[str, str],
    ) -> None:
        """Follow one item of a collection."""
        super().__init__(coordinator, description, collection, item_key, placeholders)

    @property
    @override
    def native_value(self) -> StateType:
        """Current reading."""
        return self.entity_description.value_fn(self.item)


class AsustorDiskSensor(AsustorDiskEntity, SensorEntity):
    """A sensor of one drive."""

    entity_description: AsustorItemSensorDescription[Disk]

    @property
    @override
    def native_value(self) -> StateType:
        """Current reading."""
        return self.entity_description.value_fn(self.item)
