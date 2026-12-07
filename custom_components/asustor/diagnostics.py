"""Diagnostics for the ASUSTOR integration."""

from __future__ import annotations

from dataclasses import asdict
from typing import Any

from homeassistant.components.diagnostics import async_redact_data
from homeassistant.const import CONF_HOST, CONF_PASSWORD, CONF_USERNAME
from homeassistant.core import HomeAssistant

from .const import (
    CONF_SERIAL,
    CONF_SNMP_AUTH_KEY,
    CONF_SNMP_COMMUNITY,
    CONF_SNMP_PRIV_KEY,
    CONF_SNMP_USERNAME,
)
from .coordinator import AsustorConfigEntry

TO_REDACT = {
    CONF_HOST,
    CONF_PASSWORD,
    CONF_USERNAME,
    CONF_SERIAL,
    CONF_SNMP_AUTH_KEY,
    CONF_SNMP_COMMUNITY,
    CONF_SNMP_PRIV_KEY,
    CONF_SNMP_USERNAME,
    "serial",
    "mac",
    "ipv4",
    "ipv6",
    "hostname",
    "unique_id",
}


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant, entry: AsustorConfigEntry
) -> dict[str, Any]:
    """Return what is useful for a bug report, minus anything identifying."""
    coordinator = entry.runtime_data
    data = coordinator.data
    nas = coordinator.nas
    return {
        "entry": async_redact_data(
            {"data": dict(entry.data), "options": dict(entry.options)}, TO_REDACT
        ),
        "sources": {
            "adm_configured": nas.adm is not None,
            "snmp_configured": nas.snmp is not None,
            "last_errors": {
                str(source): repr(error) for source, error in nas.last_errors.items()
            },
            "used_for": {key: str(value) for key, value in data.sources.items()},
        },
        "data": async_redact_data(_plain(asdict(data)), TO_REDACT),
    }


def _plain(value: Any) -> Any:
    """Make dataclass output JSON friendly (datetimes, enums, nested dicts)."""
    if isinstance(value, dict):
        return {str(key): _plain(item) for key, item in value.items()}
    if isinstance(value, list | tuple):
        return [_plain(item) for item in value]
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return value
