"""Tests for the SNMP source: parsing, and the transport with pysnmp mocked."""

from datetime import UTC, datetime, timedelta
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

from pyasn1.type import univ
from pysnmp.proto import rfc1902, rfc1905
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
)

NOW = datetime(2026, 12, 6, 12, 0, tzinfo=UTC)
MAC = bytes.fromhex("021132aabbcc")


def _snapshot(**overrides: Any) -> SnmpSnapshot:
    scalars: dict[str, Any] = {
        snmp.OID_SERIAL: b"AS0000000000TEST",
        snmp.OID_ADM_VERSION: b"5.1.5.RNU1",
        snmp.OID_BIOS_VERSION: b"1.31",
        snmp.OID_UPGRADE_AVAILABLE: b"Unavailable",
        snmp.OID_MODEL: b"FS6806X",
        snmp.OID_CPU_MODEL: b"AMD Ryzen Embedded V3C14",
        snmp.OID_CPU_TEMPERATURE: 48,
        snmp.OID_SYSTEM_TEMPERATURE: 37,
        snmp.OID_MEMORY_TOTAL: 8000,
        snmp.OID_MEMORY_FREE: 2000,
        snmp.OID_SYS_NAME: b"nas",
        snmp.OID_HR_UPTIME: 360000,  # one hour in hundredths of a second
    }
    tables: dict[str, dict[tuple[int, ...], Any]] = {
        snmp.TABLE_CPU: {(2, 1): 10, (2, 2): 20, (2, 3): 30, (2, 4): 40},
        snmp.TABLE_FAN: {(2, 1): 1250},
        snmp.TABLE_DISK: {
            (2, 1): b"M.2 Slot 1",
            (3, 1): b"Samsung SSD 990 PRO 2TB",
            (4, 1): b"M.2",
            (5, 1): b"Good",
            (6, 1): b"Healthy",
            (7, 1): 41,
            (8, 1): 2000,
        },
        snmp.TABLE_VOLUME: {
            (2, 1): b"Volume1",
            (3, 1): b"Raid5",
            (4, 1): b"Healthy",
            (5, 1): b"btrfs",
            (6, 1): 9000,
            (7, 1): 6000,
        },
        snmp.TABLE_UPS: {},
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
    assert data.system.model == "FS6806X"
    assert data.system.hostname == "nas"
    assert data.system.adm_version == "5.1.5.RNU1"
    assert data.system.update_available is False
    assert data.system.boot_time == NOW - timedelta(hours=1)

    assert data.resources.cpu_usage == 25.0
    assert data.resources.cpu_core_usage == [10.0, 20.0, 30.0, 40.0]
    assert data.resources.cpu_temperature == 48
    assert data.resources.memory_used_percent == 75.0
    assert data.resources.fans == {"1": 1250}

    disk = data.disks["m_2_slot_1"]
    assert disk.bay == "M.2 Slot 1"
    assert disk.smart_status == "Healthy"
    assert disk.smart_ok is True
    assert disk.temperature == 41
    assert disk.size_gb == 2000

    volume = data.volumes["volume_1"]
    assert volume.raid_level == "Raid5"
    assert volume.used_gb == 3000
    assert volume.used_percent == pytest.approx(33.3)
    assert volume.degraded is False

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
            (7, 7): 4000,
        }
    )
    disk = disks["1"]
    assert disk.smart_status is None
    assert disk.smart_ok is None
    assert disk.temperature == 35
    assert disk.size_gb == 4000


def test_ups_and_update_available() -> None:
    data = parse_snapshot(
        _snapshot(
            scalars={snmp.OID_UPGRADE_AVAILABLE: b"Available"},
            tables={
                snmp.TABLE_UPS: {
                    (2, 1): b"APC",
                    (3, 1): b"Back-UPS ES 700",
                    (6, 1): 1800,
                    (7, 1): 97,
                }
            },
        ),
        now=NOW,
    )
    assert data.system.update_available is True
    assert data.ups is not None
    assert data.ups.manufacturer == "APC"
    assert data.ups.runtime_seconds == 1800
    assert data.ups.battery_charge == 97


def test_missing_values_are_none() -> None:
    data = parse_snapshot(
        _snapshot(
            scalars={
                snmp.OID_HR_UPTIME: None,
                snmp.OID_UPGRADE_AVAILABLE: None,
                snmp.OID_MEMORY_FREE: None,
            },
            tables={snmp.TABLE_CPU: {}, snmp.TABLE_FAN: {(2, 1): None}},
        )
    )
    assert data.system.boot_time is None
    assert data.system.update_available is None
    assert data.resources.cpu_usage is None
    assert data.resources.memory_used_percent is None
    assert data.resources.fans == {}


def test_missing_serial_is_an_error() -> None:
    with pytest.raises(AsustorSnmpError, match="serial"):
        parse_snapshot(_snapshot(scalars={snmp.OID_SERIAL: None}))


def test_slugify_key() -> None:
    assert slugify_key("M.2 Slot 1") == "m_2_slot_1"
    assert slugify_key("  Volume 2 ") == "volume_2"


# ---------------------------------------------------------------- transport


def _bind(oid: str, value: Any) -> tuple[Any, Any]:
    return (rfc1902.ObjectName(oid), value)


async def test_get_converts_values() -> None:
    client = AsustorSnmpClient("192.0.2.1", SnmpCredentials(), MagicMock())
    get = AsyncMock(
        return_value=(
            None,
            0,
            0,
            [
                _bind(snmp.OID_SERIAL, rfc1902.OctetString(b"AS1")),
                _bind(snmp.OID_CPU_TEMPERATURE, rfc1902.Integer32(50)),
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
        snmp.OID_CPU_TEMPERATURE: 50,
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
            (None, 2, 2, []),  # noSuchName, second OID (1-based index)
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
    data = parse_snapshot(
        _snapshot(scalars={snmp.OID_SYSTEM_TEMPERATURE: -2147483648}), now=NOW
    )
    assert data.resources.system_temperature is None
