"""Tests for setting up and unloading the integration."""

from unittest.mock import AsyncMock, MagicMock, patch

from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.test_util.aiohttp import (
    AiohttpClientMocker,
)

from custom_components.asustor import async_remove_config_entry_device
from custom_components.asustor.aioasustor import NasData, SourceData, SystemInfo
from custom_components.asustor.const import (
    CONF_PASSPORT,
    CONF_SNMP_COMMUNITY,
    CONF_SNMP_ENABLED,
    CONF_SNMP_VERSION,
    DOMAIN,
)
from custom_components.asustor.entity import disk_device_id
from homeassistant.config_entries import SOURCE_REAUTH, ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from tests.integration.conftest import setup_entry
from tests.payloads import (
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
