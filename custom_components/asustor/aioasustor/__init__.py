"""Async client for ASUSTOR NAS devices (ADM web API and SNMP).

This package has no Home Assistant imports on purpose: it is meant to be
published on PyPI as its own library once the API is stable, which Home
Assistant core requires.
"""

from .adm import AsustorAdmClient, LoginInfo
from .discovery import SERVICE_TYPE, DiscoveryInfo, normalize_mac, parse_txt_records
from .exceptions import (
    AsustorAuthenticationError,
    AsustorBusyError,
    AsustorConnectionError,
    AsustorError,
    AsustorPermissionError,
    AsustorResponseError,
    AsustorSnmpError,
    AsustorTimeoutError,
    AsustorTwoFactorInvalidError,
    AsustorTwoFactorRequiredError,
)
from .models import (
    App,
    BackupJob,
    DataSource,
    Disk,
    Firmware,
    NasData,
    NetworkInterface,
    Resources,
    SourceData,
    SyncConnection,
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
    "App",
    "AsustorAdmClient",
    "AsustorAuthenticationError",
    "AsustorBusyError",
    "AsustorConnectionError",
    "AsustorError",
    "AsustorNas",
    "AsustorPermissionError",
    "AsustorResponseError",
    "AsustorSnmpClient",
    "AsustorSnmpError",
    "AsustorTimeoutError",
    "AsustorTwoFactorInvalidError",
    "AsustorTwoFactorRequiredError",
    "BackupJob",
    "DataSource",
    "DiscoveryInfo",
    "Disk",
    "Firmware",
    "LoginInfo",
    "NasData",
    "NetworkInterface",
    "Resources",
    "SnmpAuthProtocol",
    "SnmpCredentials",
    "SnmpPrivProtocol",
    "SnmpVersion",
    "SourceData",
    "SyncConnection",
    "SystemInfo",
    "Ups",
    "Volume",
    "async_send_magic_packet",
    "create_snmp_engine",
    "normalize_mac",
    "parse_txt_records",
]
