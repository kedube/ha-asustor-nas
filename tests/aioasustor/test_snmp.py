"""Tests for the SNMP source: parsing, and the transport with pysnmp mocked."""

import asyncio
import builtins
from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager
from dataclasses import replace
from datetime import UTC, datetime, timedelta
import os
import socket
import threading
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

from pyasn1.codec.ber import decoder, encoder
from pyasn1.type import univ
from pysnmp.proto import api, rfc1902, rfc1905
from pysnmp.proto.api import v2c
import pytest

from custom_components.asustor.aioasustor import snmp
from custom_components.asustor.aioasustor.convert import slugify_key
from custom_components.asustor.aioasustor.exceptions import AsustorSnmpError
from custom_components.asustor.aioasustor.snmp import (
    AsustorSnmpClient,
    SnmpAuthProtocol,
    SnmpCredentials,
    SnmpPrivProtocol,
    SnmpSnapshot,
    SnmpVersion,
    parse_disks,
    parse_snapshot,
    parse_ups,
)

NOW = datetime(2026, 12, 6, 12, 0, tzinfo=UTC)
MAC = bytes.fromhex("021132aabbcc")


def _snapshot(**overrides: Any) -> SnmpSnapshot:
    """A snapshot shaped like ADM 5.1.5's answers on an FS6806X."""
    scalars: dict[str, Any] = {
        snmp.OID_SERIAL: b"AS0000000000TEST",
        snmp.OID_ADM_VERSION: b"5.1.5.RNU1",
        snmp.OID_BIOS_VERSION: b"1.31",
        snmp.OID_UPGRADE_AVAILABLE: b"The ADM is latest version",
        snmp.OID_MODEL: b"AS6806F",
        snmp.OID_CPU_MODEL: b"AMD Ryzen Embedded V3C14",
        snmp.OID_SYS_NAME: b"nas",
        snmp.OID_HR_UPTIME: 360000,  # one hour in hundredths of a second
    }
    tables: dict[str, dict[tuple[int, ...], Any]] = {
        snmp.TABLE_CPU: {(2, 0): 10, (2, 1): 20, (2, 2): 30, (2, 3): 40},
        snmp.TABLE_FAN: {(2, 1): 1250},
        snmp.TABLE_TEMPERATURE: {(1, 1): 1, (2, 1): 48, (3, 1): 37},
        snmp.TABLE_MEMORY: {(1, 1): 1, (2, 1): 8000, (3, 1): 2000, (4, 1): 25},
        snmp.TABLE_DISK: {
            (1, 1): 1,
            (2, 1): b"Disk32",
            (3, 1): b"Samsung SSD 990 PRO 2TB",
            (4, 1): b"M.2",
            (5, 1): b"Good",
            (6, 1): b"",
            (7, 1): 41,
            (8, 1): 1863,  # GiB
            (1, 2): 2,
            (2, 2): b"Disk33",
            (3, 2): b"Samsung SSD 990 PRO 2TB",
            (4, 2): b"M.2",
            (5, 2): b"Good",
            (6, 2): b"Healthy",
            (7, 2): 40,
            (8, 2): 1863,
        },
        snmp.TABLE_VOLUME: {
            (1, 1): 1,
            (2, 1): b"Volume1",
            (3, 1): b"raid6",
            (4, 1): b"healthy",
            (5, 1): b"EXT4",
            (6, 1): 14768,  # GiB
            (7, 1): 10837,
        },
        # With no UPS connected, ADM still answers a row for the USB hub.
        snmp.TABLE_UPS: {
            (1, 1): 1,
            (2, 1): b"",
            (3, 1): b"",
            (4, 1): b"0x1d6b",
            (5, 1): b"0x0002",
            (6, 1): b"",
            (7, 1): b"OB",
            (8, 1): 0,
            (9, 1): 0,
            (10, 1): 0,
            (11, 1): 0,
        },
        snmp.TABLE_IF: {
            (2, 1): b"lo",
            (3, 1): 24,
            (2, 2): b"eth0",
            (3, 2): 6,
            (6, 2): MAC,
            (8, 2): 1,
            (2, 3): b"veth12ab",
            (3, 3): 6,
            (6, 3): bytes.fromhex("020000000099"),
            (8, 3): 1,
            (2, 4): b"eth1",
            (3, 4): 6,
            (6, 4): b"",
            (8, 4): 2,
        },
        snmp.TABLE_IFX: {
            (1, 2): b"eth0",
            (6, 2): 1_000_000,
            (10, 2): 2_000_000,
            (15, 2): 10000,
        },
    }
    scalars.update(overrides.pop("scalars", {}))
    tables.update(overrides.pop("tables", {}))
    return SnmpSnapshot(scalars=scalars, tables=tables)


def test_parse_full_snapshot() -> None:
    data = parse_snapshot(_snapshot(), now=NOW)

    assert data.system.serial == "AS0000000000TEST"
    assert data.system.model == "AS6806F"
    assert data.system.hostname == "nas"
    assert data.system.adm_version == "5.1.5.RNU1"
    assert data.system.update_available is False
    assert data.system.boot_time == NOW - timedelta(hours=1)

    assert data.resources.cpu_usage == 25.0
    assert data.resources.cpu_core_usage == [10.0, 20.0, 30.0, 40.0]
    assert data.resources.cpu_temperature == 48
    assert data.resources.system_temperature == 37
    assert data.resources.memory_total_mb == 8000
    assert data.resources.memory_used_percent == 75.0
    assert data.resources.fans == {"1": 1250}

    disk = data.disks["disk32"]
    assert disk.bay == "Disk32"
    assert disk.number == 32
    assert disk.smart_status is None  # empty for NVMe drives
    assert disk.temperature == 41
    assert disk.size_gb == 2000.38  # 1863 GiB
    assert data.disks["disk33"].smart_ok is True

    volume = data.volumes["volume_1"]
    assert volume.raid_level == "raid6"
    assert volume.file_system == "ext4"
    assert volume.total_gb == 15857.02  # 14768 GiB
    assert volume.free_gb == 11636.14
    assert volume.used_percent == pytest.approx(26.6)
    assert volume.degraded is False

    # The USB hub row is not a UPS.
    assert data.ups is None

    # Only the physical port with a MAC survives: lo, veth and eth1 drop out.
    assert list(data.interfaces) == ["021132aabbcc"]
    port = data.interfaces["021132aabbcc"]
    assert port.name == "eth0"
    assert port.mac == "02:11:32:aa:bb:cc"
    assert port.link_up is True
    assert port.speed_mbps == 10000
    assert port.rx_bytes == 1_000_000
    assert port.tx_bytes == 2_000_000


def test_old_disk_layout_without_smart_column() -> None:
    """ADM 4.0 - 5.0 had no S.M.A.R.T. column: temperature is column 6."""
    disks = parse_disks(
        {
            (2, 7): b"1",
            (3, 7): b"WD Red",
            (4, 7): b"SATA",
            (5, 7): b"Idle",
            (6, 7): 35,
            (7, 7): 3726,
        }
    )
    disk = disks["1"]
    assert disk.smart_status is None
    assert disk.smart_ok is None
    assert disk.temperature == 35
    assert disk.size_gb == 4000.76
    assert disk.number is None


@pytest.mark.parametrize(
    ("status", "on_battery"),
    [(b"OL", False), (b"OL CHRG", False), (b"OB DISCHRG", True), (b"OB LB", True)],
)
def test_ups(status: bytes, on_battery: bool) -> None:
    ups = parse_ups(
        {
            (1, 1): 1,
            (2, 1): b"APC",
            (3, 1): b"Back-UPS ES 700",
            (4, 1): b"0x051d",
            (5, 1): b"0x0002",
            (6, 1): b"medium",
            (7, 1): status,
            (8, 1): 1800,
            (9, 1): 97,
            (10, 1): 10,
            (11, 1): 120,
        }
    )
    assert ups is not None
    assert (ups.manufacturer, ups.model) == ("APC", "Back-UPS ES 700")
    assert ups.runtime_seconds == 1800
    assert ups.battery_charge == 97
    assert ups.on_battery is on_battery
    assert ups.status == ("on_battery" if on_battery else "online")


@pytest.mark.parametrize(
    "row",
    [
        {},
        # No manufacturer or model: the USB hub ADM lists without a UPS.
        {(2, 1): b"", (3, 1): b"", (7, 1): b"OB", (8, 1): 0, (9, 1): 0},
        # A UPS that reports no status it can be read by.
        {(2, 1): b"APC", (3, 1): b"Back-UPS", (7, 1): b""},
    ],
)
def test_no_ups(row: dict[tuple[int, ...], Any]) -> None:
    assert parse_ups(row) is None


@pytest.mark.parametrize(
    ("text", "available"),
    [
        (b"The ADM is latest version", False),
        (b"Unavailable", False),
        (b"Available", True),
        (b"There is a new version ready for download", True),
        (b"", None),
        (None, None),
    ],
)
def test_update_available(text: bytes | None, available: bool | None) -> None:
    data = parse_snapshot(
        _snapshot(scalars={snmp.OID_UPGRADE_AVAILABLE: text}), now=NOW
    )
    assert data.system.update_available is available


def test_missing_values_are_none() -> None:
    data = parse_snapshot(
        _snapshot(
            scalars={snmp.OID_HR_UPTIME: None},
            tables={
                snmp.TABLE_CPU: {},
                snmp.TABLE_FAN: {(2, 1): None},
                snmp.TABLE_TEMPERATURE: {},
                snmp.TABLE_MEMORY: {},
                snmp.TABLE_UPS: {},
            },
        )
    )
    assert data.system.boot_time is None
    assert data.resources.cpu_usage is None
    assert data.resources.cpu_temperature is None
    assert data.resources.memory_used_percent is None
    assert data.resources.fans == {}
    assert data.ups is None


def test_missing_serial_is_an_error() -> None:
    with pytest.raises(AsustorSnmpError, match="serial"):
        parse_snapshot(_snapshot(scalars={snmp.OID_SERIAL: None}))


def test_slugify_key() -> None:
    assert slugify_key("M.2 Slot 1") == "m_2_slot_1"
    assert slugify_key("  Volume 2 ") == "volume_2"


# ---------------------------------------------------------------- transport


def _bind(oid: str, value: Any) -> tuple[Any, Any]:
    return (rfc1902.ObjectName(oid), value)


def _error(status: int, index: int, oids: tuple[str, ...]) -> tuple[Any, Any]:
    """An error status and index as pysnmp hands them over: pyasn1 values."""
    pdu = v2c.GetResponsePDU()
    v2c.apiPDU.set_defaults(pdu)
    v2c.apiPDU.set_varbinds(pdu, [(oid, v2c.Null()) for oid in oids])
    v2c.apiPDU.set_error_status(pdu, status)
    v2c.apiPDU.set_error_index(pdu, index)
    return (
        v2c.apiPDU.get_error_status(pdu),
        v2c.apiPDU.get_error_index(pdu, muteErrors=True),
    )


class FakeAgent(asyncio.DatagramProtocol):
    """An SNMP agent on a local port that answers GET requests from ``values``.

    Like a real SNMPv1 agent, it refuses a v1 request that names an object it
    does not have, with noSuchName and that object's index.
    """

    def __init__(self, values: dict[str, bytes]) -> None:
        self.values = values
        self.requests: list[list[str]] = []
        self.transport: Any = None

    def connection_made(self, transport: Any) -> None:
        self.transport = transport

    def datagram_received(self, data: bytes, addr: Any) -> None:
        version = int(api.decodeMessageVersion(data))
        proto = api.PROTOCOL_MODULES[version]
        message, _ = decoder.decode(data, asn1Spec=proto.Message())
        binds = proto.apiPDU.get_varbinds(proto.apiMessage.get_pdu(message))
        response = proto.apiMessage.get_response(message)
        pdu = proto.apiMessage.get_pdu(response)
        oids = [str(oid) for oid, _ in binds]
        self.requests.append(oids)
        missing = [n for n, oid in enumerate(oids, 1) if oid not in self.values]
        if missing and version == api.SNMP_VERSION_1:
            proto.apiPDU.set_error_status(pdu, 2)  # noSuchName
            proto.apiPDU.set_error_index(pdu, missing[0])
            proto.apiPDU.set_varbinds(pdu, binds)
        else:
            proto.apiPDU.set_varbinds(
                pdu,
                [
                    (
                        oid,
                        proto.OctetString(self.values[str(oid)])
                        if str(oid) in self.values
                        else v2c.NoSuchObject(),
                    )
                    for oid, _ in binds
                ],
            )
        self.transport.sendto(encoder.encode(response), addr)


@asynccontextmanager
async def _listening(
    protocol: asyncio.DatagramProtocol, host: str
) -> AsyncIterator[int]:
    """Serve ``protocol`` on a free UDP port of ``host``; yields the port."""
    try:
        transport, _ = await asyncio.get_running_loop().create_datagram_endpoint(
            lambda: protocol, local_addr=(host, 0)
        )
    except OSError:
        pytest.skip(f"cannot listen on {host}")
    try:
        yield transport.get_extra_info("sockname")[1]
    finally:
        transport.close()


async def _real_client(host: str, credentials: SnmpCredentials) -> AsustorSnmpClient:
    """A client with a real engine, made in an executor as the integration does."""
    engine = await asyncio.get_running_loop().run_in_executor(
        None, snmp.create_snmp_engine
    )
    return AsustorSnmpClient(host, credentials, engine, timeout=1, retries=0)


async def test_get_converts_values() -> None:
    client = AsustorSnmpClient("192.0.2.1", SnmpCredentials(), MagicMock())
    get = AsyncMock(
        return_value=(
            None,
            0,
            0,
            [
                _bind(snmp.OID_SERIAL, rfc1902.OctetString(b"AS1")),
                _bind(snmp.OID_BIOS_VERSION, rfc1902.Integer32(50)),
                _bind(snmp.OID_HR_UPTIME, rfc1902.TimeTicks(100)),
                _bind(snmp.OID_MODEL, rfc1905.NoSuchObject()),
                _bind("1.3.6.1.2.1.1.2.0", univ.ObjectIdentifier("1.3.6.1.4.1")),
            ],
        )
    )
    with (
        patch("pysnmp.hlapi.v3arch.asyncio.UdpTransportTarget.create", AsyncMock()),
        patch("pysnmp.hlapi.v3arch.asyncio.get_cmd", get),
    ):
        result = await client.async_get((snmp.OID_SERIAL,))
    assert result == {
        snmp.OID_SERIAL: b"AS1",
        snmp.OID_BIOS_VERSION: 50,
        snmp.OID_HR_UPTIME: 100,
        snmp.OID_MODEL: None,
        "1.3.6.1.2.1.1.2.0": "1.3.6.1.4.1",
    }


@pytest.mark.parametrize(
    ("indication", "status"), [("requestTimedOut", 0), (None, "noSuchName")]
)
async def test_get_errors(indication: Any, status: Any) -> None:
    client = AsustorSnmpClient("192.0.2.1", SnmpCredentials(), MagicMock())
    with (
        patch("pysnmp.hlapi.v3arch.asyncio.UdpTransportTarget.create", AsyncMock()),
        patch(
            "pysnmp.hlapi.v3arch.asyncio.get_cmd",
            AsyncMock(return_value=(indication, status, 0, [])),
        ),
        pytest.raises(AsustorSnmpError),
    ):
        await client.async_get((snmp.OID_SERIAL,))


async def test_unresolvable_host() -> None:
    client = AsustorSnmpClient("nas.invalid", SnmpCredentials(), MagicMock())
    with (
        patch(
            "pysnmp.hlapi.v3arch.asyncio.UdpTransportTarget.create",
            AsyncMock(side_effect=OSError("no such host")),
        ),
        pytest.raises(AsustorSnmpError, match="resolve"),
    ):
        await client.async_get((snmp.OID_SERIAL,))


def _walker(responses: dict[str, list[tuple[Any, Any, Any, list[Any]]]]) -> Any:
    def walk(*args: Any, **kwargs: Any) -> Any:
        # ObjectType and ObjectIdentity are patched to pass the OID through.
        base = args[6]

        async def gen() -> Any:
            for item in responses.get(base, []):
                yield item

        return gen()

    return walk


async def test_walk_and_snapshot() -> None:
    client = AsustorSnmpClient("192.0.2.1", SnmpCredentials(), MagicMock())
    disk = snmp.TABLE_DISK
    responses = {
        disk: [
            (None, 0, 0, [_bind(f"{disk}.2.1", rfc1902.OctetString(b"1"))]),
            # Something outside the subtree is ignored.
            (None, 0, 0, [_bind("1.3.6.1.9.9", rfc1902.Integer32(1))]),
        ],
        f"{snmp.TABLE_IF}.6": [
            (None, 0, 0, [_bind(f"{snmp.TABLE_IF}.6.2", rfc1902.OctetString(MAC))])
        ],
    }
    with (
        patch("pysnmp.hlapi.v3arch.asyncio.UdpTransportTarget.create", AsyncMock()),
        patch("pysnmp.hlapi.v3arch.asyncio.bulk_walk_cmd", _walker(responses)),
        patch("pysnmp.hlapi.v3arch.asyncio.ObjectType", lambda oid: oid),
        patch("pysnmp.hlapi.v3arch.asyncio.ObjectIdentity", lambda oid: oid),
        patch.object(client, "async_get", AsyncMock(return_value={})),
    ):
        snapshot = await client.async_snapshot()
    assert snapshot.tables[disk] == {(2, 1): b"1"}
    assert snapshot.tables[snmp.TABLE_IF] == {(6, 2): MAC}
    assert snapshot.tables[snmp.TABLE_CPU] == {}


async def test_walk_error() -> None:
    client = AsustorSnmpClient("192.0.2.1", SnmpCredentials(), MagicMock())
    responses = {snmp.TABLE_CPU: [("requestTimedOut", 0, 0, [])]}
    with (
        patch("pysnmp.hlapi.v3arch.asyncio.UdpTransportTarget.create", AsyncMock()),
        patch("pysnmp.hlapi.v3arch.asyncio.bulk_walk_cmd", _walker(responses)),
        patch("pysnmp.hlapi.v3arch.asyncio.ObjectType", lambda oid: oid),
        patch("pysnmp.hlapi.v3arch.asyncio.ObjectIdentity", lambda oid: oid),
        pytest.raises(AsustorSnmpError),
    ):
        await client.async_walk(snmp.TABLE_CPU)
    responses = {snmp.TABLE_CPU: [(None, "genErr", 0, [])]}
    with (
        patch("pysnmp.hlapi.v3arch.asyncio.UdpTransportTarget.create", AsyncMock()),
        patch("pysnmp.hlapi.v3arch.asyncio.bulk_walk_cmd", _walker(responses)),
        patch("pysnmp.hlapi.v3arch.asyncio.ObjectType", lambda oid: oid),
        patch("pysnmp.hlapi.v3arch.asyncio.ObjectIdentity", lambda oid: oid),
        pytest.raises(AsustorSnmpError),
    ):
        await client.async_walk(snmp.TABLE_CPU)


async def test_fetch_parses() -> None:
    client = AsustorSnmpClient("192.0.2.1", SnmpCredentials(), MagicMock())
    with patch.object(client, "async_snapshot", AsyncMock(return_value=_snapshot())):
        data = await client.async_fetch(now=NOW)
    assert data.system.serial == "AS0000000000TEST"


@pytest.mark.parametrize(
    ("credentials", "kind"),
    [
        (SnmpCredentials(version=SnmpVersion.V1), "CommunityData"),
        (SnmpCredentials(version=SnmpVersion.V2C), "CommunityData"),
        (
            SnmpCredentials(
                version=SnmpVersion.V3,
                username="ha",
                auth_protocol=SnmpAuthProtocol.SHA,
                auth_key="authkey123",
                priv_protocol=SnmpPrivProtocol.AES,
                priv_key="privkey123",
            ),
            "UsmUserData",
        ),
    ],
)
def test_auth_data(credentials: SnmpCredentials, kind: str) -> None:
    client = AsustorSnmpClient("192.0.2.1", credentials, MagicMock())
    assert type(client._auth_data()).__name__ == kind


def test_create_engine() -> None:
    engine = snmp.create_snmp_engine()
    assert type(engine).__name__ == "SnmpEngine"


# --- Regression tests from the code review --------------------------------


async def test_pysnmp_exceptions_become_snmp_errors() -> None:
    """H1: pysnmp raises its own exceptions (bad SNMPv3 settings, bad packets)."""
    from pysnmp.error import PySnmpError

    client = AsustorSnmpClient("192.0.2.1", SnmpCredentials(), MagicMock())
    with (
        patch("pysnmp.hlapi.v3arch.asyncio.UdpTransportTarget.create", AsyncMock()),
        patch(
            "pysnmp.hlapi.v3arch.asyncio.get_cmd",
            AsyncMock(side_effect=PySnmpError("authKey required")),
        ),
        pytest.raises(AsustorSnmpError),
    ):
        await client.async_get((snmp.OID_SERIAL,))
    with (
        patch("pysnmp.hlapi.v3arch.asyncio.UdpTransportTarget.create", AsyncMock()),
        patch(
            "pysnmp.hlapi.v3arch.asyncio.bulk_walk_cmd",
            MagicMock(side_effect=PySnmpError("boom")),
        ),
        pytest.raises(AsustorSnmpError),
    ):
        await client.async_walk(snmp.TABLE_CPU)


def test_volume_keys_match_adm_naming() -> None:
    """H2: SNMP's 'Volume1' and ADM's vid 1 must give the same key."""
    volumes = snmp.parse_volumes({(2, 1): b"Volume1", (2, 2): b"Volume 2"})
    assert list(volumes) == ["volume_1", "volume_2"]


async def test_snmpv1_missing_object_does_not_fail_the_batch() -> None:
    """M2: SNMPv1 answers a missing OID with noSuchName for the whole request."""
    client = AsustorSnmpClient(
        "192.0.2.1", SnmpCredentials(version=SnmpVersion.V1), MagicMock()
    )
    oids = (snmp.OID_SERIAL, snmp.OID_HR_UPTIME, snmp.OID_MODEL)
    get = AsyncMock(
        side_effect=[
            # noSuchName, second OID (1-based index), typed as pysnmp sends it
            (None, *_error(2, 2, oids), []),
            (
                None,
                0,
                0,
                [
                    _bind(snmp.OID_SERIAL, rfc1902.OctetString(b"AS1")),
                    _bind(snmp.OID_MODEL, rfc1902.OctetString(b"FS6806X")),
                ],
            ),
        ]
    )
    with (
        patch("pysnmp.hlapi.v3arch.asyncio.UdpTransportTarget.create", AsyncMock()),
        patch("pysnmp.hlapi.v3arch.asyncio.get_cmd", get),
    ):
        result = await client.async_get(oids)
    assert result == {
        snmp.OID_SERIAL: b"AS1",
        snmp.OID_HR_UPTIME: None,
        snmp.OID_MODEL: b"FS6806X",
    }


async def test_snmpv1_missing_object_against_an_agent(socket_enabled: None) -> None:
    """The same, end to end: pysnmp's own error values, from a real packet."""
    agent = FakeAgent({snmp.OID_SERIAL: b"AS1", snmp.OID_MODEL: b"FS6806X"})
    async with _listening(agent, "127.0.0.1") as port:
        client = await _real_client(
            "127.0.0.1", SnmpCredentials(version=SnmpVersion.V1, port=port)
        )
        try:
            result = await client.async_get(
                [snmp.OID_SERIAL, snmp.OID_UPGRADE_AVAILABLE, snmp.OID_MODEL]
            )
        finally:
            client.close()
    assert result == {
        snmp.OID_SERIAL: b"AS1",
        snmp.OID_UPGRADE_AVAILABLE: None,
        snmp.OID_MODEL: b"FS6806X",
    }
    assert len(agent.requests) == 2


async def test_snmp_reaches_an_ipv6_address(socket_enabled: None) -> None:
    """A NAS set up by IPv6 address is read over SNMP too."""
    agent = FakeAgent({snmp.OID_SERIAL: b"AS1"})
    async with _listening(agent, "::1") as port:
        client = await _real_client("::1", SnmpCredentials(port=port))
        try:
            assert await client.async_serial() == "AS1"
        finally:
            client.close()


@pytest.fixture
def silent_port(socket_enabled: None) -> Iterator[int]:
    """A local UDP port where nothing ever answers."""
    sink = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sink.bind(("127.0.0.1", 0))
    yield sink.getsockname()[1]
    sink.close()


@pytest.mark.parametrize(
    "credentials",
    [
        SnmpCredentials(version=SnmpVersion.V2C),
        SnmpCredentials(
            version=SnmpVersion.V3,
            username="ha",
            auth_protocol=SnmpAuthProtocol.SHA,
            auth_key="authkey123",
            priv_protocol=SnmpPrivProtocol.AES,
            priv_key="privkey123",
        ),
    ],
    ids=["v2c", "v3"],
)
async def test_first_request_reads_no_files_in_the_event_loop(
    monkeypatch: pytest.MonkeyPatch, silent_port: int, credentials: SnmpCredentials
) -> None:
    """pysnmp loads MIB modules from disk; that belongs in the executor."""
    engine = await asyncio.get_running_loop().run_in_executor(
        None, snmp.create_snmp_engine
    )
    client = AsustorSnmpClient(
        "127.0.0.1",
        replace(credentials, port=silent_port),
        engine,
        timeout=0.05,
        retries=0,
    )
    loop_thread = threading.get_ident()
    on_loop: list[str] = []
    real_listdir, real_open = os.listdir, builtins.open

    def listdir(path: Any = ".", *args: Any, **kwargs: Any) -> Any:
        if threading.get_ident() == loop_thread:
            on_loop.append(f"listdir {path}")
        return real_listdir(path, *args, **kwargs)

    def open_(file: Any, *args: Any, **kwargs: Any) -> Any:
        if threading.get_ident() == loop_thread:
            on_loop.append(f"open {file}")
        return real_open(file, *args, **kwargs)

    # Two of the calls Home Assistant reports as blocking the event loop.
    monkeypatch.setattr(os, "listdir", listdir)
    monkeypatch.setattr(builtins, "open", open_)
    try:
        with pytest.raises(AsustorSnmpError):  # nothing answers
            await client.async_get([snmp.OID_SERIAL])
    finally:
        monkeypatch.undo()
        client.close()
    assert on_loop == []


def test_unknown_link_state_is_none() -> None:
    """M4: no ifOperStatus must read as unknown, not as 'disconnected'."""
    ports = snmp.parse_interfaces(
        {(2, 2): b"eth0", (3, 2): 6, (6, 2): MAC}, {(1, 2): b"eth0"}
    )
    assert ports["021132aabbcc"].link_up is None


def test_interfaces_carry_the_sample_time() -> None:
    """M3: the parser stamps each port with when its counters were read."""
    snapshot = _snapshot()
    snapshot.sampled_at = 1234.5
    data = parse_snapshot(snapshot, now=NOW)
    assert data.interfaces["021132aabbcc"].sampled_at == 1234.5


def test_pysnmp_is_imported_with_the_module() -> None:
    """M6: pysnmp must load when the module is imported (in HA's executor),
    not lazily on the first request inside the event loop."""
    import subprocess
    import sys

    code = (
        "import sys; import custom_components.asustor.aioasustor.snmp; "
        "print('pysnmp.hlapi.v3arch.asyncio' in sys.modules)"
    )
    out = subprocess.run(
        [sys.executable, "-c", code], capture_output=True, text=True, check=True
    ).stdout.strip()
    assert out == "True"


def test_sensor_fault_value_is_dropped() -> None:
    """ADM marks a broken sensor with -2147483648; never show that as °C."""
    temperatures = {(1, 1): 1, (2, 1): 48, (3, 1): -2147483648}
    data = parse_snapshot(
        _snapshot(tables={snmp.TABLE_TEMPERATURE: temperatures}), now=NOW
    )
    assert data.resources.cpu_temperature == 48
    assert data.resources.system_temperature is None
