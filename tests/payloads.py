"""ADM web API answers for tests, shaped like ADM 5.1's.

Every identifier is made up: the serial number, the MAC addresses (locally
administered 02:...), and the addresses (192.0.2.0/24 and 2001:db8::/32 are
reserved for documentation).
"""

from __future__ import annotations

from collections.abc import Mapping
import copy
from dataclasses import dataclass
from datetime import UTC, datetime
import re
from typing import Any

from pytest_homeassistant_custom_component.test_util.aiohttp import (
    AiohttpClientMocker,
)

HOST = "192.0.2.20"
PORT = 8001
BASE = f"https://{HOST}:{PORT}/portal/apis"
SERIAL = "AS0000000000TEST"
MAC = "02:11:32:aa:bb:cc"
MAC2 = "02:11:32:aa:bb:cd"
SID = "SID0001"
PASSPORT = "PASSPORT0001"

# 2026-12-07 15:00 UTC; the NAS clock is UTC-5.
NOW = datetime(2026, 12, 7, 15, 0, tzinfo=UTC)
EPOCH = int(NOW.timestamp())

LOGIN: dict[str, Any] = {
    "success": True,
    "sid": SID,
    "account": "ha",
    "isAdminGroup": True,
    "isadministrators": False,
    "passport": PASSPORT,
    "hostname": "nas",
    "basemodel": "AS6806F",
    "model": "FS6806X",
    "hostid": "02:11:32:AA:BB:CC",
    "serial": SERIAL,
    "version": "5.1.5.RNU1",
    "cansuspend": True,
    "canwol": True,
}

SYSINFO: dict[str, Any] = {
    "success": True,
    "os": "5.1.5.RNU1",
    "bios": "1.06",
    "model": "FS6806X",
    "cpu": "AMD Ryzen Embedded V3C14 4-Core Processor",
    "mem": 16384,
    "serial": SERIAL,
    "uptime": 86400,
    "time": EPOCH,
    "year": 2026,
    "month": 12,
    "day": 7,
    "hour": 10,
    "minute": 0,
    "cputemp": 48,
    "fan_speed": [1180],
}

# Memory is in KB; the system can use a little less than the 16 GiB fitted.
ACTIVITY: dict[str, Any] = {
    "success": True,
    "cpucount": 4,
    "cpus": [{"usage": 10}, {"usage": 20}, {"usage": 6}, {"usage": 4}],
    "memtotal": 16252928,
    "memused": 4063232,
    "memcached": 2097152,
    "membuffer": 1048576,
    "net": [
        {"name": "eth0", "enable": 1, "tx": 100, "rx": 2000},
        {"name": "eth1", "enable": 1, "tx": 0, "rx": 0},
    ],
}

TEMPERATURES: dict[str, Any] = {
    "success": True,
    "cpu_temp": 47,
    "sys_temp": 41,
    "lan_chip_temp": 55,
    "max_ssd_temp": 45,
    "fan_speed": [1180],
}

VOLUMES: dict[str, Any] = {
    "success": True,
    "sysvol": 1,
    "volumes": [
        {
            "vid": 1,
            "state": "healthy",
            "level": "raid5",
            "used": 1_000_000_000_000,
            "capacity": 4_000_000_000_000,
        }
    ],
}

VOLUME_1: dict[str, Any] = {"success": True, "state": "healthy", "fstype": "btrfs"}


def _drive(slot: int, serial: str, **extra: Any) -> dict[str, Any]:
    """An NVMe drive in the NAS, as Storage Manager lists it.

    On an all-M.2 model "boxname" is the base model and "dispname" the model
    name, for every drive; "slot" tells the drives apart.
    """
    return {
        "did": 31 + slot,
        "dev": f"nvme{slot - 1}n1",
        "model": "Samsung SSD 990 PRO 2TB",
        "size": 1953514584,  # KB
        "temp": 45,
        "hdd_status": "sync",
        "smart_status": "n/a",
        "state": "normal",
        "error": "none",
        "badblock": "no_error",
        "serial": serial,
        "fwver": "4B2QJXD7",
        "boxname": "AS6806F",
        "dispname": "FS6806X",
        "type": "M.2",
        "slot": slot,
        "port": 1,
        "style": "6-ports-fs-board",
        "volume": "volume1",
        "holder": "volume1",
        "rotated": "false",
        "nvme": "true",
        "4k": False,
        **extra,
    }


DISKS: dict[str, Any] = {
    "success": True,
    "disks": [
        # Some drives also report S.M.A.R.T., wear and data written (GiB).
        _drive(
            1,
            "S000000000001",
            smart_status="Healthy",
            lifetime_left=99,
            sector_write=1024,
        ),
        _drive(2, "S000000000002"),
    ],
}


def _smart_row(number: int, attribute: str, value: str) -> dict[str, Any]:
    return {
        "id": number,
        "attribute": attribute,
        "value": value,
        "worst": "-",
        "threshold": "-",
        "raw_value": "-",
        "state": "Healthy",
    }


# An NVMe drive's S.M.A.R.T. log (act=smart&did=...): smartctl's lines,
# including their line ends. A data unit is 512,000 bytes.
NVME_SMART: dict[str, Any] = {
    "success": True,
    "infos": [
        _smart_row(1, "Critical Warning", "0x00\n"),
        _smart_row(2, "Temperature", "45 Celsius\n"),
        _smart_row(3, "Available Spare", "100"),
        _smart_row(4, "Available Spare Threshold", "10"),
        _smart_row(5, "Percentage Used", "2%\n"),
        _smart_row(6, "Data Units Read", "3,000,000 [1.53 TB]\n"),
        _smart_row(7, "Data Units Written", "2,000,000 [1.02 TB]\n"),
        _smart_row(8, "Media and Data Integrity Errors", "0\n"),
    ],
}

IFLIST: dict[str, Any] = {
    "success": True,
    "IfList": [
        {
            "Name": "Lan1",
            "display": "10GbE",
            "IP": HOST,
            "RealSpeed": "10000",
            "Link": 1,
        },
        {"Name": "Lan2", "display": "10GbE", "IP": "0.0.0.0", "Link": 0},
    ],
}

ETHERNET: dict[str, dict[str, Any]] = {
    "Lan1": {
        "success": True,
        "HWaddr": MAC.upper(),
        "RealIPv6addrs": "fe80::11:32ff:feaa:bbcc/64,2001:db8::20/64",
    },
    "Lan2": {"success": True, "HWaddr": MAC2},
}

UPS: dict[str, Any] = {
    "success": True,
    "status": "OL",
    "percent": 100,
    "timeleft": 45,
    "Manufacturer": "APC",
    "modelname": "Back-UPS 700",
}

# Installed apps: "version" is the installed version, status 3 means App
# Central has an update and 4 that the app is up to date.
APPS: dict[str, Any] = {
    "success": True,
    "type": "installed",
    "total": 3,
    "update": 1,
    "items": [
        {
            "package": "docker-ce",
            "id": 1234,
            "name": "Docker Engine",
            "version": "26.1.0",
            "revision": "",
            "enabled": True,
            "status": 3,
            "progress": 0,
        },
        {
            "package": "plexmediaserver",
            "id": 99,
            "name": "Plex Media Server",
            "version": "1.41.0",
            "revision": "",
            "enabled": False,
            "status": 4,
            "progress": 0,
        },
        {
            "package": "datasync-center",
            "id": 512,
            "name": "DataSync Center",
            "version": "1.2.0.r226",
            "revision": "",
            "enabled": True,
            "status": 4,
            "progress": 0,
        },
    ],
}

# Apps with an update: here "version" is the new version, and "revision" the
# release notes as JSON text, newest first.
APP_UPDATES: dict[str, Any] = {
    "success": True,
    "type": "update",
    "total": 1,
    "update": 1,
    "items": [
        {
            "package": "docker-ce",
            "id": 1234,
            "name": "Docker Engine",
            "version": "27.0.1",
            "installed-version": "26.1.0",
            "revision": (
                '[ { "version": "27.0.1", "descript": "Fixed container restarts." },'
                ' { "version": "26.1.0", "descript": "Updated Docker." } ]'
            ),
            "enabled": True,
            "status": 3,
            "progress": 0,
        }
    ],
}

INTERNAL_BACKUPS: dict[str, Any] = {
    "success": True,
    "tasks": [
        {
            "id": 1,
            "name": "Photos",
            "last_time": {"year": 2026, "month": 12, "day": 7, "hour": 2, "minute": 0},
            "next_time": {"year": 2026, "month": 12, "day": 8, "hour": 2, "minute": 0},
            "status": 0,
            "fail_code": 0,
            "progress": {"total": 0, "done": 0},
        }
    ],
}

REMOTE_SYNC: dict[str, Any] = {
    "success": True,
    "total": 1,
    "data": [
        {
            "task_name": "Offsite",
            "last_active_date_in_second": EPOCH - 3600,
            "next_active_date_in_second": EPOCH + 82800,
            "status": "Backup finished",
            "pid": 0,
            "percent": 100,
        }
    ],
}

# No USB drive: ADM answers with an error code.
USB_BACKUPS: dict[str, Any] = {"success": False, "error_code": 5005}

# DataSync Center's connections (one per cloud account), with the fields
# its page in ADM reads. The account names are made up.
DATASYNC: dict[str, Any] = {
    "success": True,
    "list": [
        {
            "connection_id": 1,
            "connection_name": "Offsite photos",
            "service_type": "googledrive",
            "user_name": "someone@example.com",
            "status": "scheduled",
            "running": False,
            "has_task_error": False,
            "unsync_files": 0,
            "failed_list": [],
            "schedule_status": {"next_time": EPOCH + 3600, "last_status": "done"},
            "quota": 16_106_127_360,
            "normal": 5_368_709_120,
            "available": True,
            "trans_status": [],
        },
        {
            "connection_id": 2,
            "connection_name": "Dropbox",
            "service_type": "dropbox",
            "user_name": "someone@example.com",
            "status": "auth_failed",
            "running": False,
            "has_task_error": True,
            "unsync_files": 12,
            "failed_list": [{"name": "report.pdf"}],
            "schedule_status": {},
            "quota": -1,
            "normal": 1_073_741_824,
            "available": True,
            "trans_status": [],
        },
    ],
}

FIRMWARE_CHECK: dict[str, Any] = {
    "success": True,
    "version": "5.1.6.RNA1",
    "release_note_link": "https://example.com/adm-5.1.6",
}

UPDATE_STATUS: dict[str, Any] = {"success": True, "phase": 0, "progress": 0}
NONSTOP: dict[str, Any] = {"success": True, "nonstop": "none"}
OK: dict[str, Any] = {"success": True}


@dataclass(slots=True)
class Reply:
    """An answer that is not plain JSON: see ``reply``."""

    kwargs: dict[str, Any]


def reply(**kwargs: Any) -> Reply:
    """Answer with an HTTP status, raw text, an exception or a side effect.

    Takes the keyword arguments of ``AiohttpClientMocker.request``.
    """
    return Reply(kwargs)


# (method, path, query) -> answer. The query only needs to be a subset. A
# path is relative to /portal/apis/, or absolute (an app's own API).
ROUTES: dict[tuple[str, str, str], dict[str, Any]] = {
    ("post", "login.cgi", "act=login"): LOGIN,
    ("get", "login.cgi", "act=logout"): OK,
    ("post", "information/sysinfo.cgi", "act=sys"): SYSINFO,
    ("get", "activityMonitor/act.cgi", "act=list"): ACTIVITY,
    ("post", "settings/hardware.cgi", "act=get&tab=smart_fan&info=temp"): TEMPERATURES,
    ("post", "storageManager/volume.cgi", "act=list"): VOLUMES,
    ("post", "storageManager/volume.cgi", "act=get"): VOLUME_1,
    ("post", "storageManager/disk_smart.cgi", "act=list"): DISKS,
    ("get", "storageManager/disk_smart.cgi", "act=smart"): NVME_SMART,
    ("post", "settings/network.cgi", "act=get&tab=Iflist"): IFLIST,
    ("post", "settings/network.cgi", "act=get&tab=Ethernet&SectName=Lan1"): ETHERNET[
        "Lan1"
    ],
    ("post", "settings/network.cgi", "act=get&tab=Ethernet&SectName=Lan2"): ETHERNET[
        "Lan2"
    ],
    ("post", "external/extups.cgi", "act=get"): UPS,
    ("post", "appCentral/appcentral.cgi", "act=list-installed"): APPS,
    ("post", "appCentral/appcentral.cgi", "act=list-update"): APP_UPDATES,
    ("post", "appCentral/appcentral.cgi", "act=enable"): OK,
    ("post", "appCentral/appcentral.cgi", "act=disable"): OK,
    ("post", "appCentral/appcentral.cgi", "act=install"): OK,
    ("get", "backupRestore/internalbackup.cgi", "act=list"): INTERNAL_BACKUPS,
    ("get", "backupRestore/rsyncclient.cgi", "act=get_task_list"): REMOTE_SYNC,
    ("get", "backupRestore/extbackup.cgi", "act=get_extbk_task_list"): USB_BACKUPS,
    (
        "post",
        "/apps/datasync-center/datasync_center.cgi",
        "act=list_connection_status",
    ): DATASYNC,
    (
        "get",
        "settings/firmwarestatus.cgi",
        "act=get_new_adm_info_from_remote_server",
    ): FIRMWARE_CHECK,
    ("get", "settings/firmwarestatus.cgi", "act=get_updating_status"): UPDATE_STATUS,
    ("get", "settings/firmwareupdate.cgi", "act=update_via_liveupdate"): OK,
    ("post", "admin.cgi", "act=get-nonstop"): NONSTOP,
    ("get", "admin.cgi", "act=restart"): OK,
    ("get", "admin.cgi", "act=shutdown"): OK,
    ("get", "admin.cgi", "act=suspend"): OK,
}


def register_adm(
    mocker: AiohttpClientMocker,
    overrides: Mapping[tuple[str, str, str], Any] | None = None,
    base: str = BASE,
) -> None:
    """Answer every ADM call the integration makes.

    ``overrides`` replaces answers (JSON, or a ``reply``). They are
    registered first, so they win.
    """
    routes = {**ROUTES, **(overrides or {})}
    ordered = [key for key in routes if overrides and key in overrides]
    ordered += [key for key in routes if key not in ordered]
    origin = base.removesuffix("/portal/apis")
    for method, path, query in ordered:
        answer = routes[(method, path, query)]
        url = (
            f"{origin}{path}?{query}"
            if path.startswith("/")
            else f"{base}/{path}?{query}"
        )
        if isinstance(answer, Reply):
            mocker.request(method, url, **answer.kwargs)
        else:
            mocker.request(method, url, json=copy.deepcopy(answer))


def calls(mocker: AiohttpClientMocker, path: str, act: str | None = None) -> list:
    """The requests made to one API (and action)."""
    found = []
    for method, url, data, _headers in mocker.mock_calls:
        if not str(url.path).endswith(f"/{path.lstrip('/')}"):
            continue
        if act is not None and url.query.get("act") != act:
            continue
        found.append((method, url, data))
    return found


def no_secrets(text: str) -> bool:
    """Whether text is free of the session id and passport."""
    return not re.search(f"{SID}|{PASSPORT}", text)
