"""Tests for the sidebar panel, the dashboard card and their WebSocket API."""

from pathlib import Path
from typing import Any
from unittest.mock import patch

from freezegun.api import FrozenDateTimeFactory
import pytest
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    async_fire_time_changed,
)
from pytest_homeassistant_custom_component.test_util.aiohttp import (
    AiohttpClientMocker,
)
from pytest_homeassistant_custom_component.typing import (
    ClientSessionGenerator,
    MockHAClientWebSocket,
    WebSocketGenerator,
)

from custom_components.asustor.config_flow import SECTION_SNMP
from custom_components.asustor.const import (
    CONF_SIDEBAR_PANEL,
    CONF_SNMP_ENABLED,
    CONF_SNMP_PORT,
    CONF_SNMP_VERSION,
    DOMAIN,
    UPDATE_INTERVAL,
)
from custom_components.asustor.entity import disk_device_id
from custom_components.asustor.panel import PANEL_URL_PATH
from homeassistant.components.frontend import (
    DATA_EXTRA_MODULE_URL,
    DATA_PANELS,
    UrlManager,
)
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.setup import async_setup_component
from tests.integration.conftest import setup_entry
from tests.payloads import SERIAL, register_adm, reply

SYSINFO_KEY = ("post", "information/sysinfo.cgi", "act=sys")


@pytest.fixture
async def frontend(hass: HomeAssistant) -> UrlManager:
    """Home Assistant's frontend, as far as the panel and card need it."""
    assert await async_setup_component(hass, "http", {})
    hass.config.components.add("frontend")
    manager = hass.data[DATA_EXTRA_MODULE_URL] = UrlManager(lambda *_: None, [])
    return manager


async def _subscribe(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> MockHAClientWebSocket:
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": f"{DOMAIN}/subscribe"})
    result = await client.receive_json()
    assert result["success"]
    return client


async def _next(client: MockHAClientWebSocket) -> list[dict[str, Any]]:
    message = await client.receive_json()
    assert message["type"] == "event"
    nas: list[dict[str, Any]] = message["event"]["nas"]
    return nas


def _entity_ids(nas: dict[str, Any]) -> dict[str, str]:
    """Every entity the NAS lists, by the unique ID it should have."""
    found = {f"{SERIAL}_{key}": entity_id for key, entity_id in nas["entities"].items()}
    for kind in (
        "disks",
        "volumes",
        "interfaces",
        "fans",
        "cores",
        "apps",
        "backups",
        "sync_connections",
    ):
        for item in nas[kind]:
            found |= {
                f"{SERIAL}_{key}_{item['key']}": entity_id
                for key, entity_id in item["entities"].items()
            }
    return found


async def test_subscription_lists_every_entity(
    hass: HomeAssistant,
    config_entry: MockConfigEntry,
    adm: AiohttpClientMocker,
    hass_ws_client: WebSocketGenerator,
) -> None:
    """Each entity of the NAS is listed with the reading it shows."""
    await setup_entry(hass, config_entry)
    client = await _subscribe(hass, hass_ws_client)

    [nas] = await _next(client)

    registry = er.async_get(hass)
    entries = er.async_entries_for_config_entry(registry, config_entry.entry_id)
    assert _entity_ids(nas) == {entry.unique_id: entry.entity_id for entry in entries}
    # Disabled entities are listed too, so the panel can offer to enable them.
    switch = nas["apps"][0]["entities"]["app"]
    assert (
        registry.async_get(switch).disabled_by is er.RegistryEntryDisabler.INTEGRATION
    )
    assert hass.states.get(switch) is None


async def test_subscription_describes_the_nas(
    hass: HomeAssistant,
    config_entry: MockConfigEntry,
    adm: AiohttpClientMocker,
    hass_ws_client: WebSocketGenerator,
) -> None:
    """The readings fill in what no entity shows."""
    await setup_entry(hass, config_entry)
    client = await _subscribe(hass, hass_ws_client)

    [nas] = await _next(client)

    devices = dr.async_get(hass)
    nas_device = devices.async_get_device_by_identifier(
        (DOMAIN, SERIAL), config_entry.entry_id
    )
    assert nas_device is not None
    assert nas["entry_id"] == config_entry.entry_id
    assert nas["title"] == "nas"
    assert nas["device_id"] == nas_device.id
    assert nas["online"] is True
    assert nas["configuration_url"] == "https://192.0.2.20:8001"
    assert nas["snmp_standing_in"] == []
    assert nas["system"]["model"] == "FS6806X"
    assert nas["system"]["boot_time"].endswith("+00:00")
    assert nas["resources"]["memory_used_percent"] is not None
    assert "fans" not in nas["resources"]

    disk = nas["disks"][0]
    drive = devices.async_get_device_by_identifier(
        (DOMAIN, disk_device_id(SERIAL, disk["key"])), config_entry.entry_id
    )
    assert drive is not None
    assert disk["device_id"] == drive.id
    assert disk["bay"]
    assert {"problem", "smart_ok", "kind"} <= disk.keys()

    port = nas["interfaces"][0]
    assert "sampled_at" not in port
    assert port["name"]
    assert {"used_percent", "degraded"} <= nas["volumes"][0].keys()
    assert "update_available" in nas["apps"][0]
    assert {"problem", "status"} <= nas["sync_connections"][0].keys()


async def test_subscription_follows_polls_and_unloading(
    hass: HomeAssistant,
    config_entry: MockConfigEntry,
    adm: AiohttpClientMocker,
    hass_ws_client: WebSocketGenerator,
    freezer: FrozenDateTimeFactory,
) -> None:
    """A poll sends the NAS again; an unloaded NAS is left out."""
    await setup_entry(hass, config_entry)
    client = await _subscribe(hass, hass_ws_client)
    assert [nas["online"] for nas in await _next(client)] == [True]

    # Another integration's entries changing is none of its business.
    other = MockConfigEntry(domain="other")
    other.add_to_hass(hass)
    hass.config_entries.async_update_entry(other, title="Other")
    adm.clear_requests()
    register_adm(adm, {SYSINFO_KEY: reply(status=500)})
    freezer.tick(UPDATE_INTERVAL)
    async_fire_time_changed(hass)
    await hass.async_block_till_done()
    assert [nas["online"] for nas in await _next(client)] == [False]

    assert await hass.config_entries.async_unload(config_entry.entry_id)
    await hass.async_block_till_done()
    assert await _next(client) == []


async def test_panel_and_card_are_served(
    hass: HomeAssistant,
    frontend: UrlManager,
    config_entry: MockConfigEntry,
    adm: AiohttpClientMocker,
    hass_client: ClientSessionGenerator,
) -> None:
    """The panel is in the sidebar for admins; the card loads on every page."""
    await setup_entry(hass, config_entry)

    panel = hass.data[DATA_PANELS][PANEL_URL_PATH]
    assert panel.sidebar_title == "Asustor NAS"
    assert panel.sidebar_icon == "mdi:nas"
    assert panel.require_admin is True
    custom = panel.config["_panel_custom"]
    assert custom["name"] == "asustor-panel"
    assert custom["module_url"].startswith("/asustor_frontend/asustor-panel.js?v=")
    [card] = frontend.urls
    assert card.startswith("/asustor_frontend/asustor-card.js?v=")

    client = await hass_client()
    for url in (custom["module_url"], card):
        response = await client.get(url)
        assert response.status == 200
        assert response.content_type == "text/javascript"


async def test_panel_stays_while_a_nas_is_set_up(
    hass: HomeAssistant,
    frontend: UrlManager,
    config_entry: MockConfigEntry,
    adm: AiohttpClientMocker,
) -> None:
    """The panel and card go with the last NAS, and come back with the next."""
    await setup_entry(hass, config_entry)
    other = MockConfigEntry(domain=DOMAIN, state=ConfigEntryState.LOADED)
    other.add_to_hass(hass)

    assert await hass.config_entries.async_unload(config_entry.entry_id)
    assert PANEL_URL_PATH in hass.data[DATA_PANELS]
    assert len(frontend.urls) == 1

    other.mock_state(hass, ConfigEntryState.NOT_LOADED)
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    assert await hass.config_entries.async_unload(config_entry.entry_id)
    assert PANEL_URL_PATH not in hass.data[DATA_PANELS]
    assert not frontend.urls

    assert await hass.config_entries.async_setup(config_entry.entry_id)
    await hass.async_block_till_done()
    assert PANEL_URL_PATH in hass.data[DATA_PANELS]
    assert len(frontend.urls) == 1


async def test_a_nas_can_stay_out_of_the_panel(
    hass: HomeAssistant,
    frontend: UrlManager,
    config_entry: MockConfigEntry,
    adm: AiohttpClientMocker,
    hass_ws_client: WebSocketGenerator,
) -> None:
    """Without the panel the card still loads, and still lists the NAS."""
    config_entry.add_to_hass(hass)
    hass.config_entries.async_update_entry(
        config_entry, options={CONF_SIDEBAR_PANEL: False}
    )
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    await hass.async_block_till_done()

    assert PANEL_URL_PATH not in hass.data.get(DATA_PANELS, {})
    assert len(frontend.urls) == 1
    client = await _subscribe(hass, hass_ws_client)
    assert [nas["panel"] for nas in await _next(client)] == [False]


async def test_options_turn_the_panel_off_and_on(
    hass: HomeAssistant,
    frontend: UrlManager,
    config_entry: MockConfigEntry,
    adm: AiohttpClientMocker,
) -> None:
    """The panel leaves and comes back as the option changes."""
    await setup_entry(hass, config_entry)
    assert PANEL_URL_PATH in hass.data[DATA_PANELS]

    for panel in (False, True):
        result = await hass.config_entries.options.async_init(config_entry.entry_id)
        await hass.config_entries.options.async_configure(
            result["flow_id"],
            {
                CONF_SIDEBAR_PANEL: panel,
                SECTION_SNMP: {
                    CONF_SNMP_ENABLED: False,
                    CONF_SNMP_VERSION: "v2c",
                    CONF_SNMP_PORT: 161,
                },
            },
        )
        await hass.async_block_till_done()
        assert config_entry.state is ConfigEntryState.LOADED
        assert (PANEL_URL_PATH in hass.data[DATA_PANELS]) is panel
        assert len(frontend.urls) == 1


async def test_panel_stays_while_a_nas_shows_in_it(
    hass: HomeAssistant,
    frontend: UrlManager,
    config_entry: MockConfigEntry,
    adm: AiohttpClientMocker,
) -> None:
    """With two NAS, the panel follows the one that shows in it."""
    await setup_entry(hass, config_entry)
    hidden = MockConfigEntry(
        domain=DOMAIN,
        state=ConfigEntryState.LOADED,
        options={CONF_SIDEBAR_PANEL: False},
    )
    hidden.add_to_hass(hass)

    # The other NAS is still set up, so the card stays; the panel goes.
    assert await hass.config_entries.async_unload(config_entry.entry_id)
    assert PANEL_URL_PATH not in hass.data[DATA_PANELS]
    assert len(frontend.urls) == 1

    # A NAS out of the panel keeps the panel while another shows in it.
    shown = MockConfigEntry(domain=DOMAIN, state=ConfigEntryState.LOADED)
    shown.add_to_hass(hass)
    hass.config_entries.async_update_entry(
        config_entry, options={CONF_SIDEBAR_PANEL: False}
    )
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    await hass.async_block_till_done()
    assert PANEL_URL_PATH in hass.data[DATA_PANELS]
    assert await hass.config_entries.async_unload(config_entry.entry_id)
    assert PANEL_URL_PATH in hass.data[DATA_PANELS]


async def test_card_loads_while_the_nas_is_off(
    hass: HomeAssistant,
    frontend: UrlManager,
    config_entry: MockConfigEntry,
    aioclient_mock: AiohttpClientMocker,
) -> None:
    """A NAS that is off as Home Assistant starts leaves dashboards working.

    Pages only load the card as they open, so a card added once the NAS
    answers would be missing from every page already open.
    """
    register_adm(aioclient_mock, {SYSINFO_KEY: reply(status=500)})
    await setup_entry(hass, config_entry)
    assert config_entry.state is ConfigEntryState.SETUP_RETRY
    assert len(frontend.urls) == 1
    # The panel shows loaded NAS only; it waits for this one.
    assert PANEL_URL_PATH not in hass.data.get(DATA_PANELS, {})

    # Deleting a NAS that never came up takes the card along.
    await hass.config_entries.async_remove(config_entry.entry_id)
    await hass.async_block_till_done()
    assert not frontend.urls


async def test_missing_files_leave_out_the_panel(
    hass: HomeAssistant,
    *,
    frontend: UrlManager,
    config_entry: MockConfigEntry,
    adm: AiohttpClientMocker,
    tmp_path: Path,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Without its files the panel is left out; the NAS still sets up."""
    with patch("custom_components.asustor.panel.FRONTEND_DIR", tmp_path):
        await setup_entry(hass, config_entry)

    assert config_entry.state is ConfigEntryState.LOADED
    assert PANEL_URL_PATH not in hass.data.get(DATA_PANELS, {})
    assert not frontend.urls
    assert "The panel and card are missing" in caplog.text


async def test_no_panel_without_the_frontend(
    hass: HomeAssistant, config_entry: MockConfigEntry, adm: AiohttpClientMocker
) -> None:
    """A Home Assistant without its frontend gets no panel."""
    await setup_entry(hass, config_entry)

    assert config_entry.state is ConfigEntryState.LOADED
    assert PANEL_URL_PATH not in hass.data.get(DATA_PANELS, {})
