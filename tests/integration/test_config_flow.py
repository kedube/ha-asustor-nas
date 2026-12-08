"""Tests for the config flow and the options flow."""

from collections.abc import Iterator
from ipaddress import ip_address
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    get_schema_suggested_value,
)

from custom_components.asustor.aioasustor import (
    AsustorAuthenticationError,
    AsustorConnectionError,
    AsustorPermissionError,
    AsustorResponseError,
    AsustorSnmpError,
    AsustorTwoFactorInvalidError,
    AsustorTwoFactorRequiredError,
    SystemInfo,
)
from custom_components.asustor.config_flow import SECTION_SNMP
from custom_components.asustor.const import (
    CONF_OTP,
    CONF_PASSPORT,
    CONF_SIDEBAR_PANEL,
    CONF_SNMP_AUTH_KEY,
    CONF_SNMP_AUTH_PROTOCOL,
    CONF_SNMP_COMMUNITY,
    CONF_SNMP_ENABLED,
    CONF_SNMP_PORT,
    CONF_SNMP_PRIV_PROTOCOL,
    CONF_SNMP_USERNAME,
    CONF_SNMP_VERSION,
    DOMAIN,
)
from homeassistant.config_entries import (
    SOURCE_IGNORE,
    SOURCE_USER,
    SOURCE_ZEROCONF,
    ConfigEntryState,
)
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
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers.service_info.zeroconf import ZeroconfServiceInfo
from tests.integration.conftest import ENTRY_DATA
from tests.payloads import HOST, MAC, PASSPORT, SERIAL

USER_INPUT = {
    CONF_HOST: HOST,
    CONF_PORT: 8001,
    CONF_SSL: True,
    CONF_VERIFY_SSL: False,
    CONF_USERNAME: "ha",
    CONF_PASSWORD: "secret",
}
NAS = SystemInfo(serial=SERIAL, hostname="nas", mac=MAC)

TXT = {
    "httpport": "8000",
    "httpenabled": "No",
    "httpsport": "8001",
    "httpsenabled": "Yes",
    "model": "FS6806X",
    "serialnumber": SERIAL,
    "hostid": "02-11-32-AA-BB-CC",
}


def zeroconf(properties: dict[str, Any], host: str = HOST) -> ZeroconfServiceInfo:
    return ZeroconfServiceInfo(
        ip_address=ip_address(host),
        ip_addresses=[ip_address(host)],
        port=8001,
        hostname="nas.local.",
        type="_ASUSTOR_ADM._tcp.local.",
        name="nas._ASUSTOR_ADM._tcp.local.",
        properties=properties,
    )


@pytest.fixture
def client() -> Iterator[MagicMock]:
    """The ADM client the flow creates."""
    mock = MagicMock()
    mock.async_login = AsyncMock()
    mock.async_identify = AsyncMock(return_value=NAS)
    mock.passport = PASSPORT
    with patch(
        "custom_components.asustor.config_flow.create_adm_client", return_value=mock
    ):
        yield mock


@pytest.fixture(autouse=True)
def no_setup() -> Iterator[AsyncMock]:
    """Do not set up entries the flows create."""
    with patch(
        "custom_components.asustor.async_setup_entry", return_value=True
    ) as setup:
        yield setup


async def test_user_flow(hass: HomeAssistant, client: MagicMock) -> None:
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_USER}
    )
    assert result["type"] is FlowResultType.FORM
    assert result["step_id"] == "user"

    result = await hass.config_entries.flow.async_configure(
        result["flow_id"],
        {**USER_INPUT, CONF_HOST: " https://192.0.2.20:8001/ ", CONF_PORT: 8001.0},
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["title"] == "nas"
    assert result["result"].unique_id == SERIAL
    assert result["data"] == {
        **USER_INPUT,
        CONF_PASSPORT: PASSPORT,
        CONF_MAC: MAC,
    }
    assert isinstance(result["data"][CONF_PORT], int)
    client.async_login.assert_awaited_once_with(None)


@pytest.mark.parametrize(
    ("error", "key"),
    [
        (AsustorConnectionError("down"), "cannot_connect"),
        (AsustorAuthenticationError("no"), "invalid_auth"),
        (AsustorPermissionError("user"), "not_admin"),
        (AsustorResponseError("odd"), "invalid_response"),
        (ValueError("bug"), "unknown"),
    ],
)
async def test_user_flow_errors(
    hass: HomeAssistant, client: MagicMock, error: Exception, key: str
) -> None:
    client.async_login.side_effect = [error, None]
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_USER}
    )
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], USER_INPUT
    )
    assert result["type"] is FlowResultType.FORM
    assert result["errors"] == {"base": key}

    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], USER_INPUT
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY


async def test_user_flow_with_two_step_verification(
    hass: HomeAssistant, client: MagicMock
) -> None:
    client.async_login.side_effect = [
        AsustorTwoFactorRequiredError("code"),
        AsustorTwoFactorInvalidError("wrong"),
        AsustorTwoFactorRequiredError("still"),
        None,
    ]
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_USER}
    )
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], USER_INPUT
    )
    assert result["type"] is FlowResultType.FORM
    assert result["step_id"] == "two_factor"

    for _ in range(2):
        result = await hass.config_entries.flow.async_configure(
            result["flow_id"], {CONF_OTP: "000000"}
        )
        assert result["step_id"] == "two_factor"
        assert result["errors"] == {"base": "invalid_code"}

    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_OTP: " 123 456 "}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["data"][CONF_PASSPORT] == PASSPORT
    client.async_login.assert_awaited_with("123456")


async def test_two_step_connection_error(
    hass: HomeAssistant, client: MagicMock
) -> None:
    client.async_login.side_effect = [
        AsustorTwoFactorRequiredError("code"),
        AsustorConnectionError("gone"),
    ]
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_USER}
    )
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], USER_INPUT
    )
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_OTP: "123456"}
    )
    assert result["step_id"] == "two_factor"
    assert result["errors"] == {"base": "cannot_connect"}


async def test_user_flow_already_configured(
    hass: HomeAssistant, client: MagicMock
) -> None:
    entry = MockConfigEntry(
        domain=DOMAIN, unique_id=SERIAL, data={**ENTRY_DATA, CONF_HOST: "192.0.2.99"}
    )
    entry.add_to_hass(hass)
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_USER}
    )
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], USER_INPUT
    )
    assert result["type"] is FlowResultType.ABORT
    assert result["reason"] == "already_configured"
    assert entry.data[CONF_HOST] == HOST


async def test_zeroconf_flow(hass: HomeAssistant, client: MagicMock) -> None:
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_ZEROCONF}, data=zeroconf(TXT)
    )
    assert result["type"] is FlowResultType.FORM
    assert result["step_id"] == "zeroconf_confirm"
    assert result["description_placeholders"] == {"name": "nas", "host": HOST}

    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_USERNAME: "ha", CONF_PASSWORD: "secret"}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["data"][CONF_HOST] == HOST
    assert result["data"][CONF_PORT] == 8001
    assert result["data"][CONF_SSL] is True


async def test_zeroconf_flow_http_only_and_login_error(
    hass: HomeAssistant, client: MagicMock
) -> None:
    client.async_login.side_effect = [AsustorAuthenticationError("no"), None]
    txt = {**TXT, "httpenabled": "Yes", "httpsenabled": "No"}
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_ZEROCONF}, data=zeroconf(txt)
    )
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_USERNAME: "ha", CONF_PASSWORD: "wrong"}
    )
    assert result["errors"] == {"base": "invalid_auth"}
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_USERNAME: "ha", CONF_PASSWORD: "secret"}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert (result["data"][CONF_PORT], result["data"][CONF_SSL]) == (8000, False)


async def test_zeroconf_without_serial(hass: HomeAssistant) -> None:
    result = await hass.config_entries.flow.async_init(
        DOMAIN,
        context={"source": SOURCE_ZEROCONF},
        data=zeroconf({"model": "FS6806X"}),
    )
    assert result["type"] is FlowResultType.ABORT
    assert result["reason"] == "not_asustor"


@pytest.mark.parametrize(
    ("configured", "loaded", "expected"),
    [
        ("192.0.2.99", False, HOST),  # IP no longer answers: follow the NAS
        ("192.0.2.99", True, "192.0.2.99"),  # still works: keep it
        ("nas.local", False, "nas.local"),  # host names are kept
        (HOST, False, HOST),
    ],
)
async def test_zeroconf_already_configured(
    hass: HomeAssistant, configured: str, loaded: bool, expected: str
) -> None:
    entry = MockConfigEntry(
        domain=DOMAIN, unique_id=SERIAL, data={**ENTRY_DATA, CONF_HOST: configured}
    )
    entry.add_to_hass(hass)
    if loaded:
        entry.mock_state(hass, ConfigEntryState.LOADED)
        entry.runtime_data = MagicMock(last_update_success=True)
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_ZEROCONF}, data=zeroconf(TXT)
    )
    assert result["type"] is FlowResultType.ABORT
    assert result["reason"] == "already_configured"
    assert entry.data[CONF_HOST] == expected


async def test_zeroconf_ignored(hass: HomeAssistant) -> None:
    MockConfigEntry(
        domain=DOMAIN, unique_id=SERIAL, source=SOURCE_IGNORE, data={}
    ).add_to_hass(hass)
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": SOURCE_ZEROCONF}, data=zeroconf(TXT)
    )
    assert result["type"] is FlowResultType.ABORT
    assert result["reason"] == "already_configured"


async def test_reauth(hass: HomeAssistant, client: MagicMock) -> None:
    entry = MockConfigEntry(
        domain=DOMAIN,
        unique_id=SERIAL,
        title="nas",
        data={**ENTRY_DATA, CONF_PASSPORT: "OLD"},
    )
    entry.add_to_hass(hass)
    result = await entry.start_reauth_flow(hass)
    assert result["step_id"] == "reauth_confirm"
    assert result["description_placeholders"] == {"name": "nas"}

    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_USERNAME: "ha", CONF_PASSWORD: "new"}
    )
    assert result["type"] is FlowResultType.ABORT
    assert result["reason"] == "reauth_successful"
    assert entry.data[CONF_PASSWORD] == "new"
    assert entry.data[CONF_PASSPORT] == PASSPORT


async def test_reauth_without_new_passport(
    hass: HomeAssistant, client: MagicMock
) -> None:
    client.passport = None
    entry = MockConfigEntry(
        domain=DOMAIN, unique_id=SERIAL, data={**ENTRY_DATA, CONF_PASSPORT: "OLD"}
    )
    entry.add_to_hass(hass)
    result = await entry.start_reauth_flow(hass)
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_USERNAME: "ha", CONF_PASSWORD: "new"}
    )
    assert result["reason"] == "reauth_successful"
    assert CONF_PASSPORT not in entry.data


async def test_reauth_wrong_device(hass: HomeAssistant, client: MagicMock) -> None:
    client.async_identify.return_value = SystemInfo(serial="OTHER")
    entry = MockConfigEntry(domain=DOMAIN, unique_id=SERIAL, data=dict(ENTRY_DATA))
    entry.add_to_hass(hass)
    result = await entry.start_reauth_flow(hass)
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {CONF_USERNAME: "ha", CONF_PASSWORD: "secret"}
    )
    assert result["type"] is FlowResultType.ABORT
    assert result["reason"] == "wrong_device"


async def test_reconfigure(hass: HomeAssistant, client: MagicMock) -> None:
    entry = MockConfigEntry(
        domain=DOMAIN,
        unique_id=SERIAL,
        data={**ENTRY_DATA, CONF_PASSPORT: PASSPORT},
    )
    entry.add_to_hass(hass)
    result = await entry.start_reconfigure_flow(hass)
    assert result["step_id"] == "reconfigure"

    client.async_login.side_effect = [AsustorConnectionError("no"), None]
    new = {
        CONF_HOST: "192.0.2.21",
        CONF_PORT: 443,
        CONF_SSL: True,
        CONF_VERIFY_SSL: True,
    }
    result = await hass.config_entries.flow.async_configure(result["flow_id"], new)
    assert result["errors"] == {"base": "cannot_connect"}
    result = await hass.config_entries.flow.async_configure(result["flow_id"], new)
    assert result["type"] is FlowResultType.ABORT
    assert result["reason"] == "reconfigure_successful"
    assert entry.data[CONF_HOST] == "192.0.2.21"
    assert entry.data[CONF_PORT] == 443
    assert entry.data[CONF_VERIFY_SSL] is True
    assert entry.data[CONF_PASSWORD] == "secret"


async def test_reconfigure_wrong_device(hass: HomeAssistant, client: MagicMock) -> None:
    client.async_identify.return_value = SystemInfo(serial="OTHER")
    entry = MockConfigEntry(domain=DOMAIN, unique_id=SERIAL, data=dict(ENTRY_DATA))
    entry.add_to_hass(hass)
    result = await entry.start_reconfigure_flow(hass)
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"],
        {
            CONF_HOST: "192.0.2.21",
            CONF_PORT: 8001,
            CONF_SSL: True,
            CONF_VERIFY_SSL: False,
        },
    )
    assert result["type"] is FlowResultType.ABORT
    assert result["reason"] == "wrong_device"
    assert entry.data[CONF_HOST] == HOST


# ----------------------------------------------------------------- options


@pytest.fixture
def snmp() -> Iterator[MagicMock]:
    """The SNMP client the options flow tests with."""
    mock = MagicMock()
    mock.async_serial = AsyncMock(return_value=SERIAL)
    with (
        patch("custom_components.asustor.config_flow.create_snmp_engine"),
        patch(
            "custom_components.asustor.config_flow.AsustorSnmpClient",
            return_value=mock,
        ),
    ):
        yield mock


@pytest.fixture
def entry(hass: HomeAssistant) -> MockConfigEntry:
    entry = MockConfigEntry(domain=DOMAIN, unique_id=SERIAL, data=dict(ENTRY_DATA))
    entry.add_to_hass(hass)
    return entry


def _options(
    *, panel: bool = True, snmp: bool, version: str = "v2c", port: float = 161
) -> dict[str, Any]:
    """What the options' first step sends: the panel, and SNMP in its section."""
    return {
        CONF_SIDEBAR_PANEL: panel,
        SECTION_SNMP: {
            CONF_SNMP_ENABLED: snmp,
            CONF_SNMP_VERSION: version,
            CONF_SNMP_PORT: port,
        },
    }


async def test_options_turn_snmp_off(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    result = await hass.config_entries.options.async_init(entry.entry_id)
    assert result["step_id"] == "init"
    result = await hass.config_entries.options.async_configure(
        result["flow_id"], _options(snmp=False)
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert entry.options == {CONF_SIDEBAR_PANEL: True, CONF_SNMP_ENABLED: False}


async def test_options_show_in_the_panel_by_default(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    """A NAS shows in the panel until its options say otherwise."""
    result = await hass.config_entries.options.async_init(entry.entry_id)
    schema = result["data_schema"].schema
    [panel] = [key for key in schema if key == CONF_SIDEBAR_PANEL]
    assert panel.default() is True

    result = await hass.config_entries.options.async_configure(
        result["flow_id"], _options(panel=False, snmp=False)
    )
    assert entry.options == {CONF_SIDEBAR_PANEL: False, CONF_SNMP_ENABLED: False}


async def test_options_suggest_what_is_saved(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    """The form opens with the saved options, the SNMP ones in their section."""
    hass.config_entries.async_update_entry(
        entry,
        options={
            CONF_SIDEBAR_PANEL: False,
            CONF_SNMP_ENABLED: True,
            CONF_SNMP_VERSION: "v3",
            CONF_SNMP_PORT: 1161,
        },
    )
    result = await hass.config_entries.options.async_init(entry.entry_id)
    schema = result["data_schema"]
    assert get_schema_suggested_value(schema.schema, CONF_SIDEBAR_PANEL) is False
    [snmp] = [value for key, value in schema.schema.items() if key == SECTION_SNMP]
    assert get_schema_suggested_value(snmp.schema.schema, CONF_SNMP_VERSION) == "v3"
    assert get_schema_suggested_value(snmp.schema.schema, CONF_SNMP_PORT) == 1161


async def test_options_snmp_v2c(
    hass: HomeAssistant, entry: MockConfigEntry, snmp: MagicMock
) -> None:
    result = await hass.config_entries.options.async_init(entry.entry_id)
    result = await hass.config_entries.options.async_configure(
        result["flow_id"], _options(snmp=True, port=1161.0)
    )
    assert result["step_id"] == "snmp_community"

    snmp.async_serial.side_effect = [AsustorSnmpError("timeout"), None, "OTHER", SERIAL]
    for error in ("snmp_cannot_connect", "snmp_no_serial", "snmp_wrong_device"):
        result = await hass.config_entries.options.async_configure(
            result["flow_id"], {CONF_SNMP_COMMUNITY: "secret-community"}
        )
        assert result["errors"] == {"base": error}
    result = await hass.config_entries.options.async_configure(
        result["flow_id"], {CONF_SNMP_COMMUNITY: "secret-community"}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert entry.options == {
        CONF_SIDEBAR_PANEL: True,
        CONF_SNMP_ENABLED: True,
        CONF_SNMP_VERSION: "v2c",
        CONF_SNMP_PORT: 1161,
        CONF_SNMP_COMMUNITY: "secret-community",
    }
    assert snmp.close.call_count == 4


async def test_options_snmp_v3(
    hass: HomeAssistant, entry: MockConfigEntry, snmp: MagicMock
) -> None:
    result = await hass.config_entries.options.async_init(entry.entry_id)
    result = await hass.config_entries.options.async_configure(
        result["flow_id"], _options(panel=False, snmp=True, version="v3")
    )
    assert result["step_id"] == "snmp_v3"
    v3 = {
        CONF_SNMP_USERNAME: "monitor",
        CONF_SNMP_AUTH_PROTOCOL: "sha",
        CONF_SNMP_AUTH_KEY: "authpass",
        CONF_SNMP_PRIV_PROTOCOL: "aes",
    }
    result = await hass.config_entries.options.async_configure(result["flow_id"], v3)
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert entry.options[CONF_SNMP_USERNAME] == "monitor"
    assert entry.options[CONF_SNMP_PRIV_PROTOCOL] == "aes"
    # The panel choice carries through the SNMP steps.
    assert entry.options[CONF_SIDEBAR_PANEL] is False
