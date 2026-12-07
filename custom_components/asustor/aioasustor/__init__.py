"""Async client for ASUSTOR NAS devices (ADM web API and SNMP).

This package has no Home Assistant imports on purpose: it is meant to be
published on PyPI as its own library once the API is stable, which Home
Assistant core requires.
"""

from .discovery import SERVICE_TYPE, DiscoveryInfo, parse_txt_records
from .exceptions import (
    AsustorAuthenticationError,
    AsustorConnectionError,
    AsustorError,
    AsustorPermissionError,
    AsustorResponseError,
    AsustorSnmpError,
    AsustorTimeoutError,
    AsustorTwoFactorRequiredError,
)
from .models import (
    DataSource,
    Disk,
    NasData,
    NetworkInterface,
    Resources,
    SourceData,
    SystemInfo,
    Ups,
    Volume,
)
from .nas import AsustorNas
from .snmp import (
    AsustorSnmpClient,
    SnmpAuthProtocol,
    SnmpCredentials,
    SnmpPrivProtocol,
    SnmpVersion,
    create_snmp_engine,
)
from .wol import async_send_magic_packet

__all__ = [
    "SERVICE_TYPE",
    "AsustorAuthenticationError",
    "AsustorConnectionError",
    "AsustorError",
    "AsustorNas",
    "AsustorPermissionError",
    "AsustorResponseError",
    "AsustorSnmpClient",
    "AsustorSnmpError",
    "AsustorTimeoutError",
    "AsustorTwoFactorRequiredError",
    "DataSource",
    "DiscoveryInfo",
    "Disk",
    "NasData",
    "NetworkInterface",
    "Resources",
    "SnmpAuthProtocol",
    "SnmpCredentials",
    "SnmpPrivProtocol",
    "SnmpVersion",
    "SourceData",
    "SystemInfo",
    "Ups",
    "Volume",
    "async_send_magic_packet",
    "create_snmp_engine",
    "parse_txt_records",
]
