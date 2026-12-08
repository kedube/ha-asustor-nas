"""SNMP data source for an ASUSTOR NAS.

The OIDs come from ASUSTOR's MIB files (ASUSTOR-SYSTEM-MIB, ASUSTOR-DISK-MIB
and ASUSTOR-UPS-MIB, which ADM offers under Services > SNMP): the ASUSTOR
enterprise tree is ``1.3.6.1.4.1.44738`` with groups for system (.1),
hardware (.2), network (.3), disks (.4), volumes (.5) and UPS (.6). Network
throughput and uptime come from the standard IF-MIB and HOST-RESOURCES-MIB,
which ADM's net-snmp agent also serves.

The module is split in two: ``AsustorSnmpClient`` does the network I/O and
returns plain Python values, and ``parse_snapshot`` turns those values into
models. The parser has no SNMP dependency, so it can be tested with fixtures.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from enum import StrEnum
import ipaddress
import logging
import re
from time import monotonic
from typing import Any

from pyasn1.error import PyAsn1Error
from pyasn1.type import univ
from pysnmp.error import PySnmpError
from pysnmp.hlapi.v3arch import asyncio as hlapi
from pysnmp.proto import rfc1905

from .convert import as_int, as_known, as_str, disk_key, volume_key
from .exceptions import AsustorSnmpError
from .models import (
    Disk,
    NetworkInterface,
    Resources,
    SourceData,
    SystemInfo,
    Ups,
    Volume,
)

_LOGGER = logging.getLogger(__name__)

ASUSTOR = "1.3.6.1.4.1.44738"

# Scalars (instance .0 appended).
OID_SERIAL = f"{ASUSTOR}.1.1.0"
OID_ADM_VERSION = f"{ASUSTOR}.1.2.0"
OID_BIOS_VERSION = f"{ASUSTOR}.1.3.0"
OID_UPGRADE_AVAILABLE = f"{ASUSTOR}.1.7.0"
OID_MODEL = f"{ASUSTOR}.2.1.0"
OID_CPU_MODEL = f"{ASUSTOR}.2.2.0"
OID_SYS_NAME = "1.3.6.1.2.1.1.5.0"
OID_HR_UPTIME = "1.3.6.1.2.1.25.1.1.0"

SCALARS: tuple[str, ...] = (
    OID_SERIAL,
    OID_ADM_VERSION,
    OID_BIOS_VERSION,
    OID_UPGRADE_AVAILABLE,
    OID_MODEL,
    OID_CPU_MODEL,
    OID_SYS_NAME,
    OID_HR_UPTIME,
)

# Table entries: walking one gives suffixes of (column, index).
TABLE_CPU = f"{ASUSTOR}.2.3.1"
TABLE_FAN = f"{ASUSTOR}.2.4.1"
TABLE_TEMPERATURE = f"{ASUSTOR}.2.5.1"
TABLE_MEMORY = f"{ASUSTOR}.2.6.1"
TABLE_DISK = f"{ASUSTOR}.4.1.1"
TABLE_VOLUME = f"{ASUSTOR}.5.1.1"
TABLE_UPS = f"{ASUSTOR}.6.1.1"
TABLE_IF = "1.3.6.1.2.1.2.2.1"
TABLE_IFX = "1.3.6.1.2.1.31.1.1.1"


# IF-MIB / IF-MIB ifXTable columns.
IF_DESCR = 2
IF_TYPE = 3
IF_PHYS_ADDRESS = 6
IF_OPER_STATUS = 8
IFX_NAME = 1
IFX_HC_IN_OCTETS = 6
IFX_HC_OUT_OCTETS = 10
IFX_HIGH_SPEED = 15

# Errors pysnmp raises instead of returning (bad SNMPv3 settings, malformed
# packets, socket trouble). They all mean "this SNMP read failed".
_PYSNMP_ERRORS = (PySnmpError, PyAsn1Error, OSError, ValueError)

# SNMPv1 error-status for "an OID in this request does not exist".
_NO_SUCH_NAME = 2

# Tables to read, and which columns of each (None: the whole table). Only
# reading the IF-MIB columns we use avoids walking dozens of veth rows.
TABLES: dict[str, tuple[int, ...] | None] = {
    TABLE_CPU: None,
    TABLE_FAN: None,
    TABLE_TEMPERATURE: None,
    TABLE_MEMORY: None,
    TABLE_DISK: None,
    TABLE_VOLUME: None,
    TABLE_UPS: None,
    TABLE_IF: (IF_DESCR, IF_TYPE, IF_PHYS_ADDRESS, IF_OPER_STATUS),
    TABLE_IFX: (IFX_NAME, IFX_HC_IN_OCTETS, IFX_HC_OUT_OCTETS, IFX_HIGH_SPEED),
}

# Columns of the temperature and memory tables (one row each).
TEMPERATURE_CPU = 2  # degrees Celsius
TEMPERATURE_SYSTEM = 3
MEMORY_TOTAL = 2  # MB
MEMORY_FREE = 3

# Columns of the UPS table.
UPS_MANUFACTURER = 2
UPS_MODEL = 3
UPS_STATUS = 7  # NUT words: OL on line power, OB on battery
UPS_RUNTIME = 8  # seconds
UPS_CHARGE = 9  # percent

# The MIB says disk and volume sizes are in gigabytes, but they are binary
# gigabytes (GiB): a 4 TB drive reports 3726.
GIB = 2**30

# Current ADM calls each drive "Disk<number>", with ADM's own drive number.
DRIVE_NUMBER = re.compile(r"disk\s*(\d+)", re.IGNORECASE)

ETHERNET_IF_TYPES = {6, 161}  # ethernetCsmacd, ieee8023adLag (bonds)
VIRTUAL_IF_PREFIXES = (
    "lo",
    "veth",
    "docker",
    "br-",
    "virbr",
    "lxc",
    "tap",
    "tun",
    "vnet",
    "dummy",
    "sit",
)


class SnmpVersion(StrEnum):
    """SNMP protocol versions ADM supports."""

    V1 = "v1"
    V2C = "v2c"
    V3 = "v3"


class SnmpAuthProtocol(StrEnum):
    """SNMPv3 authentication protocols."""

    NONE = "none"
    MD5 = "md5"
    SHA = "sha"
    SHA256 = "sha256"


class SnmpPrivProtocol(StrEnum):
    """SNMPv3 privacy (encryption) protocols."""

    NONE = "none"
    DES = "des"
    AES = "aes"


@dataclass(slots=True, frozen=True)
class SnmpCredentials:
    """How to talk SNMP to the NAS."""

    version: SnmpVersion = SnmpVersion.V2C
    community: str = "public"
    username: str = ""
    auth_protocol: SnmpAuthProtocol = SnmpAuthProtocol.NONE
    auth_key: str = ""
    priv_protocol: SnmpPrivProtocol = SnmpPrivProtocol.NONE
    priv_key: str = ""
    port: int = 161


@dataclass(slots=True)
class SnmpSnapshot:
    """Raw values from one SNMP poll: scalars by OID, tables by base OID."""

    scalars: dict[str, Any] = field(default_factory=dict)
    tables: dict[str, dict[tuple[int, ...], Any]] = field(default_factory=dict)
    # time.monotonic() right after the interface counters were read.
    sampled_at: float | None = None


def create_snmp_engine() -> hlapi.SnmpEngine:
    """Create an SNMP engine.

    This reads MIB modules from disk, so callers inside an event loop should
    run it in an executor. It loads them all now: the first request would
    otherwise load more of them (transport, USM) inside the event loop.
    """
    engine = hlapi.SnmpEngine()
    engine.get_mib_builder().load_modules()
    return engine


class AsustorSnmpClient:
    """Reads the ASUSTOR MIB and the standard MIBs over SNMP."""

    def __init__(
        self,
        host: str,
        credentials: SnmpCredentials,
        engine: hlapi.SnmpEngine,
        *,
        timeout: float = 3,
        retries: int = 2,
    ) -> None:
        """Set up the client; no traffic is sent until a fetch."""
        self._host = host
        self._credentials = credentials
        self._engine = engine
        self._timeout = timeout
        self._retries = retries
        self._target: Any = None

    def _auth_data(self) -> Any:
        creds = self._credentials
        if creds.version is SnmpVersion.V3:
            auth = {
                SnmpAuthProtocol.NONE: hlapi.USM_AUTH_NONE,
                SnmpAuthProtocol.MD5: hlapi.USM_AUTH_HMAC96_MD5,
                SnmpAuthProtocol.SHA: hlapi.USM_AUTH_HMAC96_SHA,
                SnmpAuthProtocol.SHA256: hlapi.USM_AUTH_HMAC192_SHA256,
            }[creds.auth_protocol]
            priv = {
                SnmpPrivProtocol.NONE: hlapi.USM_PRIV_NONE,
                SnmpPrivProtocol.DES: hlapi.USM_PRIV_CBC56_DES,
                SnmpPrivProtocol.AES: hlapi.USM_PRIV_CFB128_AES,
            }[creds.priv_protocol]
            return hlapi.UsmUserData(
                creds.username,
                authKey=creds.auth_key or None,
                privKey=creds.priv_key or None,
                authProtocol=auth,
                privProtocol=priv,
            )
        mp_model = 0 if creds.version is SnmpVersion.V1 else 1
        return hlapi.CommunityData(creds.community, mpModel=mp_model)

    async def _get_target(self) -> Any:
        if self._target is None:
            transport: Any = hlapi.UdpTransportTarget  # IPv4 only
            if _is_ipv6(self._host):
                transport = hlapi.Udp6TransportTarget
            try:
                self._target = await transport.create(
                    (self._host, self._credentials.port),
                    timeout=self._timeout,
                    retries=self._retries,
                )
            except _PYSNMP_ERRORS as err:
                raise AsustorSnmpError(f"Cannot resolve {self._host}: {err}") from err
        return self._target

    async def async_get(self, oids: Sequence[str]) -> dict[str, Any]:
        """Read scalar OIDs. Missing objects come back as None."""
        target = await self._get_target()
        result: dict[str, Any] = {}
        # Small batches keep responses well under the UDP size limit.
        for start in range(0, len(oids), 10):
            pending = list(oids[start : start + 10])
            while pending:
                try:
                    (
                        error_indication,
                        error_status,
                        error_index,
                        var_binds,
                    ) = await hlapi.get_cmd(
                        self._engine,
                        self._auth_data(),
                        target,
                        hlapi.ContextData(),
                        *(
                            hlapi.ObjectType(hlapi.ObjectIdentity(oid))
                            for oid in pending
                        ),
                        lookupMib=False,
                    )
                except _PYSNMP_ERRORS as err:
                    raise AsustorSnmpError(f"SNMP request failed: {err}") from err
                if error_indication:
                    raise AsustorSnmpError(str(error_indication))
                if error_status:
                    # SNMPv1 rejects the whole request when one OID does not
                    # exist and says which one; drop it and ask again.
                    status, index = _code(error_status), _code(error_index)
                    if status == _NO_SUCH_NAME and 0 < index <= len(pending):
                        result[pending.pop(index - 1)] = None
                        continue
                    raise AsustorSnmpError(str(error_status))
                for name, value in var_binds:
                    result[str(name)] = _to_python(value)
                break
        return result

    async def async_walk(self, base: str) -> dict[tuple[int, ...], Any]:
        """Walk a subtree. Keys are the OID suffix below ``base``."""
        target = await self._get_target()
        prefix = tuple(int(part) for part in base.split("."))
        rows: dict[tuple[int, ...], Any] = {}
        try:
            async for (
                error_indication,
                error_status,
                _,
                var_binds,
            ) in hlapi.bulk_walk_cmd(
                self._engine,
                self._auth_data(),
                target,
                hlapi.ContextData(),
                0,
                25,
                hlapi.ObjectType(hlapi.ObjectIdentity(base)),
                lexicographicMode=False,
                lookupMib=False,
            ):
                if error_indication:
                    raise AsustorSnmpError(str(error_indication))
                if error_status:
                    raise AsustorSnmpError(str(error_status))
                for name, value in var_binds:
                    oid = tuple(name)
                    if oid[: len(prefix)] != prefix:
                        continue
                    rows[oid[len(prefix) :]] = _to_python(value)
        except _PYSNMP_ERRORS as err:
            raise AsustorSnmpError(f"SNMP walk failed: {err}") from err
        return rows

    async def async_snapshot(self) -> SnmpSnapshot:
        """Read every scalar and table the integration uses."""
        snapshot = SnmpSnapshot(scalars=await self.async_get(SCALARS))
        for table, columns in TABLES.items():
            if columns is None:
                snapshot.tables[table] = await self.async_walk(table)
                continue
            merged: dict[tuple[int, ...], Any] = {}
            for column in columns:
                for suffix, value in (
                    await self.async_walk(f"{table}.{column}")
                ).items():
                    merged[(column, *suffix)] = value
            snapshot.tables[table] = merged
        # The interface counters were read last; rates are measured from here.
        snapshot.sampled_at = monotonic()
        return snapshot

    async def async_fetch(self, now: datetime | None = None) -> SourceData:
        """Poll the NAS and return parsed models."""
        return parse_snapshot(await self.async_snapshot(), now=now)

    async def async_serial(self) -> str | None:
        """Only the serial number: a quick check that SNMP works."""
        return _str((await self.async_get([OID_SERIAL])).get(OID_SERIAL))

    def close(self) -> None:
        """Release the engine's socket."""
        try:
            self._engine.close_dispatcher()
        except _PYSNMP_ERRORS as err:
            _LOGGER.debug("Closing the SNMP engine failed: %s", err)


def _to_python(value: Any) -> Any:
    """Turn a pysnmp value into bytes, int or None."""
    if isinstance(
        value, (rfc1905.NoSuchObject, rfc1905.NoSuchInstance, rfc1905.EndOfMibView)
    ):
        return None
    if isinstance(value, univ.OctetString):
        return value.asOctets()
    if isinstance(value, univ.Integer):
        return int(value)
    if isinstance(value, univ.ObjectIdentifier):
        return str(value)
    return value


def _code(value: Any) -> int:
    """An SNMP error status or index as a number.

    pysnmp gives pyasn1 Integers, whose text is a name ("noSuchName"), so
    they are read with int() rather than as text.
    """
    try:
        return int(value)
    except TypeError, ValueError, PyAsn1Error:  # PyAsn1Error: no value
        return 0


def _is_ipv6(host: str) -> bool:
    """Whether the host is an IPv6 address, which needs the IPv6 transport."""
    try:
        return ipaddress.ip_address(host).version == 6
    except ValueError:
        return False  # an IPv4 address or a host name


# ----------------------------------------------------------------- parsing


_str = as_str
_int = as_int


def _mac(value: Any) -> str | None:
    if isinstance(value, bytes) and len(value) == 6:
        return ":".join(f"{byte:02x}" for byte in value)
    text = _str(value)
    if text is None:
        return None
    digits = "".join(ch for ch in text.lower() if ch in "0123456789abcdef")
    if len(digits) != 12:
        return None
    return ":".join(digits[i : i + 2] for i in range(0, 12, 2))


def _lower(value: Any) -> str | None:
    text = _str(value)
    return text.lower() if text else None


def _update_available(value: Any) -> bool | None:
    """Read sysUpgradeAvailable; None when the text is not clear.

    The MIB says Available or Unavailable, but ADM 5.1 answers with a
    sentence instead, such as "The ADM is latest version".
    """
    text = (_str(value) or "").lower()
    if "unavailable" in text or "latest" in text:
        return False
    if "available" in text or "new" in text:
        return True
    return None


def _gigabytes(value: Any) -> float | None:
    """Turn the MIB's binary gigabytes (GiB) into GB (10^9 bytes)."""
    gib = _int(value)
    return None if gib is None else round(gib * GIB / 1e9, 2)


def _rows(table: Mapping[tuple[int, ...], Any]) -> dict[int, dict[int, Any]]:
    """Group (column, index) suffixes into {index: {column: value}}."""
    rows: dict[int, dict[int, Any]] = defaultdict(dict)
    for suffix, value in table.items():
        if len(suffix) < 2:
            continue
        column, index = suffix[0], suffix[1]
        rows[index][column] = value
    return dict(sorted(rows.items()))


def parse_disks(table: Mapping[tuple[int, ...], Any]) -> dict[str, Disk]:
    """Parse the ASUSTOR disk table.

    ADM 5.1 added a S.M.A.R.T. status column at position 6, which pushes
    temperature and size one column to the right. A row with a column 8, or
    a text value in column 6, means the newer layout. The drive's name is
    "Disk<number>" with ADM's own drive number, which lets ``AsustorNas``
    match it to ADM's name for the drive.
    """
    disks: dict[str, Disk] = {}
    for index, row in _rows(table).items():
        new_layout = 8 in row or isinstance(row.get(6), bytes | str)
        bay = _str(row.get(2)) or str(index)
        number = DRIVE_NUMBER.fullmatch(bay)
        disk = Disk(
            key=disk_key(bay) or str(index),
            bay=bay,
            model=_str(row.get(3)),
            kind=_str(row.get(4)),
            status=_str(row.get(5)),
            smart_status=as_known(row.get(6)) if new_layout else None,
            temperature=_int(row.get(7 if new_layout else 6)),
            size_gb=_gigabytes(row.get(8 if new_layout else 7)),
            number=int(number.group(1)) if number else None,
        )
        disks[disk.key] = disk
    return disks


def parse_volumes(table: Mapping[tuple[int, ...], Any]) -> dict[str, Volume]:
    """Parse the ASUSTOR volume table."""
    volumes: dict[str, Volume] = {}
    for index, row in _rows(table).items():
        name = _str(row.get(2)) or f"Volume {index}"
        volume = Volume(
            key=volume_key(name) or str(index),
            name=name,
            # Lower case, as ADM writes them: "raid6", "ext4" (SNMP: "EXT4").
            raid_level=_lower(row.get(3)),
            status=_str(row.get(4)),
            file_system=_lower(row.get(5)),
            total_gb=_gigabytes(row.get(6)),
            free_gb=_gigabytes(row.get(7)),
        )
        volumes[volume.key] = volume
    return volumes


def parse_ups(table: Mapping[tuple[int, ...], Any]) -> Ups | None:
    """Parse the ASUSTOR UPS table; None when no UPS is connected.

    With no UPS, ADM 5.1 still answers one row: the NAS's own USB hub, with
    no manufacturer or model, zeros, and the status "OB" (on battery). So a
    row only counts when it names a UPS and has an OL or OB status.
    """
    for row in _rows(table).values():
        manufacturer = _str(row.get(UPS_MANUFACTURER))
        model = _str(row.get(UPS_MODEL))
        words = (_str(row.get(UPS_STATUS)) or "").upper().split()
        if not (manufacturer or model) or not {"OB", "OL"} & set(words):
            continue
        on_battery = "OB" in words
        return Ups(
            manufacturer=manufacturer,
            model=model,
            battery_charge=_int(row.get(UPS_CHARGE)),
            runtime_seconds=_int(row.get(UPS_RUNTIME)),
            status="on_battery" if on_battery else "online",
            on_battery=on_battery,
        )
    return None


def parse_interfaces(
    if_table: Mapping[tuple[int, ...], Any],
    ifx_table: Mapping[tuple[int, ...], Any],
    sampled_at: float | None = None,
) -> dict[str, NetworkInterface]:
    """Parse physical Ethernet ports from IF-MIB, keyed by MAC address."""
    base = _rows(if_table)
    ext = _rows(ifx_table)
    interfaces: dict[str, NetworkInterface] = {}
    for index, row in base.items():
        xrow = ext.get(index, {})
        name = _str(xrow.get(IFX_NAME)) or _str(row.get(IF_DESCR)) or str(index)
        if _int(row.get(IF_TYPE)) not in ETHERNET_IF_TYPES:
            continue
        if name.lower().startswith(VIRTUAL_IF_PREFIXES):
            continue
        mac = _mac(row.get(IF_PHYS_ADDRESS))
        if not mac or mac == "00:00:00:00:00:00":
            continue
        oper_status = _int(row.get(IF_OPER_STATUS))
        interfaces[mac.replace(":", "")] = NetworkInterface(
            key=mac.replace(":", ""),
            name=name,
            mac=mac,
            link_up=None if oper_status is None else oper_status == 1,
            speed_mbps=_int(xrow.get(IFX_HIGH_SPEED)),
            rx_bytes=_int(xrow.get(IFX_HC_IN_OCTETS)),
            tx_bytes=_int(xrow.get(IFX_HC_OUT_OCTETS)),
            sampled_at=sampled_at,
        )
    return interfaces


def parse_snapshot(snapshot: SnmpSnapshot, now: datetime | None = None) -> SourceData:
    """Turn a raw SNMP snapshot into models."""
    now = now or datetime.now(UTC)
    scalars = snapshot.scalars
    tables = snapshot.tables

    serial = _str(scalars.get(OID_SERIAL))
    if not serial:
        raise AsustorSnmpError(
            "The NAS did not return a serial number over SNMP; "
            "is this an ASUSTOR NAS with ADM 3.5 or later?"
        )

    boot_time = None
    if (ticks := _int(scalars.get(OID_HR_UPTIME))) is not None:
        boot_time = now - timedelta(seconds=ticks / 100)

    # One-row tables; an empty dict when the NAS does not have them.
    temperatures = next(iter(_rows(tables.get(TABLE_TEMPERATURE, {})).values()), {})
    memory = next(iter(_rows(tables.get(TABLE_MEMORY, {})).values()), {})
    memory_total = _int(memory.get(MEMORY_TOTAL))

    system = SystemInfo(
        serial=serial,
        model=_str(scalars.get(OID_MODEL)),
        hostname=_str(scalars.get(OID_SYS_NAME)),
        adm_version=_str(scalars.get(OID_ADM_VERSION)),
        bios_version=_str(scalars.get(OID_BIOS_VERSION)),
        cpu_model=_str(scalars.get(OID_CPU_MODEL)),
        memory_total_mb=memory_total,
        boot_time=boot_time,
        update_available=_update_available(scalars.get(OID_UPGRADE_AVAILABLE)),
    )

    cores = [
        float(value)
        for row in _rows(tables.get(TABLE_CPU, {})).values()
        if (value := _int(row.get(2))) is not None
    ]
    fans = {
        str(index): rpm
        for index, row in _rows(tables.get(TABLE_FAN, {})).items()
        if (rpm := _int(row.get(2))) is not None
    }
    resources = Resources(
        cpu_usage=round(sum(cores) / len(cores), 1) if cores else None,
        cpu_core_usage=cores,
        cpu_temperature=_int(temperatures.get(TEMPERATURE_CPU)),
        system_temperature=_int(temperatures.get(TEMPERATURE_SYSTEM)),
        memory_total_mb=memory_total,
        memory_free_mb=_int(memory.get(MEMORY_FREE)),
        fans=fans,
    )

    return SourceData(
        system=system,
        resources=resources,
        disks=parse_disks(tables.get(TABLE_DISK, {})),
        volumes=parse_volumes(tables.get(TABLE_VOLUME, {})),
        interfaces=parse_interfaces(
            tables.get(TABLE_IF, {}),
            tables.get(TABLE_IFX, {}),
            snapshot.sampled_at,
        ),
        ups=parse_ups(tables.get(TABLE_UPS, {})),
        ups_supported=True,
    )
