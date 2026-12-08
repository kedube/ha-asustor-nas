"""WebSocket API for the sidebar panel and the dashboard card.

One subscription sends every NAS that is set up: the readings of its last
poll, and which entity shows each reading. The panel and card show the
entities' states, so units and names follow the user's settings, and act
through the entities' own actions. The readings fill in what no entity
shows, such as a drive's type or a port's addresses.
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import asdict
from datetime import datetime
from typing import Any

import probatio

from homeassistant.components import websocket_api
from homeassistant.config_entries import (
    SIGNAL_CONFIG_ENTRY_CHANGED,
    ConfigEntry,
    ConfigEntryChange,
)
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.helpers.dispatcher import async_dispatcher_connect

from .aioasustor import DataSource
from .binary_sensor import (
    DISK_BINARY_SENSOR,
    NAS_BINARY_SENSORS,
    PORT_BINARY_SENSOR,
    SYNC_BINARY_SENSOR,
    VOLUME_BINARY_SENSOR,
)
from .button import BUTTONS, WAKE_BUTTON
from .const import DOMAIN, SIGNAL_NAS_UPDATED
from .coordinator import ADM_SECTIONS, AsustorConfigEntry
from .entity import disk_device_id
from .panel import show_in_panel
from .sensor import (
    BACKUP_SENSORS,
    CORE_SENSOR,
    DISK_SENSORS,
    FAN_SENSOR,
    INTERFACE_SENSORS,
    NAS_SENSORS,
    SYNC_SENSORS,
    VOLUME_SENSORS,
)
from .switch import APP_SWITCH
from .update import APP_UPDATE, FIRMWARE_UPDATE

# The entity description keys of each kind of item. An entity's unique ID is
# "<serial>_<key>", or "<serial>_<key>_<item key>" for one item of a kind.
NAS_KEYS = (
    *(desc.key for desc in NAS_SENSORS),
    *(desc.key for desc in NAS_BINARY_SENSORS),
    *(desc.key for desc in BUTTONS),
    WAKE_BUTTON.key,
    FIRMWARE_UPDATE.key,
)
DISK_KEYS = (*(desc.key for desc in DISK_SENSORS), DISK_BINARY_SENSOR.key)
VOLUME_KEYS = (*(desc.key for desc in VOLUME_SENSORS), VOLUME_BINARY_SENSOR.key)
PORT_KEYS = (*(desc.key for desc in INTERFACE_SENSORS), PORT_BINARY_SENSOR.key)
FAN_KEYS = (FAN_SENSOR.key,)
CORE_KEYS = (CORE_SENSOR.key,)
APP_KEYS = (APP_SWITCH.key, APP_UPDATE.key)
BACKUP_KEYS = tuple(desc.key for desc in BACKUP_SENSORS)
SYNC_KEYS = (*(desc.key for desc in SYNC_SENSORS), SYNC_BINARY_SENSOR.key)


@callback
def async_register_websocket_commands(hass: HomeAssistant) -> None:
    """Register the commands the panel and card use."""
    websocket_api.async_register_command(hass, ws_subscribe)


@websocket_api.websocket_command({probatio.Required("type"): f"{DOMAIN}/subscribe"})
@callback
def ws_subscribe(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Send every NAS now, after each poll, and when one is added or removed."""

    @callback
    def send() -> None:
        connection.send_message(
            websocket_api.event_message(msg["id"], {"nas": async_nas_list(hass)})
        )

    @callback
    def entry_changed(change: ConfigEntryChange, entry: ConfigEntry) -> None:
        if entry.domain == DOMAIN:
            send()

    unsubscribers = [
        async_dispatcher_connect(hass, SIGNAL_NAS_UPDATED, send),
        async_dispatcher_connect(hass, SIGNAL_CONFIG_ENTRY_CHANGED, entry_changed),
    ]

    @callback
    def unsubscribe() -> None:
        for unsubscriber in unsubscribers:
            unsubscriber()

    connection.subscriptions[msg["id"]] = unsubscribe
    connection.send_result(msg["id"])
    send()


@callback
def async_nas_list(hass: HomeAssistant) -> list[dict[str, Any]]:
    """Every NAS that is set up, in the order they were added."""
    entries: list[AsustorConfigEntry] = hass.config_entries.async_loaded_entries(DOMAIN)
    return [async_nas(hass, entry) for entry in entries]


@callback
def async_nas(hass: HomeAssistant, entry: AsustorConfigEntry) -> dict[str, Any]:
    """One NAS: its last readings, and the entity that shows each one."""
    coordinator = entry.runtime_data
    data = coordinator.data
    serial = coordinator.serial
    unique_ids = {
        item.unique_id: item.entity_id
        for item in er.async_entries_for_config_entry(
            er.async_get(hass), entry.entry_id
        )
    }

    def entities(keys: Iterable[str], item: str | None = None) -> dict[str, str]:
        """Entity IDs by description key, disabled entities included."""
        found: dict[str, str] = {}
        for key in keys:
            unique_id = f"{serial}_{key}" if item is None else f"{serial}_{key}_{item}"
            if (entity_id := unique_ids.get(unique_id)) is not None:
                found[key] = entity_id
        return found

    devices = dr.async_get(hass)

    def drive_device(key: str) -> str | None:
        device = devices.async_get_device_by_identifier(
            (DOMAIN, disk_device_id(serial, key)), entry.entry_id
        )
        return device.id if device is not None else None

    resources = _json(asdict(data.resources))
    del resources["fans"], resources["cpu_core_usage"]
    resources["memory_used_percent"] = data.resources.memory_used_percent

    return {
        "entry_id": entry.entry_id,
        "title": entry.title,
        "device_id": coordinator.device_id,
        "configuration_url": coordinator.configuration_url,
        "online": coordinator.last_update_success,
        # Whether the sidebar panel lists it; the card shows every NAS.
        "panel": show_in_panel(entry),
        "sources": {section: str(source) for section, source in data.sources.items()},
        # ADM's readings that SNMP reads instead, because ADM is not answering.
        "snmp_standing_in": [
            section
            for section in ADM_SECTIONS
            if data.sources.get(section) is DataSource.SNMP
        ],
        "system": _json(asdict(data.system)),
        "resources": resources,
        "firmware": _json(asdict(data.firmware)) if data.firmware else None,
        "ups": _json(asdict(data.ups)) if data.ups else None,
        "entities": entities(NAS_KEYS),
        "disks": [
            {
                **_json(asdict(disk)),
                "problem": disk.problem,
                "smart_ok": disk.smart_ok,
                "device_id": drive_device(key),
                "entities": entities(DISK_KEYS, key),
            }
            for key, disk in data.disks.items()
        ],
        "volumes": [
            {
                **_json(asdict(volume)),
                "used_gb": volume.used_gb,
                "used_percent": volume.used_percent,
                "degraded": volume.degraded,
                "entities": entities(VOLUME_KEYS, key),
            }
            for key, volume in data.volumes.items()
        ],
        "interfaces": [
            {
                # Not when the counters were read: a monotonic clock reading.
                **_json({k: v for k, v in asdict(port).items() if k != "sampled_at"}),
                "entities": entities(PORT_KEYS, key),
            }
            for key, port in data.interfaces.items()
        ],
        "fans": [
            {"key": key, "rpm": rpm, "entities": entities(FAN_KEYS, key)}
            for key, rpm in data.resources.fans.items()
        ],
        "cores": [
            {
                "key": str(number),
                "usage": usage,
                "entities": entities(CORE_KEYS, str(number)),
            }
            for number, usage in enumerate(data.resources.cpu_core_usage, start=1)
        ],
        "apps": [
            {
                **_json(asdict(app)),
                "update_available": app.update_available,
                "entities": entities(APP_KEYS, key),
            }
            for key, app in data.apps.items()
        ],
        "backups": [
            {**_json(asdict(job)), "entities": entities(BACKUP_KEYS, key)}
            for key, job in data.backups.items()
        ],
        "sync_connections": [
            {
                **_json(asdict(sync)),
                "problem": sync.problem,
                "entities": entities(SYNC_KEYS, key),
            }
            for key, sync in data.sync_connections.items()
        ],
    }


def _json(value: Any) -> Any:
    """Dataclass output as JSON, with times in ISO 8601."""
    if isinstance(value, dict):
        return {str(key): _json(item) for key, item in value.items()}
    if isinstance(value, list | tuple):
        return [_json(item) for item in value]
    if isinstance(value, datetime):
        return value.isoformat()
    return value
