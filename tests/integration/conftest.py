"""Fixtures for Home Assistant integration tests."""

from collections.abc import Iterator
from unittest.mock import PropertyMock, patch

import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.test_util.aiohttp import (
    AiohttpClientMocker,
)

from custom_components.asustor.const import DOMAIN
from homeassistant.const import (
    CONF_HOST,
    CONF_MAC,
    CONF_PASSWORD,
    CONF_PORT,
    CONF_SSL,
    CONF_USERNAME,
    CONF_VERIFY_SSL,
)
from homeassistant.core import HomeAssistant
from tests.payloads import HOST, MAC, PORT, SERIAL, register_adm

ENTRY_DATA = {
    CONF_HOST: HOST,
    CONF_PORT: PORT,
    CONF_SSL: True,
    CONF_VERIFY_SSL: False,
    CONF_USERNAME: "ha",
    CONF_PASSWORD: "secret",
    CONF_MAC: MAC,
}


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations: None) -> None:
    """Let Home Assistant load custom_components/asustor in every test here."""


@pytest.fixture
def config_entry() -> MockConfigEntry:
    """A configured NAS (not yet added to Home Assistant)."""
    return MockConfigEntry(
        domain=DOMAIN,
        title="nas",
        unique_id=SERIAL,
        data=dict(ENTRY_DATA),
    )


@pytest.fixture
def adm(aioclient_mock: AiohttpClientMocker) -> AiohttpClientMocker:
    """ADM answering every call the integration makes."""
    register_adm(aioclient_mock)
    return aioclient_mock


@pytest.fixture
def entities_enabled() -> Iterator[None]:
    """Create entities that are disabled by default as enabled."""
    with patch(
        "homeassistant.helpers.entity.Entity.entity_registry_enabled_default",
        new_callable=PropertyMock,
        return_value=True,
    ):
        yield


async def setup_entry(hass: HomeAssistant, entry: MockConfigEntry) -> None:
    """Add the entry and set it up."""
    entry.add_to_hass(hass)
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
