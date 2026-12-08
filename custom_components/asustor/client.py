"""Build library clients from a config entry's data and options."""

from __future__ import annotations

from collections.abc import Mapping
import ipaddress
from typing import Any

from homeassistant.const import (
    CONF_HOST,
    CONF_PASSWORD,
    CONF_PORT,
    CONF_SSL,
    CONF_USERNAME,
    CONF_VERIFY_SSL,
)
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .aioasustor import (
    AsustorAdmClient,
    SnmpAuthProtocol,
    SnmpCredentials,
    SnmpPrivProtocol,
    SnmpVersion,
)
from .const import (
    CONF_PASSPORT,
    CONF_SNMP_AUTH_KEY,
    CONF_SNMP_AUTH_PROTOCOL,
    CONF_SNMP_COMMUNITY,
    CONF_SNMP_PORT,
    CONF_SNMP_PRIV_KEY,
    CONF_SNMP_PRIV_PROTOCOL,
    CONF_SNMP_USERNAME,
    CONF_SNMP_VERSION,
    DEFAULT_HTTPS_PORT,
    DEFAULT_SNMP_COMMUNITY,
    DEFAULT_SNMP_PORT,
)


def create_adm_client(hass: HomeAssistant, data: Mapping[str, Any]) -> AsustorAdmClient:
    """An ADM client for the NAS described by config entry data."""
    # ADM ships with a self-signed certificate, so checking it is opt-in.
    session = async_get_clientsession(hass, verify_ssl=data.get(CONF_VERIFY_SSL, False))
    return AsustorAdmClient(
        session,
        data[CONF_HOST],
        username=data[CONF_USERNAME],
        password=data.get(CONF_PASSWORD),
        passport=data.get(CONF_PASSPORT),
        port=int(data.get(CONF_PORT, DEFAULT_HTTPS_PORT)),
        use_ssl=data.get(CONF_SSL, True),
    )


def snmp_credentials(options: Mapping[str, Any]) -> SnmpCredentials:
    """SNMP settings from config entry options."""
    return SnmpCredentials(
        version=SnmpVersion(options.get(CONF_SNMP_VERSION, SnmpVersion.V2C)),
        community=options.get(CONF_SNMP_COMMUNITY, DEFAULT_SNMP_COMMUNITY),
        username=options.get(CONF_SNMP_USERNAME, ""),
        auth_protocol=SnmpAuthProtocol(
            options.get(CONF_SNMP_AUTH_PROTOCOL, SnmpAuthProtocol.NONE)
        ),
        auth_key=options.get(CONF_SNMP_AUTH_KEY, ""),
        priv_protocol=SnmpPrivProtocol(
            options.get(CONF_SNMP_PRIV_PROTOCOL, SnmpPrivProtocol.NONE)
        ),
        priv_key=options.get(CONF_SNMP_PRIV_KEY, ""),
        port=int(options.get(CONF_SNMP_PORT, DEFAULT_SNMP_PORT)),
    )


def is_ip_address(value: Any) -> bool:
    """Whether a configured host is an IP address rather than a name."""
    try:
        ipaddress.ip_address(str(value))
    except ValueError:
        return False
    return True
