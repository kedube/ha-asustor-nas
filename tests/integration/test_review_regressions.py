"""Regression tests for issues found in the code review."""

import json
from typing import Any
from unittest.mock import MagicMock

import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.asustor import binary_sensor, sensor
from custom_components.asustor.aioasustor import (
    AsustorConnectionError,
    AsustorSnmpError,
    DataSource,
    NasData,
    NetworkInterface,
    Resources,
    SystemInfo,
    Ups,
)
from custom_components.asustor.const import DOMAIN
from custom_components.asustor.coordinator import AsustorCoordinator
from custom_components.asustor.diagnostics import async_get_config_entry_diagnostics
from homeassistant.core import HomeAssistant

MAC = "02:11:32:aa:bb:cc"
HOST = "192.0.2.20"


def _entry() -> MockConfigEntry:
    return MockConfigEntry(
        domain=DOMAIN,
        title="nas",
        unique_id="AS0000000000TEST",
        data={"host": HOST, "username": "ha", "password": "secret"},
    )


async def test_diagnostics_do_not_leak_mac_or_host(hass: HomeAssistant) -> None:
    """M1: MACs were dict keys and 'key' values; error text had the host."""
    entry = _entry()
    coordinator = MagicMock()
    coordinator.data = NasData(
        system=SystemInfo(serial="AS0000000000TEST"),
        interfaces={
            "021132aabbcc": NetworkInterface(
                key="021132aabbcc", name="eth0", mac=MAC, ipv4=HOST
            )
        },
        sources={"interfaces": DataSource.SNMP},
    )
    coordinator.nas = MagicMock(
        adm=None,
        snmp=MagicMock(),
        last_errors={DataSource.SNMP: AsustorSnmpError(f"Cannot resolve {HOST}")},
    )
    entry.runtime_data = coordinator

    text = json.dumps(await async_get_config_entry_diagnostics(hass, entry))
    for secret in ("021132aabbcc", MAC, HOST, "secret", "AS0000000000TEST"):
        assert secret not in text


async def test_diagnostics_hide_the_address_a_name_resolved_to(
    hass: HomeAssistant,
) -> None:
    """Errors name the address a host name resolved to: for a DDNS name,
    the home's public address."""
    entry = _entry()
    entry.add_to_hass(hass)
    hass.config_entries.async_update_entry(
        entry, data={**entry.data, "host": "nas.example"}
    )
    coordinator = MagicMock()
    coordinator.data = NasData(system=SystemInfo(serial="AS0000000000TEST"))
    error = (
        "Cannot connect to host nas.example:8001 ssl:default"
        f" [Connect call failed ('{HOST}', 8001)];"
        " also tried 2001:db8::20, [fe80::1%en0]:8001 and 198.51.100.7:8001"
        " at 12:00:01 on ADM 5.1.5.RNU1, MAC 02:11:32:aa:bb:cc"
    )
    coordinator.nas = MagicMock(
        adm=MagicMock(),
        snmp=None,
        last_errors={DataSource.ADM: AsustorConnectionError(error)},
    )
    entry.runtime_data = coordinator

    diagnostics = await async_get_config_entry_diagnostics(hass, entry)
    text = diagnostics["sources"]["last_errors"]["adm"]
    for address in ("nas.example", HOST, "2001:db8::20", "fe80::1", "198.51.100.7"):
        assert address not in text
    # What helps a bug report stays.
    for kept in ("Connect call failed", "8001", "12:00:01", "5.1.5.RNU1"):
        assert kept in text


async def test_entities_appear_when_a_reading_shows_up_later(
    hass: HomeAssistant,
) -> None:
    """M5: a UPS plugged in after start-up must get its entities."""
    entry = _entry()
    entry.add_to_hass(hass)
    coordinator = AsustorCoordinator(hass, entry, MagicMock())
    coordinator.update_interval = None  # no polling timer in this test
    coordinator.data = NasData(
        system=SystemInfo(serial="AS0000000000TEST"),
        resources=Resources(cpu_usage=5.0),
    )
    entry.runtime_data = coordinator

    added: list[Any] = []

    def add(entities: Any, *args: Any, **kwargs: Any) -> None:
        added.extend(entities)

    await sensor.async_setup_entry(hass, entry, add)
    await binary_sensor.async_setup_entry(hass, entry, add)
    assert "ups_battery" not in {e.entity_description.key for e in added}

    coordinator.async_set_updated_data(
        NasData(
            system=SystemInfo(serial="AS0000000000TEST"),
            resources=Resources(cpu_usage=5.0),
            ups=Ups(battery_charge=80, runtime_seconds=600, on_battery=False),
        )
    )
    keys = [e.entity_description.key for e in added]
    assert {"ups_battery", "ups_runtime", "ups_on_battery"} <= set(keys)
    # And nothing was added twice.
    assert len(keys) == len(set(keys))


async def test_swapped_drive_updates_its_device(hass: HomeAssistant) -> None:
    """M9: a new drive in the same bay must not keep the old drive's details."""
    from custom_components.asustor.aioasustor import Disk
    from custom_components.asustor.entity import (
        async_sync_disk_devices,
        disk_device_id,
    )
    from homeassistant.helpers import device_registry as dr

    entry = _entry()
    entry.add_to_hass(hass)
    registry = dr.async_get(hass)
    registry.async_get_or_create(
        config_entry_id=entry.entry_id, identifiers={(DOMAIN, "AS0000000000TEST")}
    )
    device = registry.async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers={(DOMAIN, disk_device_id("AS0000000000TEST", "m_2_1"))},
        model="Old SSD",
        serial_number="OLD1",
    )
    coordinator = MagicMock(serial="AS0000000000TEST", config_entry=entry)
    coordinator.data = NasData(
        system=SystemInfo(serial="AS0000000000TEST"),
        disks={
            "m_2_1": Disk(
                key="m_2_1", bay="M.2-1", model="Samsung SSD 990 PRO", serial="NEW2"
            )
        },
    )

    async_sync_disk_devices(hass, coordinator)

    updated = registry.async_get(device.id)
    assert updated is not None
    assert updated.model == "Samsung SSD 990 PRO"
    assert updated.serial_number == "NEW2"
    assert updated.manufacturer == "Samsung"


async def test_drive_device_links_to_the_nas_by_registry_id(
    hass: HomeAssistant, caplog: pytest.LogCaptureFixture
) -> None:
    """DeviceInfo 'via_device' and dict-style writes are deprecated.

    They are removed in 2027.8 and 2027.12.
    """
    from custom_components.asustor.aioasustor import Disk
    from custom_components.asustor.sensor import DISK_SENSORS, AsustorDiskSensor

    entry = _entry()
    entry.add_to_hass(hass)
    coordinator = AsustorCoordinator(hass, entry, MagicMock())
    coordinator.device_id = "nas-device-id"
    coordinator.data = NasData(
        system=SystemInfo(serial="AS0000000000TEST"),
        disks={"m_2_1": Disk(key="m_2_1", bay="M.2-1")},
    )
    entity = AsustorDiskSensor(coordinator, DISK_SENSORS[0], "m_2_1")
    info = entity.device_info
    assert info is not None
    assert "DeviceInfo" not in caplog.text
    # A dict up to Home Assistant 2026.10, a dataclass since.
    fields = info if isinstance(info, dict) else info.as_dict()
    assert "via_device" not in fields
    assert fields["via_device_id"] == "nas-device-id"
