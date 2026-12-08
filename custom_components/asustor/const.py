"""Constants for the ASUSTOR integration."""

from __future__ import annotations

from datetime import timedelta
from typing import Final

DOMAIN: Final = "asustor"
MANUFACTURER: Final = "ASUSTOR"

DEFAULT_HTTPS_PORT: Final = 8001
DEFAULT_HTTP_PORT: Final = 8000
DEFAULT_SNMP_PORT: Final = 161

# One poll covers system, storage and network. ADM's own dashboard refreshes
# every few seconds; 30 s keeps the NAS idle while still catching changes.
UPDATE_INTERVAL: Final = timedelta(seconds=30)

CONF_SNMP_ENABLED: Final = "snmp_enabled"
CONF_SNMP_VERSION: Final = "snmp_version"
CONF_SNMP_COMMUNITY: Final = "snmp_community"
CONF_SNMP_USERNAME: Final = "snmp_username"
CONF_SNMP_AUTH_PROTOCOL: Final = "snmp_auth_protocol"
CONF_SNMP_AUTH_KEY: Final = "snmp_auth_key"
CONF_SNMP_PRIV_PROTOCOL: Final = "snmp_priv_protocol"
CONF_SNMP_PRIV_KEY: Final = "snmp_priv_key"
CONF_SNMP_PORT: Final = "snmp_port"
CONF_SERIAL: Final = "serial"
# ADM's "stay signed in" token: logs in again without a 2-step code.
CONF_PASSPORT: Final = "passport"
CONF_OTP: Final = "otp"
# Whether the NAS shows in the sidebar panel.
CONF_SIDEBAR_PANEL: Final = "sidebar_panel"

DEFAULT_SNMP_COMMUNITY: Final = "public"
DEFAULT_SIDEBAR_PANEL: Final = True

# Keep a reported boot time unless it moves more than this, so the uptime
# sensor does not change on every poll because of rounding in the NAS.
BOOT_TIME_TOLERANCE: Final = timedelta(seconds=60)

# How long SNMP must stand in for ADM before a repair issue says so, so a
# brief outage (ADM restarting, one slow answer) raises none.
SNMP_FALLBACK_GRACE: Final = timedelta(minutes=5)

# Sent after every poll, so the panel and card hear about new readings.
SIGNAL_NAS_UPDATED: Final = f"{DOMAIN}_nas_updated"
