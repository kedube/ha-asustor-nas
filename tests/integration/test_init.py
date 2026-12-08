"""Tests for setting up and unloading the integration."""

from collections.abc import Iterator
from datetime import timedelta
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

from freezegun.api import FrozenDateTimeFactory
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.test_util.aiohttp import (
    AiohttpClientMocker,
)

from custom_components.asustor import async_remove_config_entry_device
from custom_components.asustor.aioasustor import (
    Disk,
    NasData,
    NetworkInterface,
    SourceData,
    SystemInfo,
)
from custom_components.asustor.const import (
    CONF_PASSPORT,
    CONF_SNMP_COMMUNITY,
    CONF_SNMP_ENABLED,
    CONF_SNMP_VERSION,
    DOMAIN,
)
from custom_components.asustor.entity import disk_device_id
from homeassistant.config_entries import SOURCE_REAUTH, ConfigEntryState
from homeassistant.const import CONF_HOST
from homeassistant.core import HomeAssistant
from homeassistant.helpers import (
    device_registry as dr,
    entity_registry as er,
    issue_registry as ir,
)
from tests.integration.conftest import ENTRY_DATA, setup_entry
from tests.payloads import (
    HOST,
    LOGIN,
    MAC,
    MAC2,
    PASSPORT,
    SERIAL,
    SYSINFO,
    calls,
    register_adm,
    reply,
)

LOGIN_KEY = ("post", "login.cgi", "act=login")
SYSINFO_KEY = ("post", "information/sysinfo.cgi", "act=sys")
DISK_LIST_KEY = ("post", "storageManager/disk_smart.cgi", "act=list")


async def test_setup_and_unload(
    hass: HomeAssistant, adm: AiohttpClientMocker, config_entry: MockConfigEntry
) -> None:
    await setup_entry(hass, config_entry)
    assert config_entry.state is ConfigEntryState.LOADED
    # ADM's passport is kept, so a restart needs no 2-step code.
    assert config_entry.data[CONF_PASSPORT] == PASSPORT

    registry = dr.async_get(hass)
    nas = registry.async_get_device_by_identifier(
        (DOMAIN, SERIAL), config_entry.entry_id
    )
    assert nas is not None
    assert (nas.manufacturer, nas.model, nas.name) == ("ASUSTOR", "FS6806X", "nas")
    assert nas.sw_version == "5.1.5.RNU1"
    assert nas.serial_number == SERIAL
    assert nas.configuration_url == "https://192.0.2.20:8001"
    assert {mac for _, mac in nas.connections} == {MAC, MAC2}

    drive = registry.async_get_device_by_identifier(
        (DOMAIN, disk_device_id(SERIAL, "m_2_1")), config_entry.entry_id
    )
    assert drive is not None
    assert drive.via_device_id == nas.id
    assert (drive.manufacturer, drive.sw_version) == ("Samsung", "4B2QJXD7")

    await hass.config_entries.async_unload(config_entry.entry_id)
    assert config_entry.state is ConfigEntryState.NOT_LOADED
    # Sessions with a passport stay open; see AsustorAdmClient.async_logout.
    assert not calls(adm, "login.cgi", "logout")


async def test_unload_logs_out_without_passport(
    hass: HomeAssistant,
    aioclient_mock: AiohttpClientMocker,
    config_entry: MockConfigEntry,
) -> None:
    login = {key: value for key, value in LOGIN.items() if key != "passport"}
    register_adm(aioclient_mock, {LOGIN_KEY: login})
    await setup_entry(hass, config_entry)
    assert CONF_PASSPORT not in config_entry.data
    await hass.config_entries.async_unload(config_entry.entry_id)
    assert calls(aioclient_mock, "login.cgi", "logout")


async def test_setup_retries_when_the_nas_is_offline(
    hass: HomeAssistant,
    aioclient_mock: AiohttpClientMocker,
    config_entry: MockConfigEntry,
) -> None:
    register_adm(aioclient_mock, {SYSINFO_KEY: reply(status=500)})
    await setup_entry(hass, config_entry)
    assert config_entry.state is ConfigEntryState.SETUP_RETRY


async def test_rejected_login_starts_reauth(
    hass: HomeAssistant,
    aioclient_mock: AiohttpClientMocker,
    config_entry: MockConfigEntry,
) -> None:
    register_adm(aioclient_mock, {LOGIN_KEY: {"success": False, "error_code": 5001}})
    await setup_entry(hass, config_entry)
    assert config_entry.state is ConfigEntryState.SETUP_ERROR
    flows = hass.config_entries.flow.async_progress()
    assert [flow["context"]["source"] for flow in flows] == [SOURCE_REAUTH]


async def test_new_adm_version_updates_the_device(
    hass: HomeAssistant, adm: AiohttpClientMocker, config_entry: MockConfigEntry
) -> None:
    await setup_entry(hass, config_entry)
    adm.clear_requests()
    register_adm(adm, {SYSINFO_KEY: {**SYSINFO, "os": "5.1.6.RNA1"}})

    await config_entry.runtime_data.async_refresh()

    device = dr.async_get(hass).async_get_device_by_identifier(
        (DOMAIN, SERIAL), config_entry.entry_id
    )
    assert device is not None
    assert device.sw_version == "5.1.6.RNA1"


async def test_only_missing_drives_can_be_removed(
    hass: HomeAssistant, adm: AiohttpClientMocker, config_entry: MockConfigEntry
) -> None:
    await setup_entry(hass, config_entry)
    registry = dr.async_get(hass)
    nas = registry.async_get_device_by_identifier(
        (DOMAIN, SERIAL), config_entry.entry_id
    )
    present = registry.async_get_device_by_identifier(
        (DOMAIN, disk_device_id(SERIAL, "m_2_1")), config_entry.entry_id
    )
    gone = registry.async_get_or_create(
        config_entry_id=config_entry.entry_id,
        identifiers={(DOMAIN, disk_device_id(SERIAL, "m_2_6"))},
    )
    assert nas is not None
    assert present is not None

    assert not await async_remove_config_entry_device(hass, config_entry, nas)
    assert not await async_remove_config_entry_device(hass, config_entry, present)
    assert await async_remove_config_entry_device(hass, config_entry, gone)


async def test_drives_can_be_removed_while_the_nas_is_off(
    hass: HomeAssistant,
    aioclient_mock: AiohttpClientMocker,
    config_entry: MockConfigEntry,
) -> None:
    """Home Assistant asks whatever state the entry is in."""
    register_adm(aioclient_mock, {SYSINFO_KEY: reply(status=500)})
    config_entry.add_to_hass(hass)
    registry = dr.async_get(hass)
    nas = registry.async_get_or_create(
        config_entry_id=config_entry.entry_id, identifiers={(DOMAIN, SERIAL)}
    )
    gone = registry.async_get_or_create(
        config_entry_id=config_entry.entry_id,
        identifiers={(DOMAIN, disk_device_id(SERIAL, "m_2_6"))},
    )
    await hass.config_entries.async_setup(config_entry.entry_id)
    await hass.async_block_till_done()
    assert config_entry.state is ConfigEntryState.SETUP_RETRY

    assert not await async_remove_config_entry_device(hass, config_entry, nas)
    assert await async_remove_config_entry_device(hass, config_entry, gone)


@pytest.mark.parametrize("loaded", [True, False])
async def test_repair_issue_goes_with_the_nas(
    hass: HomeAssistant,
    aioclient_mock: AiohttpClientMocker,
    config_entry: MockConfigEntry,
    loaded: bool,
) -> None:
    """Deleting the NAS, as the issue advises, also clears the issue."""
    other_nas = {SYSINFO_KEY: {**SYSINFO, "serial": "AS0000000000OTHR"}}
    register_adm(aioclient_mock, None if loaded else other_nas)
    await setup_entry(hass, config_entry)
    if loaded:
        aioclient_mock.clear_requests()
        register_adm(aioclient_mock, other_nas)
        await config_entry.runtime_data.async_refresh()
    else:  # found at start-up: the entry never loads
        assert config_entry.state is ConfigEntryState.SETUP_RETRY
    issues = ir.async_get(hass)
    issue_id = f"wrong_device_{config_entry.entry_id}"
    assert issues.async_get_issue(DOMAIN, issue_id) is not None

    await hass.config_entries.async_remove(config_entry.entry_id)
    await hass.async_block_till_done()
    assert issues.async_get_issue(DOMAIN, issue_id) is None


async def test_snmp_as_a_second_source(
    hass: HomeAssistant, adm: AiohttpClientMocker
) -> None:
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="nas",
        unique_id=SERIAL,
        data={
            "host": "192.0.2.20",
            "port": 8001,
            "ssl": True,
            "verify_ssl": False,
            "username": "ha",
            "password": "secret",
        },
        options={
            CONF_SNMP_ENABLED: True,
            CONF_SNMP_VERSION: "v2c",
            CONF_SNMP_COMMUNITY: "public",
        },
    )
    snmp = MagicMock()
    snmp.async_fetch = AsyncMock(
        return_value=SourceData(system=SystemInfo(serial=SERIAL))
    )
    with (
        patch("custom_components.asustor.create_snmp_engine") as engine,
        patch(
            "custom_components.asustor.AsustorSnmpClient", return_value=snmp
        ) as client,
    ):
        await setup_entry(hass, entry)

    assert entry.state is ConfigEntryState.LOADED
    engine.assert_called_once()
    assert client.call_args.args[0] == "192.0.2.20"
    assert client.call_args.args[1].community == "public"
    snmp.async_fetch.assert_awaited()
    data: NasData = entry.runtime_data.data
    assert data.system.serial == SERIAL

    await hass.config_entries.async_unload(entry.entry_id)
    snmp.close.assert_called_once()


def _snmp_entry() -> MockConfigEntry:
    return MockConfigEntry(
        domain=DOMAIN,
        title="nas",
        unique_id=SERIAL,
        data=dict(ENTRY_DATA),
        options={
            CONF_SNMP_ENABLED: True,
            CONF_SNMP_VERSION: "v2c",
            CONF_SNMP_COMMUNITY: "public",
        },
    )


@pytest.fixture
def snmp() -> Iterator[MagicMock]:
    """An SNMP source that answers with whatever ``return_value`` holds."""
    client = MagicMock()
    client.async_fetch = AsyncMock(
        return_value=SourceData(system=SystemInfo(serial=SERIAL))
    )
    with (
        patch("custom_components.asustor.create_snmp_engine"),
        patch("custom_components.asustor.AsustorSnmpClient", return_value=client),
    ):
        yield client


def _entity(
    registry: er.EntityRegistry,
    entry: MockConfigEntry,
    unique_id: str,
    object_id: str,
    platform: str = DOMAIN,
) -> er.RegistryEntry:
    return registry.async_get_or_create(
        "sensor",
        platform,
        unique_id,
        suggested_object_id=object_id,
        config_entry=entry if platform == DOMAIN else None,
    )


async def test_nas_named_after_its_address_takes_its_host_name(
    hass: HomeAssistant, adm: AiohttpClientMocker
) -> None:
    """Before 0.02 the host name was read from the wrong field, so a NAS set
    up then was named after its address, and so were its entity IDs."""
    entry = MockConfigEntry(
        domain=DOMAIN, title=HOST, unique_id=SERIAL, data=dict(ENTRY_DATA)
    )
    entry.add_to_hass(hass)
    registry = er.async_get(hass)
    cpu = _entity(registry, entry, f"{SERIAL}_cpu_usage", "192_0_2_20_cpu_usage")
    drive = _entity(
        registry,
        entry,
        f"{SERIAL}_disk_temperature_m_2_1",
        "192_0_2_20_m_2_1_temperature",
    )
    chosen = _entity(registry, entry, f"{SERIAL}_memory_usage", "my_nas_memory")
    _entity(registry, entry, "other", "nas_system_temperature", platform="other")
    blocked = _entity(
        registry,
        entry,
        f"{SERIAL}_system_temperature",
        "192_0_2_20_system_temperature",
    )

    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()

    assert entry.title == "nas"
    assert registry.async_get(cpu.entity_id) is None
    assert hass.states.get("sensor.nas_cpu_usage") is not None
    assert registry.async_get_entity_id("sensor", DOMAIN, drive.unique_id) == (
        "sensor.nas_m_2_1_temperature"
    )
    # A name the user chose, and one whose new ID is taken, stay.
    assert registry.async_get(chosen.entity_id) is not None
    assert registry.async_get(blocked.entity_id) is not None

    devices = dr.async_get(hass)
    nas = devices.async_get_device_by_identifier((DOMAIN, SERIAL), entry.entry_id)
    assert nas is not None
    assert nas.name == "nas"
    bay = devices.async_get_device_by_identifier(
        (DOMAIN, disk_device_id(SERIAL, "m_2_1")), entry.entry_id
    )
    assert bay is not None
    assert bay.name == "nas M.2-1"


@pytest.mark.parametrize(
    ("title", "host", "login", "expected"),
    [
        # A name the user gave the NAS.
        ("Basement NAS", HOST, LOGIN, "Basement NAS"),
        # ADM gave no host name.
        (HOST, HOST, {k: v for k, v in LOGIN.items() if k != "hostname"}, HOST),
        # Named after a configured host name, not an address.
        ("nas.example", "nas.example", LOGIN, "nas"),
    ],
)
async def test_other_names_are_kept(
    hass: HomeAssistant,
    aioclient_mock: AiohttpClientMocker,
    *,
    title: str,
    host: str,
    login: dict[str, Any],
    expected: str,
) -> None:
    register_adm(
        aioclient_mock,
        {LOGIN_KEY: login},
        base=f"https://{host}:8001/portal/apis",
    )
    entry = MockConfigEntry(
        domain=DOMAIN,
        title=title,
        unique_id=SERIAL,
        data={**ENTRY_DATA, CONF_HOST: host},
    )
    await setup_entry(hass, entry)
    assert entry.state is ConfigEntryState.LOADED
    assert entry.title == expected


async def test_snmp_standing_in_raises_a_repair_issue(
    hass: HomeAssistant,
    adm: AiohttpClientMocker,
    snmp: MagicMock,
    freezer: FrozenDateTimeFactory,
    caplog: pytest.LogCaptureFixture,
) -> None:
    entry = _snmp_entry()
    await setup_entry(hass, entry)
    coordinator = entry.runtime_data
    issues = ir.async_get(hass)
    issue_id = f"snmp_fallback_{entry.entry_id}"

    # ADM stops answering; SNMP keeps the readings coming.
    adm.clear_requests()
    register_adm(adm, {SYSINFO_KEY: reply(status=500)})
    await coordinator.async_refresh()
    assert coordinator.last_update_success
    assert coordinator.data.sources["system"] == "snmp"
    freezer.tick(timedelta(minutes=4))
    await coordinator.async_refresh()
    assert issues.async_get_issue(DOMAIN, issue_id) is None  # a short outage

    freezer.tick(timedelta(minutes=2))
    await coordinator.async_refresh()
    issue = issues.async_get_issue(DOMAIN, issue_id)
    assert issue is not None
    assert issue.severity is ir.IssueSeverity.WARNING
    assert issue.translation_placeholders == {"title": "nas"}
    assert "SNMP has stood in for ADM" in caplog.text
    freezer.tick(timedelta(seconds=30))
    await coordinator.async_refresh()  # logged once, not every poll
    assert caplog.text.count("SNMP has stood in for ADM") == 1

    # ADM answers again.
    adm.clear_requests()
    register_adm(adm)
    await coordinator.async_refresh()
    assert issues.async_get_issue(DOMAIN, issue_id) is None


async def test_snmp_standing_in_keeps_drive_details(
    hass: HomeAssistant, adm: AiohttpClientMocker, snmp: MagicMock
) -> None:
    """SNMP knows no drive serials; standing in, it must not wipe ADM's."""
    snmp.async_fetch.return_value = SourceData(
        system=SystemInfo(serial=SERIAL),
        disks={
            f"disk{number}": Disk(
                key=f"disk{number}",
                bay=f"Disk{number}",
                model="Samsung SSD 990 PRO 2TB",
                number=number,
            )
            for number in (32, 33)
        },
    )
    entry = _snmp_entry()
    await setup_entry(hass, entry)
    registry = dr.async_get(hass)
    drive = registry.async_get_device_by_identifier(
        (DOMAIN, disk_device_id(SERIAL, "m_2_1")), entry.entry_id
    )
    assert drive is not None
    assert drive.serial_number == "S000000000001"

    # ADM's drive list stops answering; SNMP stands in for the drives.
    adm.clear_requests()
    register_adm(adm, {DISK_LIST_KEY: reply(status=500)})
    await entry.runtime_data.async_refresh()
    await hass.async_block_till_done()
    assert entry.runtime_data.data.sources["disks"] == "snmp"
    drive = registry.async_get(drive.id)
    assert drive is not None
    assert drive.serial_number == "S000000000001"


async def test_snmp_standing_in_for_part_of_adm(
    hass: HomeAssistant,
    adm: AiohttpClientMocker,
    snmp: MagicMock,
    freezer: FrozenDateTimeFactory,
) -> None:
    """One ADM page failing (a firmware update moved it) counts too."""
    entry = _snmp_entry()
    await setup_entry(hass, entry)
    coordinator = entry.runtime_data
    adm.clear_requests()
    register_adm(
        adm, {("post", "storageManager/volume.cgi", "act=list"): reply(status=500)}
    )
    snmp.async_fetch.return_value = SourceData(
        system=SystemInfo(serial=SERIAL), volumes={}
    )
    await coordinator.async_refresh()
    assert coordinator.data.sources["volumes"] == "snmp"
    freezer.tick(timedelta(minutes=6))
    await coordinator.async_refresh()
    issue_id = f"snmp_fallback_{entry.entry_id}"
    assert ir.async_get(hass).async_get_issue(DOMAIN, issue_id) is not None


async def test_traffic_totals_come_from_snmp(
    hass: HomeAssistant, adm: AiohttpClientMocker, snmp: MagicMock
) -> None:
    key = MAC.replace(":", "")
    snmp.async_fetch.return_value = SourceData(
        system=SystemInfo(serial=SERIAL),
        interfaces={
            key: NetworkInterface(
                key=key,
                name="eth0",
                rx_bytes=12_500_000_000,
                tx_bytes=750_000_000,
            )
        },
    )
    entry = _snmp_entry()
    await setup_entry(hass, entry)

    received = hass.states.get("sensor.nas_lan_1_data_received")
    sent = hass.states.get("sensor.nas_lan_1_data_sent")
    assert received is not None
    assert sent is not None
    assert float(received.state) == pytest.approx(12.5)
    assert float(sent.state) == pytest.approx(0.75)
    assert received.attributes["unit_of_measurement"] == "GB"
    assert received.attributes["state_class"] == "total_increasing"
    # ADM's rate is kept; the second port has no counters, so no totals.
    assert hass.states.get("sensor.nas_lan_1_download") is not None
    assert hass.states.get("sensor.nas_lan_2_data_received") is None


async def test_no_traffic_totals_without_snmp(
    hass: HomeAssistant, adm: AiohttpClientMocker, config_entry: MockConfigEntry
) -> None:
    await setup_entry(hass, config_entry)
    assert hass.states.get("sensor.nas_lan_1_download") is not None
    assert hass.states.get("sensor.nas_lan_1_data_received") is None
