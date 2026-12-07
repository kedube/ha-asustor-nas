"""Source-independent data models for an ASUSTOR NAS.

Both the ADM web API and SNMP fill these same models, so the Home Assistant
side never needs to know which source a value came from.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from enum import StrEnum


class DataSource(StrEnum):
    """Where the integration reads a group of values from."""

    ADM = "adm"
    SNMP = "snmp"


@dataclass(slots=True)
class SystemInfo:
    """Identity and firmware of the NAS."""

    serial: str
    model: str | None = None
    hostname: str | None = None
    adm_version: str | None = None
    bios_version: str | None = None
    cpu_model: str | None = None
    memory_total_mb: int | None = None
    boot_time: datetime | None = None
    update_available: bool | None = None
    latest_adm_version: str | None = None


@dataclass(slots=True)
class Resources:
    """Live load and environment readings."""

    cpu_usage: float | None = None
    cpu_core_usage: list[float] = field(default_factory=list)
    cpu_temperature: float | None = None
    system_temperature: float | None = None
    memory_total_mb: int | None = None
    memory_free_mb: int | None = None
    fans: dict[str, int] = field(default_factory=dict)

    @property
    def memory_used_percent(self) -> float | None:
        """Share of memory in use, in percent."""
        if not self.memory_total_mb or self.memory_free_mb is None:
            return None
        used = self.memory_total_mb - self.memory_free_mb
        return round(used / self.memory_total_mb * 100, 1)


@dataclass(slots=True)
class Disk:
    """One drive bay or M.2 slot with a drive in it."""

    key: str
    bay: str
    model: str | None = None
    serial: str | None = None
    kind: str | None = None
    status: str | None = None
    smart_status: str | None = None
    temperature: float | None = None
    size_gb: int | None = None

    @property
    def smart_ok(self) -> bool | None:
        """Whether S.M.A.R.T. reports the drive as healthy."""
        if self.smart_status is None:
            return None
        return self.smart_status.lower() in {"healthy", "normal", "good"}


@dataclass(slots=True)
class Volume:
    """A storage volume (RAID group with a file system)."""

    key: str
    name: str
    raid_level: str | None = None
    status: str | None = None
    file_system: str | None = None
    total_gb: int | None = None
    free_gb: int | None = None

    @property
    def used_gb(self) -> int | None:
        """Space in use, in GB."""
        if self.total_gb is None or self.free_gb is None:
            return None
        return self.total_gb - self.free_gb

    @property
    def used_percent(self) -> float | None:
        """Share of the volume in use, in percent."""
        if not self.total_gb or self.free_gb is None:
            return None
        return round((self.total_gb - self.free_gb) / self.total_gb * 100, 1)

    @property
    def degraded(self) -> bool | None:
        """Whether the volume is in a state that needs attention."""
        if self.status is None:
            return None
        return self.status.lower() in {"degraded", "failed", "inactive"}


@dataclass(slots=True)
class NetworkInterface:
    """A physical network port and its throughput."""

    key: str
    name: str
    mac: str | None = None
    ipv4: str | None = None
    ipv6: str | None = None
    link_up: bool | None = None
    speed_mbps: int | None = None
    rx_bytes: int | None = None
    tx_bytes: int | None = None
    rx_rate: float | None = None
    tx_rate: float | None = None


@dataclass(slots=True)
class Ups:
    """A UPS connected to the NAS."""

    manufacturer: str | None = None
    model: str | None = None
    battery_charge: int | None = None
    runtime_seconds: int | None = None
    status: str | None = None
    load_percent: int | None = None
    on_battery: bool | None = None


@dataclass(slots=True)
class SourceData:
    """What one data source (ADM or SNMP) returned in a poll.

    A section is None when the source does not provide it or failed to read
    it, so the other source can step in for that section alone.
    """

    system: SystemInfo
    resources: Resources | None = None
    disks: dict[str, Disk] | None = None
    volumes: dict[str, Volume] | None = None
    interfaces: dict[str, NetworkInterface] | None = None
    ups: Ups | None = None
    ups_supported: bool = False


@dataclass(slots=True)
class NasData:
    """Everything one poll of the NAS returns, with both sources merged."""

    system: SystemInfo
    resources: Resources = field(default_factory=Resources)
    disks: dict[str, Disk] = field(default_factory=dict)
    volumes: dict[str, Volume] = field(default_factory=dict)
    interfaces: dict[str, NetworkInterface] = field(default_factory=dict)
    ups: Ups | None = None
    sources: dict[str, DataSource] = field(default_factory=dict)
