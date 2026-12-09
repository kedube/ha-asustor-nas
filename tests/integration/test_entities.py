"""Tests for the entities: readings and actions."""

from datetime import datetime, timedelta
from unittest.mock import AsyncMock, patch

import pytest
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    mock_restore_cache_with_extra_data,
)
from pytest_homeassistant_custom_component.test_util.aiohttp import (
    AiohttpClientMocker,
)

from custom_components.asustor.aioasustor import AsustorConnectionError
from custom_components.asustor.const import DOMAIN
from homeassistant.components.button import DOMAIN as BUTTON_DOMAIN, SERVICE_PRESS
from homeassistant.components.homeassistant.exposed_entities import (
    async_should_expose,
)
from homeassistant.components.switch import DOMAIN as SWITCH_DOMAIN
from homeassistant.components.update import (
    ATTR_IN_PROGRESS,
    ATTR_INSTALLED_VERSION,
    ATTR_LATEST_VERSION,
    ATTR_RELEASE_SUMMARY,
    ATTR_RELEASE_URL,
    DOMAIN as UPDATE_DOMAIN,
    SERVICE_INSTALL,
)
from homeassistant.const import (
    ATTR_ENTITY_ID,
    ATTR_ENTITY_PICTURE,
    SERVICE_TURN_OFF,
    SERVICE_TURN_ON,
    STATE_OFF,
    STATE_ON,
    STATE_UNAVAILABLE,
    STATE_UNKNOWN,
    EntityCategory,
)
from homeassistant.core import HomeAssistant, State
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.icon import async_get_icons
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util
from tests.integration.conftest import setup_entry
from tests.payloads import (
    APPS,
    DISKS,
    MAC,
    SYSINFO,
    VOLUMES,
    calls,
    register_adm,
    reply,
)

SYSINFO_KEY = ("post", "information/sysinfo.cgi", "act=sys")
NONSTOP_KEY = ("post", "admin.cgi", "act=get-nonstop")


@pytest.fixture
async def loaded(
    hass: HomeAssistant,
    adm: AiohttpClientMocker,
    config_entry: MockConfigEntry,
    entities_enabled: None,
) -> MockConfigEntry:
    await setup_entry(hass, config_entry)
    return config_entry


def state(hass: HomeAssistant, entity_id: str) -> str:
    current = hass.states.get(entity_id)
    assert current is not None, entity_id
    return current.state


@pytest.mark.usefixtures("loaded")
@pytest.mark.parametrize(
    ("entity_id", "expected"),
    [
        ("sensor.nas_cpu_usage", "10.0"),
        ("sensor.nas_cpu_core_2_usage", "20.0"),
        ("sensor.nas_memory_usage", "25.0"),
        ("sensor.nas_installed_memory", "16.0"),
        ("sensor.nas_cpu_temperature", "48.0"),
        ("sensor.nas_system_temperature", "41.0"),
        ("sensor.nas_network_chip_temperature", "55.0"),
        ("sensor.nas_fan_1_speed", "1180"),
        ("sensor.nas_volume_1_usage", "25.0"),
        ("sensor.nas_volume_1_used_space", "1000.0"),
        ("sensor.nas_volume_1_status", "healthy"),
        ("sensor.nas_volume_1_raid_level", "raid5"),
        ("sensor.nas_volume_1_file_system", "btrfs"),
        ("sensor.nas_volume_1_sync_progress", STATE_UNKNOWN),
        ("sensor.nas_m_2_1_temperature", "45.0"),
        ("sensor.nas_m_2_1_status", "sync"),
        ("sensor.nas_m_2_1_s_m_a_r_t_status", "healthy"),
        ("sensor.nas_m_2_1_life_remaining", "99"),
        ("sensor.nas_m_2_1_capacity", "2000.4"),
        ("sensor.nas_m_2_1_data_written", "1.09951"),
        ("sensor.nas_m_2_2_temperature", "45.0"),
        # From the second drive's NVMe log.
        ("sensor.nas_m_2_2_life_remaining", "98"),
        ("sensor.nas_m_2_2_data_written", "1.024"),
        ("sensor.nas_lan_1_download", "16.384"),
        ("sensor.nas_lan_1_link_speed", "10000"),
        ("sensor.nas_ups_battery", "100"),
        ("sensor.nas_ups_runtime", "45.0"),
        ("sensor.nas_backup_photos", "finished"),
        ("sensor.nas_backup_photos_last_run", "2026-12-07T07:00:00+00:00"),
        ("sensor.nas_backup_offsite", "finished"),
        ("sensor.nas_datasync_offsite_photos", "scheduled"),
        ("sensor.nas_datasync_offsite_photos_files_not_synced", "0"),
        ("sensor.nas_datasync_offsite_photos_next_sync", "2026-12-07T16:00:00+00:00"),
        ("binary_sensor.nas_datasync_offsite_photos_problem", STATE_OFF),
        ("sensor.nas_datasync_dropbox", "auth_failed"),
        ("sensor.nas_datasync_dropbox_files_not_synced", "12"),
        ("sensor.nas_datasync_dropbox_next_sync", STATE_UNKNOWN),
        ("binary_sensor.nas_datasync_dropbox_problem", STATE_ON),
        ("binary_sensor.nas_lan_1_link", STATE_ON),
        ("binary_sensor.nas_lan_2_link", STATE_OFF),
        ("binary_sensor.nas_m_2_1_drive_problem", STATE_OFF),
        ("binary_sensor.nas_m_2_2_drive_problem", STATE_OFF),
        ("binary_sensor.nas_volume_1_problem", STATE_OFF),
        ("binary_sensor.nas_ups_on_battery", STATE_OFF),
        ("switch.nas_docker_engine", STATE_ON),
        ("switch.nas_plex_media_server", STATE_OFF),
        ("switch.nas_datasync_center", STATE_ON),
        ("update.nas_adm", STATE_ON),
        ("update.nas_docker_engine_update", STATE_ON),
        ("update.nas_plex_media_server_update", STATE_OFF),
    ],
)
async def test_readings(hass: HomeAssistant, entity_id: str, expected: str) -> None:
    assert state(hass, entity_id) == expected


async def test_drive_reading_that_shows_up_later(
    hass: HomeAssistant, loaded: MockConfigEntry
) -> None:
    # The second drive has no S.M.A.R.T. verdict, so no sensor for it ...
    assert hass.states.get("sensor.nas_m_2_2_s_m_a_r_t_status") is None
    coordinator = loaded.runtime_data
    data = coordinator.data
    data.disks["m_2_2"].smart_status = "Healthy"
    coordinator.async_set_updated_data(data)
    await hass.async_block_till_done()
    # ... until one arrives.
    assert state(hass, "sensor.nas_m_2_2_s_m_a_r_t_status") == "healthy"


async def test_unknown_statuses_are_dropped(
    hass: HomeAssistant,
    aioclient_mock: AiohttpClientMocker,
    config_entry: MockConfigEntry,
) -> None:
    volumes = {"success": True, "volumes": [{**VOLUMES["volumes"][0], "state": "odd"}]}
    disks = {
        "success": True,
        "disks": [{**DISKS["disks"][0], "hdd_status": "Faulty Spare"}],
    }
    register_adm(
        aioclient_mock,
        {
            ("post", "storageManager/volume.cgi", "act=list"): volumes,
            ("post", "storageManager/disk_smart.cgi", "act=list"): disks,
        },
    )
    await setup_entry(hass, config_entry)
    assert state(hass, "sensor.nas_volume_1_status") == STATE_UNKNOWN
    assert state(hass, "sensor.nas_m_2_1_status") == "faulty_spare"
    assert state(hass, "binary_sensor.nas_m_2_1_drive_problem") == STATE_ON


async def test_update_attributes(hass: HomeAssistant, loaded: MockConfigEntry) -> None:
    adm = hass.states.get("update.nas_adm")
    assert adm is not None
    assert adm.attributes[ATTR_INSTALLED_VERSION] == "5.1.5.RNU1"
    assert adm.attributes[ATTR_LATEST_VERSION] == "5.1.6.RNA1"
    assert adm.attributes[ATTR_RELEASE_URL] == "https://example.com/adm-5.1.6"
    assert adm.attributes[ATTR_IN_PROGRESS] is False
    docker = hass.states.get("update.nas_docker_engine_update")
    assert docker is not None
    assert docker.attributes[ATTR_INSTALLED_VERSION] == "26.1.0"
    assert docker.attributes[ATTR_LATEST_VERSION] == "27.0.1"
    assert docker.attributes[ATTR_RELEASE_SUMMARY] == "Fixed container restarts."


@pytest.mark.parametrize(
    "entity_id", ["update.nas_adm", "update.nas_docker_engine_update"]
)
async def test_update_shows_an_icon_not_the_logo(
    hass: HomeAssistant, loaded: MockConfigEntry, entity_id: str
) -> None:
    current = hass.states.get(entity_id)
    assert current is not None
    assert ATTR_ENTITY_PICTURE not in current.attributes
    entry = er.async_get(hass).async_get(entity_id)
    assert entry is not None
    icons = await async_get_icons(hass, "entity", [DOMAIN])
    assert entry.translation_key in icons[DOMAIN][UPDATE_DOMAIN]


async def test_firmware_without_a_known_latest_version(
    hass: HomeAssistant, loaded: MockConfigEntry
) -> None:
    coordinator = loaded.runtime_data
    data = coordinator.data
    assert data.firmware is not None
    data.firmware.latest_version = None
    data.system.update_available = False
    coordinator.async_set_updated_data(data)
    assert state(hass, "update.nas_adm") == STATE_OFF

    data.system.update_available = None
    data.firmware = None
    coordinator.async_set_updated_data(data)
    assert state(hass, "update.nas_adm") == STATE_UNKNOWN


@pytest.mark.parametrize(
    ("entity_id", "act"),
    [
        ("button.nas_restart", "restart"),
        ("button.nas_shut_down", "shutdown"),
        ("button.nas_sleep", "suspend"),
    ],
)
async def test_power_buttons(
    hass: HomeAssistant,
    adm: AiohttpClientMocker,
    loaded: MockConfigEntry,
    entity_id: str,
    act: str,
) -> None:
    await hass.services.async_call(
        BUTTON_DOMAIN, SERVICE_PRESS, {ATTR_ENTITY_ID: entity_id}, blocking=True
    )
    assert calls(adm, "admin.cgi", act)


async def test_power_button_refused_while_busy(
    hass: HomeAssistant, adm: AiohttpClientMocker, loaded: MockConfigEntry
) -> None:
    adm.clear_requests()
    register_adm(adm, {NONSTOP_KEY: {"success": True, "nonstop": "raid-resync"}})
    with pytest.raises(HomeAssistantError) as caught:
        await hass.services.async_call(
            BUTTON_DOMAIN,
            SERVICE_PRESS,
            {ATTR_ENTITY_ID: "button.nas_restart"},
            blocking=True,
        )
    assert caught.value.translation_key == "nas_busy"
    assert caught.value.translation_placeholders == {"task": "raid-resync"}
    assert not calls(adm, "admin.cgi", "restart")


async def test_failed_action(
    hass: HomeAssistant, adm: AiohttpClientMocker, loaded: MockConfigEntry
) -> None:
    adm.clear_requests()
    register_adm(adm, {NONSTOP_KEY: reply(status=500)})
    with pytest.raises(HomeAssistantError) as caught:
        await hass.services.async_call(
            BUTTON_DOMAIN,
            SERVICE_PRESS,
            {ATTR_ENTITY_ID: "button.nas_shut_down"},
            blocking=True,
        )
    assert caught.value.translation_key == "action_failed"


async def test_wake_button_works_while_the_nas_is_down(
    hass: HomeAssistant, adm: AiohttpClientMocker, loaded: MockConfigEntry
) -> None:
    adm.clear_requests()
    register_adm(adm, {SYSINFO_KEY: reply(status=500)})
    await loaded.runtime_data.async_refresh()
    await hass.async_block_till_done()
    assert state(hass, "sensor.nas_cpu_usage") == STATE_UNAVAILABLE
    assert state(hass, "button.nas_wake") != STATE_UNAVAILABLE

    with patch(
        "custom_components.asustor.button.async_send_magic_packet",
        new_callable=AsyncMock,
    ) as send:
        await hass.services.async_call(
            BUTTON_DOMAIN,
            SERVICE_PRESS,
            {ATTR_ENTITY_ID: "button.nas_wake"},
            blocking=True,
        )
    send.assert_awaited_once_with(MAC)


async def test_wake_button_errors(hass: HomeAssistant, loaded: MockConfigEntry) -> None:
    with (
        patch(
            "custom_components.asustor.button.async_send_magic_packet",
            new_callable=AsyncMock,
            side_effect=AsustorConnectionError("no socket"),
        ),
        pytest.raises(HomeAssistantError),
    ):
        await hass.services.async_call(
            BUTTON_DOMAIN,
            SERVICE_PRESS,
            {ATTR_ENTITY_ID: "button.nas_wake"},
            blocking=True,
        )


async def test_no_wake_button_without_wake_on_lan(
    hass: HomeAssistant,
    aioclient_mock: AiohttpClientMocker,
    config_entry: MockConfigEntry,
) -> None:
    from tests.payloads import LOGIN

    register_adm(
        aioclient_mock,
        {
            ("post", "login.cgi", "act=login"): {
                **LOGIN,
                "canwol": False,
                "cansuspend": False,
            }
        },
    )
    await setup_entry(hass, config_entry)
    assert hass.states.get("button.nas_wake") is None
    assert hass.states.get("button.nas_sleep") is None


@pytest.mark.parametrize(
    ("service", "act"), [(SERVICE_TURN_ON, "enable"), (SERVICE_TURN_OFF, "disable")]
)
async def test_app_switch(
    hass: HomeAssistant,
    adm: AiohttpClientMocker,
    loaded: MockConfigEntry,
    service: str,
    act: str,
) -> None:
    await hass.services.async_call(
        SWITCH_DOMAIN,
        service,
        {ATTR_ENTITY_ID: "switch.nas_docker_engine"},
        blocking=True,
    )
    ((_, _, form),) = calls(adm, "appcentral.cgi", act)
    assert form == {"name": "docker-ce"}


async def test_apps_without_on_off_get_no_switch(
    hass: HomeAssistant,
    aioclient_mock: AiohttpClientMocker,
    config_entry: MockConfigEntry,
    entities_enabled: None,
) -> None:
    items = [{**APPS["items"][0]}, {**APPS["items"][1]}]
    del items[1]["enabled"]
    register_adm(
        aioclient_mock,
        {
            ("post", "appCentral/appcentral.cgi", "act=list-installed"): {
                "success": True,
                "items": items,
            }
        },
    )
    await setup_entry(hass, config_entry)
    assert hass.states.get("switch.nas_docker_engine") is not None
    assert hass.states.get("switch.nas_plex_media_server") is None


async def test_install_adm_update(
    hass: HomeAssistant, adm: AiohttpClientMocker, loaded: MockConfigEntry
) -> None:
    adm.clear_requests()
    register_adm(
        adm,
        {
            ("get", "settings/firmwarestatus.cgi", "act=get_updating_status"): {
                "success": True,
                "phase": 4,
                "progress": 50,
            }
        },
    )
    await hass.services.async_call(
        UPDATE_DOMAIN,
        SERVICE_INSTALL,
        {ATTR_ENTITY_ID: "update.nas_adm"},
        blocking=True,
    )
    assert calls(adm, "firmwareupdate.cgi", "update_via_liveupdate")
    current = hass.states.get("update.nas_adm")
    assert current is not None
    assert current.attributes[ATTR_IN_PROGRESS] is True
    assert current.attributes["update_percentage"] == 55


async def test_install_app_update(
    hass: HomeAssistant, adm: AiohttpClientMocker, loaded: MockConfigEntry
) -> None:
    installing = {
        "success": True,
        "items": [{**APPS["items"][0], "status": "installing", "progress": 30}],
    }
    adm.clear_requests()
    register_adm(
        adm,
        {("post", "appCentral/appcentral.cgi", "act=list-installed"): installing},
    )
    await hass.services.async_call(
        UPDATE_DOMAIN,
        SERVICE_INSTALL,
        {ATTR_ENTITY_ID: "update.nas_docker_engine_update"},
        blocking=True,
    )
    ((_, _, form),) = calls(adm, "appcentral.cgi", "install")
    assert form["id"] == "1234"
    current = hass.states.get("update.nas_docker_engine_update")
    assert current is not None
    assert current.attributes[ATTR_IN_PROGRESS] is True
    assert current.attributes["update_percentage"] == 30


async def test_last_boot_does_not_jitter(
    hass: HomeAssistant, adm: AiohttpClientMocker, loaded: MockConfigEntry
) -> None:
    before = state(hass, "sensor.nas_last_boot")
    adm.clear_requests()
    register_adm(adm, {SYSINFO_KEY: {**SYSINFO, "uptime": SYSINFO["uptime"] + 7}})
    await loaded.runtime_data.async_refresh()
    await hass.async_block_till_done()
    assert state(hass, "sensor.nas_last_boot") == before


async def test_temperatures_are_diagnostic(
    hass: HomeAssistant, adm: AiohttpClientMocker, config_entry: MockConfigEntry
) -> None:
    """Temperature sensors are exposed to voice assistants unless they are
    diagnostic; a NAS's temperatures are no room's."""
    assert await async_setup_component(hass, "homeassistant", {})
    await setup_entry(hass, config_entry)
    registry = er.async_get(hass)
    for entity_id in (
        "sensor.nas_cpu_temperature",
        "sensor.nas_system_temperature",
        "sensor.nas_network_chip_temperature",
        "sensor.nas_m_2_1_temperature",
    ):
        entry = registry.async_get(entity_id)
        assert entry is not None, entity_id
        assert entry.entity_category is EntityCategory.DIAGNOSTIC
        assert not async_should_expose(hass, "conversation", entity_id)


def _shown_boot(when: datetime) -> tuple[State, dict]:
    """What Home Assistant saved of the last boot sensor before a restart."""
    stamp = when.isoformat()
    return (
        State("sensor.nas_last_boot", stamp),
        {
            "native_value": {
                "__type": "<class 'datetime.datetime'>",
                "isoformat": stamp,
            },
            "native_unit_of_measurement": None,
        },
    )


async def test_last_boot_survives_a_reload(
    hass: HomeAssistant, adm: AiohttpClientMocker, config_entry: MockConfigEntry
) -> None:
    """Working the boot time out again can put it a second off."""
    reported = dt_util.utcnow() - timedelta(seconds=SYSINFO["uptime"])
    shown = (reported - timedelta(seconds=1)).replace(microsecond=0)
    mock_restore_cache_with_extra_data(hass, [_shown_boot(shown)])
    await setup_entry(hass, config_entry)
    assert state(hass, "sensor.nas_last_boot") == shown.isoformat()

    await hass.config_entries.async_reload(config_entry.entry_id)
    await hass.async_block_till_done()
    assert state(hass, "sensor.nas_last_boot") == shown.isoformat()


async def test_last_boot_moves_after_a_reboot(
    hass: HomeAssistant, adm: AiohttpClientMocker, config_entry: MockConfigEntry
) -> None:
    before = (dt_util.utcnow() - timedelta(days=30)).replace(microsecond=0)
    mock_restore_cache_with_extra_data(hass, [_shown_boot(before)])
    await setup_entry(hass, config_entry)
    shown = datetime.fromisoformat(state(hass, "sensor.nas_last_boot"))
    reported = dt_util.utcnow() - timedelta(seconds=SYSINFO["uptime"])
    assert abs(shown - reported) < timedelta(seconds=5)

    # A reboot while Home Assistant runs moves it too.
    adm.clear_requests()
    register_adm(adm, {SYSINFO_KEY: {**SYSINFO, "uptime": 60}})
    await config_entry.runtime_data.async_refresh()
    await hass.async_block_till_done()
    rebooted = datetime.fromisoformat(state(hass, "sensor.nas_last_boot"))
    assert abs(rebooted - (dt_util.utcnow() - timedelta(seconds=60))) < timedelta(
        seconds=5
    )
