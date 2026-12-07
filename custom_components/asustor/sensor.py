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

from .aioasustor import BackupJob, Disk, NasData, NetworkInterface, Volume
from .aioasustor.models import normalize_state
from .coordinator import AsustorConfigEntry, AsustorCoordinator
from .entity import (
    AsustorDiskEntity,
    AsustorEntity,
    AsustorItemEntity,
    async_add_for_each,
    backups,
    cores,
    fans,
    interfaces,
    volumes,
)

# Reads come from the coordinator; nothing is fetched per entity.
PARALLEL_UPDATES = 0

# Status words of both sources (ADM's web API and SNMP), normalised.
VOLUME_STATUSES = [
    "healthy",
    "clean",
    "active",
    "checking",
    "resyncing",
    "rebuilding",
    "recovering",
    "reshaping",
    "appending",
    "migrating",
    "fsexpanding",
    "fsiniting",
    "creating",
    "degraded",
    "failed",
    "inactive",
    "locked",
    "protected",
    "removed",
    "corrupted",
]
DISK_STATUSES = [
    "good",
    "normal",
    "idle",
    "sync",
    "spare",
    "waiting",
    "rebuilding",
    "fsiniting",
    "inactive",
    "abnormal",
    "faulty",
    "faulty_spare",
    "faulty_spare_rebuilding",
    "removed",
]
SMART_STATUSES = ["healthy", "normal", "risky", "dangerous", "bad"]
BACKUP_STATUSES = ["finished", "warning", "failed", "running", "aborted", "never_run"]


def _enum(value: str | None, options: list[str]) -> str | None:
    """Normalise a status; drop it if Home Assistant cannot translate it."""
    normalized = normalize_state(value)
    return normalized if normalized in options else None


def _installed_memory(data: NasData) -> int | None:
    """Installed memory in MiB.

    System information reports the memory fitted. The activity monitor, which
    fills the resources, reports what the system can use, which is less.
    """
    return data.system.memory_total_mb or data.resources.memory_total_mb


@dataclass(frozen=True, kw_only=True)
class AsustorSensorDescription(SensorEntityDescription):
    """A sensor of the NAS itself."""

    value_fn: Callable[[NasData], StateType | datetime]
    exists_fn: Callable[[NasData], bool] = lambda _: True


@dataclass(frozen=True, kw_only=True)
class AsustorItemSensorDescription[T](SensorEntityDescription):
    """A sensor of one item: volume, drive, port, fan or core."""

    value_fn: Callable[[T], StateType | datetime]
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
        # The NAS counts memory in binary megabytes.
        native_unit_of_measurement=UnitOfInformation.MEBIBYTES,
        suggested_unit_of_measurement=UnitOfInformation.GIBIBYTES,
        device_class=SensorDeviceClass.DATA_SIZE,
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
        suggested_display_precision=0,
        value_fn=_installed_memory,
        exists_fn=lambda data: _installed_memory(data) is not None,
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
        key="lan_chip_temperature",
        translation_key="lan_chip_temperature",
        native_unit_of_measurement=UnitOfTemperature.CELSIUS,
        device_class=SensorDeviceClass.TEMPERATURE,
        state_class=SensorStateClass.MEASUREMENT,
        entity_category=EntityCategory.DIAGNOSTIC,
        value_fn=lambda data: data.resources.lan_chip_temperature,
        exists_fn=lambda data: data.resources.lan_chip_temperature is not None,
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
    AsustorItemSensorDescription[Volume](
        key="volume_file_system",
        translation_key="volume_file_system",
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
        value_fn=lambda volume: volume.file_system,
    ),
    AsustorItemSensorDescription[Volume](
        key="volume_sync_progress",
        translation_key="volume_sync_progress",
        native_unit_of_measurement=PERCENTAGE,
        entity_registry_enabled_default=False,
        suggested_display_precision=1,
        value_fn=lambda volume: volume.sync_progress,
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
        key="disk_life_left",
        translation_key="disk_life_left",
        native_unit_of_measurement=PERCENTAGE,
        state_class=SensorStateClass.MEASUREMENT,
        value_fn=lambda disk: disk.life_left,
        exists_fn=lambda disk: disk.life_left is not None,
    ),
    AsustorItemSensorDescription[Disk](
        key="disk_written",
        translation_key="disk_written",
        native_unit_of_measurement=UnitOfInformation.GIGABYTES,
        suggested_unit_of_measurement=UnitOfInformation.TERABYTES,
        device_class=SensorDeviceClass.DATA_SIZE,
        state_class=SensorStateClass.TOTAL_INCREASING,
        entity_category=EntityCategory.DIAGNOSTIC,
        suggested_display_precision=1,
        value_fn=lambda disk: disk.written_gb,
        exists_fn=lambda disk: disk.written_gb is not None,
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

BACKUP_SENSORS: tuple[AsustorItemSensorDescription[BackupJob], ...] = (
    AsustorItemSensorDescription[BackupJob](
        key="backup_status",
        translation_key="backup_status",
        device_class=SensorDeviceClass.ENUM,
        options=BACKUP_STATUSES,
        value_fn=lambda job: _enum(job.status, BACKUP_STATUSES),
    ),
    AsustorItemSensorDescription[BackupJob](
        key="backup_last_run",
        translation_key="backup_last_run",
        device_class=SensorDeviceClass.TIMESTAMP,
        value_fn=lambda job: job.last_run,
    ),
    AsustorItemSensorDescription[BackupJob](
        key="backup_next_run",
        translation_key="backup_next_run",
        device_class=SensorDeviceClass.TIMESTAMP,
        entity_registry_enabled_default=False,
        value_fn=lambda job: job.next_run,
    ),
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

    def _present(data: NasData) -> dict[str, AsustorSensorDescription]:
        return {desc.key: desc for desc in NAS_SENSORS if desc.exists_fn(data)}

    def _nas(key: str) -> list[AsustorSensor]:
        return [AsustorSensor(coordinator, _present(coordinator.data)[key])]

    def _volume(key: str) -> list[AsustorItemSensor[Any]]:
        name = coordinator.data.volumes[key].name
        return [
            AsustorItemSensor(coordinator, desc, volumes, key, {"volume": name})
            for desc in VOLUME_SENSORS
        ]

    def _disk_readings(
        data: NasData,
    ) -> dict[str, tuple[str, AsustorItemSensorDescription[Disk]]]:
        # One item per drive and reading, so a reading that only shows up
        # later (an NVMe drive's wear, say) still gets its sensor.
        return {
            f"{key}/{desc.key}": (key, desc)
            for key, disk in data.disks.items()
            for desc in DISK_SENSORS
            if desc.exists_fn(disk)
        }

    def _disk(item: str) -> list[AsustorDiskSensor]:
        key, desc = _disk_readings(coordinator.data)[item]
        return [AsustorDiskSensor(coordinator, desc, key)]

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

    def _backup(key: str) -> list[AsustorItemSensor[Any]]:
        name = coordinator.data.backups[key].name
        return [
            AsustorItemSensor(coordinator, desc, backups, key, {"job": name})
            for desc in BACKUP_SENSORS
        ]

    async_add_for_each(entry, async_add_entities, _present, _nas)
    async_add_for_each(entry, async_add_entities, volumes, _volume)
    async_add_for_each(entry, async_add_entities, _disk_readings, _disk)
    async_add_for_each(entry, async_add_entities, interfaces, _port)
    async_add_for_each(entry, async_add_entities, fans, _fan)
    async_add_for_each(entry, async_add_entities, cores, _core)
    async_add_for_each(entry, async_add_entities, backups, _backup)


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
    def native_value(self) -> StateType | datetime:
        """Current reading."""
        return self.entity_description.value_fn(self.item)


class AsustorDiskSensor(AsustorDiskEntity, SensorEntity):
    """A sensor of one drive."""

    entity_description: AsustorItemSensorDescription[Disk]

    @property
    @override
    def native_value(self) -> StateType | datetime:
        """Current reading."""
        return self.entity_description.value_fn(self.item)
