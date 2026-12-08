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
    mac: str | None = None
    can_suspend: bool | None = None
    can_wake_on_lan: bool | None = None


@dataclass(slots=True)
class Resources:
    """Live load and environment readings."""

    cpu_usage: float | None = None
    cpu_core_usage: list[float] = field(default_factory=list)
    cpu_temperature: float | None = None
    system_temperature: float | None = None
    lan_chip_temperature: float | None = None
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


# Drive states (SNMP and ADM words, normalised) that mean trouble.
BAD_DISK_STATES = {
    "abnormal",
    "faulty",
    "faulty_spare",
    "faulty_spare_rebuilding",
    "removed",
}
# Volume states that need attention.
BAD_VOLUME_STATES = {"degraded", "failed", "inactive", "corrupted", "removed"}
# S.M.A.R.T. verdicts, as ADM words them. While S.M.A.R.T. scans a drive,
# ADM reports the scan's progress ("scan40") instead of a verdict.
GOOD_SMART_STATES = {"healthy", "normal", "good"}
BAD_SMART_STATES = {"risky", "dangerous", "bad"}


def normalize_state(value: str | None) -> str | None:
    """'Faulty Spare' -> 'faulty_spare', so both sources compare equal."""
    if value is None:
        return None
    text = "_".join(value.strip().lower().split())
    return text or None


@dataclass(slots=True)
class Disk:
    """One drive bay or M.2 slot with a drive in it."""

    key: str
    bay: str
    model: str | None = None
    serial: str | None = None
    firmware: str | None = None
    kind: str | None = None
    status: str | None = None
    smart_status: str | None = None
    temperature: float | None = None
    size_gb: float | None = None
    life_left: int | None = None
    written_gb: float | None = None
    error: str | None = None
    bad_blocks: bool | None = None
    # An NVMe drive's own warning flags (spare low, too hot, wearing out,
    # read-only ...); 0 when it reports none.
    critical_warning: int | None = None
    # ADM's own number for the drive ("did"). SNMP has no drive names like
    # ADM's, only "Disk<number>", so this is how the two are matched.
    number: int | None = None

    @property
    def smart_ok(self) -> bool | None:
        """Whether S.M.A.R.T. calls the drive healthy; None without a verdict."""
        status = (self.smart_status or "").lower()
        if status in GOOD_SMART_STATES:
            return True
        if status in BAD_SMART_STATES:
            return False
        return None

    @property
    def problem(self) -> bool | None:
        """Whether anything (S.M.A.R.T., state, bad blocks, errors) is wrong."""
        signals: list[bool] = []
        if (smart := self.smart_ok) is not None:
            signals.append(not smart)
        if (state := normalize_state(self.status)) is not None:
            signals.append(state in BAD_DISK_STATES)
        if self.bad_blocks is not None:
            signals.append(self.bad_blocks)
        if self.error is not None:
            signals.append(self.error.strip().lower() not in {"", "none"})
        if self.critical_warning is not None:
            signals.append(self.critical_warning != 0)
        return any(signals) if signals else None


@dataclass(slots=True)
class Volume:
    """A storage volume (RAID group with a file system)."""

    key: str
    name: str
    raid_level: str | None = None
    status: str | None = None
    file_system: str | None = None
    total_gb: float | None = None
    free_gb: float | None = None
    sync_progress: float | None = None

    @property
    def used_gb(self) -> float | None:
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
        state = normalize_state(self.status)
        if state is None:
            return None
        return state in BAD_VOLUME_STATES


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
    # time.monotonic() when the byte counters were read, for exact rates.
    sampled_at: float | None = None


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
class App:
    """An App Central app installed on the NAS."""

    key: str
    name: str
    package: str
    store_id: str | None = None
    installed_version: str | None = None
    latest_version: str | None = None
    enabled: bool | None = None
    status: str | None = None
    progress: int | None = None
    release_summary: str | None = None

    @property
    def update_available(self) -> bool:
        """Whether App Central offers a newer version."""
        if self.status == "update":
            return True
        return bool(
            self.latest_version
            and self.installed_version
            and self.latest_version != self.installed_version
        )


@dataclass(slots=True)
class BackupJob:
    """A backup or sync job and how its last run went."""

    key: str
    kind: str
    name: str
    status: str | None = None
    last_run: datetime | None = None
    next_run: datetime | None = None
    progress: float | None = None


# DataSync Center states that need the user's attention.
SYNC_PROBLEM_STATES = {
    "auth_failed",
    "lost_local_folder",
    "lost_remote_folder",
    "local_no_space",
    "remote_no_space",
    "disconnected",
    "ezsync_volume_failed",
    "dropbox_invalid_root",
}


@dataclass(slots=True)
class SyncConnection:
    """A DataSync Center connection: one cloud account and its sync tasks.

    The connection's status sums up its tasks: when a task has a problem,
    the connection shows that task's status.
    """

    key: str
    name: str
    service: str | None = None
    status: str | None = None
    # Only for a scheduled connection: its next run and how the last went.
    next_sync: datetime | None = None
    last_status: str | None = None
    task_error: bool | None = None
    failed_files: int | None = None
    unsynced_files: int | None = None

    @property
    def problem(self) -> bool | None:
        """Whether the sync needs attention; None when nothing says."""
        status = self.last_status if self.status == "scheduled" else self.status
        signals: list[bool] = []
        if status is not None:
            signals.append(status in SYNC_PROBLEM_STATES)
        if self.task_error is not None:
            signals.append(self.task_error)
        if self.failed_files is not None:
            signals.append(self.failed_files > 0)
        return any(signals) if signals else None


@dataclass(slots=True)
class Firmware:
    """ADM itself: installed version, newest version, update progress."""

    installed_version: str | None = None
    latest_version: str | None = None
    release_url: str | None = None
    updating: bool = False
    update_progress: int | None = None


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
    apps: dict[str, App] | None = None
    backups: dict[str, BackupJob] | None = None
    sync_connections: dict[str, SyncConnection] | None = None
    firmware: Firmware | None = None


@dataclass(slots=True)
class NasData:
    """Everything one poll of the NAS returns, with both sources merged."""

    system: SystemInfo
    resources: Resources = field(default_factory=Resources)
    disks: dict[str, Disk] = field(default_factory=dict)
    volumes: dict[str, Volume] = field(default_factory=dict)
    interfaces: dict[str, NetworkInterface] = field(default_factory=dict)
    ups: Ups | None = None
    apps: dict[str, App] = field(default_factory=dict)
    backups: dict[str, BackupJob] = field(default_factory=dict)
    sync_connections: dict[str, SyncConnection] = field(default_factory=dict)
    firmware: Firmware | None = None
    sources: dict[str, DataSource] = field(default_factory=dict)
