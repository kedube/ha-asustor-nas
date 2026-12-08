"""Tests for merging ADM and SNMP readings."""

from datetime import UTC, datetime, timedelta
import logging
from unittest.mock import AsyncMock, patch

import pytest

from custom_components.asustor.aioasustor.exceptions import (
    AsustorAuthenticationError,
    AsustorConnectionError,
    AsustorSnmpError,
)
from custom_components.asustor.aioasustor.models import (
    DataSource,
    Disk,
    NetworkInterface,
    Resources,
    SourceData,
    SyncConnection,
    SystemInfo,
    Ups,
    Volume,
)
from custom_components.asustor.aioasustor.nas import (
    AsustorNas,
    merge_sources,
    same_boot,
)


def _adm() -> SourceData:
    return SourceData(
        system=SystemInfo(serial="AS1", model="FS6806X", adm_version="5.1.5"),
        resources=Resources(cpu_usage=12.0, memory_total_mb=8000),
        disks={"bay1": Disk(key="bay1", bay="Bay 1", temperature=40)},
        volumes=None,
        interfaces={"0211": NetworkInterface(key="0211", name="LAN1", rx_rate=5.0)},
    )


def _snmp() -> SourceData:
    return SourceData(
        system=SystemInfo(serial="AS1", bios_version="1.31", adm_version="old"),
        resources=Resources(cpu_usage=99.0, cpu_temperature=48, fans={"1": 900}),
        disks={"m_2_slot_1": Disk(key="m_2_slot_1", bay="M.2 Slot 1")},
        volumes={"volume1": Volume(key="volume1", name="Volume1")},
        interfaces={},
        ups=Ups(battery_charge=90),
        ups_supported=True,
    )


def test_merge_prefers_adm_and_fills_from_snmp() -> None:
    data = merge_sources(_adm(), _snmp())
    # Field-level merge for system and resources.
    assert data.system.adm_version == "5.1.5"
    assert data.system.bios_version == "1.31"
    assert data.resources.cpu_usage == 12.0
    assert data.resources.cpu_temperature == 48
    assert data.resources.fans == {"1": 900}
    # Whole sections: ADM's disks, SNMP's volumes (ADM had none).
    assert list(data.disks) == ["bay1"]
    assert list(data.volumes) == ["volume1"]
    assert list(data.interfaces) == ["0211"]
    assert data.ups is not None
    assert data.ups.battery_charge == 90
    assert data.sources == {
        "system": DataSource.ADM,
        "resources": DataSource.ADM,
        "disks": DataSource.ADM,
        "volumes": DataSource.SNMP,
        "interfaces": DataSource.ADM,
        "ups": DataSource.SNMP,
    }


def test_merge_single_sources() -> None:
    only_snmp = merge_sources(None, _snmp())
    assert only_snmp.sources["system"] is DataSource.SNMP
    assert only_snmp.resources.cpu_usage == 99.0

    adm = _adm()
    adm.resources = None
    only_adm = merge_sources(adm, None)
    assert "resources" not in only_adm.sources
    assert only_adm.ups is None

    adm = _adm()
    adm.resources = None
    mixed = merge_sources(adm, _snmp())
    assert mixed.resources.cpu_usage == 99.0
    assert mixed.sources["resources"] is DataSource.SNMP

    with pytest.raises(ValueError, match="At least one"):
        merge_sources(None, None)


def test_needs_a_source() -> None:
    with pytest.raises(ValueError, match="ADM API, SNMP"):
        AsustorNas()


async def test_falls_back_to_snmp_when_adm_fails(
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.INFO)
    adm = AsyncMock()
    adm.async_fetch.side_effect = AsustorConnectionError("endpoint moved")
    snmp = AsyncMock()
    snmp.async_fetch.return_value = _snmp()
    nas = AsustorNas(adm=adm, snmp=snmp)

    data = await nas.async_update()
    assert data.sources["system"] is DataSource.SNMP
    assert DataSource.ADM in nas.last_errors
    assert caplog.text.count("failed") == 1

    # A second failure is not logged again; recovery is.
    await nas.async_update()
    assert caplog.text.count("failed") == 1
    adm.async_fetch.side_effect = None
    adm.async_fetch.return_value = _adm()
    data = await nas.async_update()
    assert data.sources["system"] is DataSource.ADM
    assert "works again" in caplog.text
    assert nas.last_errors == {}


async def test_auth_errors_are_not_hidden() -> None:
    adm = AsyncMock()
    adm.async_fetch.side_effect = AsustorAuthenticationError("bad password")
    snmp = AsyncMock()
    snmp.async_fetch.return_value = _snmp()
    with pytest.raises(AsustorAuthenticationError):
        await AsustorNas(adm=adm, snmp=snmp).async_update()


async def test_all_sources_failing_raises_primary_error() -> None:
    adm = AsyncMock()
    adm.async_fetch.side_effect = AsustorConnectionError("adm down")
    snmp = AsyncMock()
    snmp.async_fetch.side_effect = AsustorSnmpError("snmp down")
    with pytest.raises(AsustorConnectionError, match="adm down"):
        await AsustorNas(adm=adm, snmp=snmp).async_update()

    with pytest.raises(AsustorSnmpError, match="snmp down"):
        await AsustorNas(snmp=snmp).async_update()


async def test_rates_from_counters() -> None:
    snmp = AsyncMock()
    nas = AsustorNas(snmp=snmp)

    def reading(rx: int, tx: int) -> SourceData:
        data = _snmp()
        data.interfaces = {
            "aa": NetworkInterface(key="aa", name="eth0", rx_bytes=rx, tx_bytes=tx)
        }
        return data

    clock = iter([100.0, 110.0, 120.0, 120.0])
    with patch(
        "custom_components.asustor.aioasustor.nas.monotonic",
        side_effect=lambda: next(clock),
    ):
        snmp.async_fetch.return_value = reading(1000, 5000)
        first = await nas.async_update()
        assert first.interfaces["aa"].rx_rate is None

        snmp.async_fetch.return_value = reading(11000, 6000)
        second = await nas.async_update()
        assert second.interfaces["aa"].rx_rate == 1000.0
        assert second.interfaces["aa"].tx_rate == 100.0

        # Counter reset after a reboot: no rate rather than a negative spike.
        snmp.async_fetch.return_value = reading(10, 10)
        third = await nas.async_update()
        assert third.interfaces["aa"].rx_rate is None

        # No time passed: no rate.
        snmp.async_fetch.return_value = reading(20, 20)
        fourth = await nas.async_update()
        assert fourth.interfaces["aa"].rx_rate is None


def test_adm_ports_get_snmp_byte_counters() -> None:
    """ADM reports rates but no totals; SNMP's counters fill them in."""
    adm = _adm()
    snmp = _snmp()
    snmp.interfaces = {
        "0211": NetworkInterface(
            key="0211",
            name="eth0",
            rx_bytes=7_000,
            tx_bytes=3_000,
            rx_rate=1.0,
            sampled_at=50.0,
        ),
        "0999": NetworkInterface(key="0999", name="eth9", rx_bytes=1, tx_bytes=1),
    }
    data = merge_sources(adm, snmp)

    port = data.interfaces["0211"]
    assert (port.name, port.rx_rate) == ("LAN1", 5.0)  # ADM's own
    assert (port.rx_bytes, port.tx_bytes, port.sampled_at) == (7_000, 3_000, 50.0)
    assert list(data.interfaces) == ["0211"]  # no ports ADM does not have
    assert data.sources["interfaces"] is DataSource.ADM


def test_ports_keep_counters_they_have() -> None:
    adm = _adm()
    adm.interfaces = {
        "0211": NetworkInterface(key="0211", name="LAN1", rx_bytes=1, tx_bytes=2)
    }
    snmp = _snmp()
    snmp.interfaces = {
        "0211": NetworkInterface(key="0211", name="eth0", rx_bytes=9, tx_bytes=9)
    }
    port = merge_sources(adm, snmp).interfaces["0211"]
    assert (port.rx_bytes, port.tx_bytes) == (1, 2)


async def test_adm_rates_stay_when_counters_are_added() -> None:
    adm = AsyncMock()
    adm.async_fetch.return_value = _adm()
    snmp = AsyncMock()
    snmp_data = _snmp()
    snmp_data.interfaces = {
        "0211": NetworkInterface(key="0211", name="eth0", rx_bytes=0, tx_bytes=0)
    }
    snmp.async_fetch.return_value = snmp_data
    nas = AsustorNas(adm=adm, snmp=snmp)
    await nas.async_update()
    later = _snmp()
    later.interfaces = {
        "0211": NetworkInterface(
            key="0211", name="eth0", rx_bytes=10**9, tx_bytes=10**9
        )
    }
    snmp.async_fetch.return_value = later
    adm.async_fetch.return_value = _adm()
    data = await nas.async_update()
    assert data.interfaces["0211"].rx_rate == 5.0
    assert data.interfaces["0211"].rx_bytes == 10**9


def test_sync_connections_come_from_adm_only() -> None:
    adm = _adm()
    adm.sync_connections = {"1": SyncConnection(key="1", name="Offsite")}
    snmp = _snmp()
    snmp.sync_connections = {"9": SyncConnection(key="9", name="Never")}
    data = merge_sources(adm, snmp)
    assert list(data.sync_connections) == ["1"]
    assert data.sources["sync_connections"] is DataSource.ADM
    assert merge_sources(None, snmp).sync_connections == {}


# --- Regression tests from the code review --------------------------------


async def test_unexpected_error_in_one_source_keeps_the_other() -> None:
    """H1: a non-library exception from SNMP must not throw away ADM data."""
    adm = AsyncMock()
    adm.async_fetch.return_value = _adm()
    snmp = AsyncMock()
    snmp.async_fetch.side_effect = RuntimeError("pysnmp blew up")
    data = await AsustorNas(adm=adm, snmp=snmp).async_update()
    assert data.sources["system"] is DataSource.ADM


async def test_fallback_does_not_invent_new_items() -> None:
    """H2: when SNMP stands in for ADM, it must not add items ADM never had.

    Otherwise every switch between sources creates new entities and devices
    for keys the other source spells differently.
    """
    adm = AsyncMock()
    adm_reading = _adm()
    adm_reading.volumes = {"volume_1": Volume(key="volume_1", name="Volume 1")}
    adm.async_fetch.return_value = adm_reading
    snmp = AsyncMock()
    snmp_reading = _snmp()
    snmp_reading.volumes = {
        "volume_1": Volume(key="volume_1", name="Volume1"),
        "odd": Volume(key="odd", name="odd"),
    }
    snmp_reading.disks = {"different": Disk(key="different", bay="Different")}
    snmp.async_fetch.return_value = snmp_reading
    nas = AsustorNas(adm=adm, snmp=snmp)

    first = await nas.async_update()
    assert list(first.volumes) == ["volume_1"]
    assert list(first.disks) == ["bay1"]

    adm.async_fetch.side_effect = AsustorConnectionError("down")
    second = await nas.async_update()
    assert second.sources["volumes"] is DataSource.SNMP
    assert list(second.volumes) == ["volume_1"]
    assert second.disks == {}


async def test_fallback_gives_drives_their_adm_names() -> None:
    """SNMP calls drives "Disk<number>"; ADM's drive number links the names."""
    adm = AsyncMock()
    adm_reading = _adm()
    adm_reading.disks = {
        "m_2_1": Disk(key="m_2_1", bay="M.2-1", temperature=40, number=32),
        "m_2_2": Disk(key="m_2_2", bay="M.2-2", temperature=41, number=33),
    }
    adm.async_fetch.return_value = adm_reading
    snmp = AsyncMock()
    snmp_reading = _snmp()
    snmp_reading.disks = {
        "disk32": Disk(key="disk32", bay="Disk32", temperature=45, number=32),
        "disk40": Disk(key="disk40", bay="Disk40", temperature=30, number=40),
    }
    snmp.async_fetch.return_value = snmp_reading
    nas = AsustorNas(adm=adm, snmp=snmp)
    await nas.async_update()

    adm.async_fetch.side_effect = AsustorConnectionError("down")
    data = await nas.async_update()
    assert data.sources["disks"] is DataSource.SNMP
    # Drive 32 keeps ADM's key and name with SNMP's reading; drive 40 is one
    # ADM never reported, and drive 33 is missing from SNMP's answer.
    assert list(data.disks) == ["m_2_1"]
    disk = data.disks["m_2_1"]
    assert (disk.key, disk.bay, disk.temperature) == ("m_2_1", "M.2-1", 45)
    # SNMP's own reading is not changed.
    assert snmp_reading.disks["disk32"].key == "disk32"


async def test_fallback_waits_for_adm_to_name_items() -> None:
    """Before ADM has answered once, SNMP adds no drives, volumes or ports.

    It cannot tell which of ADM's items each is, and new keys would add
    devices and entities that stay after ADM is back.
    """
    adm = AsyncMock()
    adm.async_fetch.side_effect = AsustorConnectionError("down")
    snmp = AsyncMock()
    snmp_reading = _snmp()
    snmp_reading.interfaces = {"0211": NetworkInterface(key="0211", name="eth0")}
    snmp.async_fetch.return_value = snmp_reading
    nas = AsustorNas(adm=adm, snmp=snmp)

    data = await nas.async_update()
    assert data.sources["system"] is DataSource.SNMP
    assert data.resources.cpu_temperature == 48
    assert (data.disks, data.volumes, data.interfaces) == ({}, {}, {})

    # Once ADM has answered, SNMP may stand in for what ADM reported.
    adm.async_fetch.side_effect = None
    adm.async_fetch.return_value = _adm()
    await nas.async_update()
    adm.async_fetch.side_effect = AsustorConnectionError("down again")
    data = await nas.async_update()
    assert list(data.interfaces) == ["0211"]


async def test_snmp_alone_shows_everything() -> None:
    snmp = AsyncMock()
    snmp.async_fetch.return_value = _snmp()
    data = await AsustorNas(snmp=snmp).async_update()
    assert list(data.disks) == ["m_2_slot_1"]
    assert list(data.volumes) == ["volume1"]


async def test_rates_use_the_sample_time() -> None:
    """M3: throughput must be measured between samples, not between merges."""
    snmp = AsyncMock()
    nas = AsustorNas(snmp=snmp)

    def reading(rx: int, sampled_at: float) -> SourceData:
        data = _snmp()
        data.interfaces = {
            "aa": NetworkInterface(
                key="aa", name="eth0", rx_bytes=rx, tx_bytes=0, sampled_at=sampled_at
            )
        }
        return data

    # The merge happens 1 s after the first sample and 4 s after the second
    # (a slow SNMP walk); the samples themselves are 10 s apart.
    clock = iter([101.0, 114.0])
    with patch(
        "custom_components.asustor.aioasustor.nas.monotonic",
        side_effect=lambda: next(clock),
    ):
        snmp.async_fetch.return_value = reading(0, 100.0)
        await nas.async_update()
        snmp.async_fetch.return_value = reading(10_000, 110.0)
        data = await nas.async_update()
    assert data.interfaces["aa"].rx_rate == 1000.0


def test_same_boot_ignores_uptime_counter_wrap() -> None:
    """M7: SNMP uptime wraps every 2^32 hundredths of a second (~497 days)."""
    boot = datetime(2025, 1, 1, tzinfo=UTC)
    wrap = timedelta(seconds=2**32 / 100)
    assert same_boot(boot, boot + timedelta(seconds=5))
    assert same_boot(boot, boot + wrap)
    assert same_boot(boot, boot + 2 * wrap + timedelta(seconds=3))
    assert not same_boot(boot, boot + timedelta(days=3))
