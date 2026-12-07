"""Diagnostics for the ASUSTOR integration."""

from __future__ import annotations

from dataclasses import asdict
from typing import Any

from homeassistant.components.diagnostics import REDACTED, async_redact_data
from homeassistant.const import CONF_HOST, CONF_PASSWORD, CONF_USERNAME
from homeassistant.core import HomeAssistant

from .const import (
    CONF_PASSPORT,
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
    CONF_PASSPORT,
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
    host = str(entry.data.get(CONF_HOST, ""))

    readings = _plain(asdict(data))
    # Network ports are keyed by MAC address; replace the keys and the "key"
    # field, which redaction by field name cannot reach.
    readings["interfaces"] = {
        f"port_{number}": {**port, "key": REDACTED}
        for number, port in enumerate(readings["interfaces"].values(), start=1)
    }

    return {
        "entry": async_redact_data(
            {"data": dict(entry.data), "options": dict(entry.options)}, TO_REDACT
        ),
        "sources": {
            "adm_configured": nas.adm is not None,
            "snmp_configured": nas.snmp is not None,
            "last_errors": {
                str(source): _scrub(repr(error), host)
                for source, error in nas.last_errors.items()
            },
            "used_for": {key: str(value) for key, value in data.sources.items()},
        },
        "data": async_redact_data(readings, TO_REDACT),
    }


def _scrub(text: str, host: str) -> str:
    """Remove the NAS address from free text such as error messages."""
    return text.replace(host, REDACTED) if host else text


def _plain(value: Any) -> Any:
    """Make dataclass output JSON friendly (datetimes, enums, nested dicts)."""
    if isinstance(value, dict):
        return {str(key): _plain(item) for key, item in value.items()}
    if isinstance(value, list | tuple):
        return [_plain(item) for item in value]
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return value
