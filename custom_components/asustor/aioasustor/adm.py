"""ADM web API data source for an ASUSTOR NAS.

ADM serves the API behind its web interface under
``/portal/apis/<module>/<name>.cgi``. Every call names an action (``act``)
and carries the session id (``sid``) in the query string; other parameters go
in a form-encoded body. The answer is JSON with a ``success`` flag and, on
failure, a numeric ``error_code``. Apps with a page in ADM, such as DataSync
Center, serve their own API the same way under ``/apps/<app>/``.

The endpoints, fields and units here were worked out from the JavaScript ADM
serves to browsers for its own web interface. Units marked "inferred" follow
from how that interface displays a value.

As in the SNMP module, network I/O (``AsustorAdmClient``) is kept apart from
parsing (the ``parse_*`` functions), so the parsers can be tested with plain
dictionaries.
"""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable, Iterator, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import UTC, datetime, timedelta
from http import HTTPStatus
import ipaddress
import json
import logging
import re
from time import monotonic
from typing import Any

import aiohttp
from yarl import URL

from .convert import (
    as_bool,
    as_float,
    as_int,
    as_known,
    as_list,
    as_str,
    disk_key,
    first_number,
    slugify_key,
    volume_key,
)
from .discovery import normalize_mac
from .exceptions import (
    AsustorAuthenticationError,
    AsustorBusyError,
    AsustorConnectionError,
    AsustorError,
    AsustorPermissionError,
    AsustorResponseError,
    AsustorTimeoutError,
    AsustorTwoFactorInvalidError,
    AsustorTwoFactorRequiredError,
)
from .models import (
    App,
    BackupJob,
    Disk,
    Firmware,
    NetworkInterface,
    Resources,
    SourceData,
    SyncConnection,
    SystemInfo,
    Ups,
    Volume,
    normalize_state,
)
from .nas import fill_missing

_LOGGER = logging.getLogger(__name__)

DEFAULT_TIMEOUT = 20.0
# ADM's web server closes a connection after about 5 seconds without a
# request and does not announce it. A request that goes out on such a
# connection just as it closes fails at once without reaching ADM; reads are
# sent again on a new connection, up to this many times.
STALE_CONNECTION_RETRIES = 2
# Asking ASUSTOR's server for a new ADM makes the NAS wait for that server.
FIRMWARE_CHECK_TIMEOUT = 45.0
FIRMWARE_CHECK_SERVER_TIMEOUT = 30

# Apps, backup jobs and port details change rarely; read them every 5 min.
SLOW_INTERVAL = 300.0
# How often the NAS asks ASUSTOR whether a newer ADM exists, and how soon to
# try again when that check fails.
FIRMWARE_CHECK_INTERVAL = 6 * 3600.0
FIRMWARE_RETRY_INTERVAL = 1800.0

ERROR_SESSION_EXPIRED = 5000
ERROR_SESSION_KICKED = 5053
ERROR_UNKNOWN_ACTION = 5301  # this ADM version does not have the "act"
ERROR_TWO_STEP_REQUIRED = 5034
ERROR_TWO_STEP_WRONG = 6200
# Outside login, these mean "this account may not do that".
PERMISSION_ERRORS = frozenset({5001, 5025, 5042})
# The firmware check answers these when ADM is already the newest.
FIRMWARE_CURRENT = frozenset({6209, 6215})

_LOGIN_ERRORS = {
    1002: "The account is disabled",
    1003: "The account has expired",
    5620: "The password has expired; change it in ADM",
    5621: "ADM requires a new password for this account; change it in ADM",
}

# ADM's own interface sends this header; some firmware checks for it.
_HEADERS = {"X-Requested-With": "XMLHttpRequest"}
_SECRETS = re.compile(r"((?:sid|passport|password|verifycode)=)[^&\s'\"]+", re.I)

# Volume states during which ADM reports progress in "rate".
VOLUME_PROGRESS_STATES = {
    "appending",
    "checking",
    "fsexpanding",
    "fsiniting",
    "migrating",
    "rebuilding",
    "recovering",
    "reshaping",
    "resyncing",
}
# App Central reports an app's status as a word or as one of these numbers.
APP_STATUS_CODES = {
    1: "queue",
    2: "install",
    3: "update",
    4: "installed",
    5: "downloading",
    6: "installing",
    8: "removing",
    9: "switching",
}
APP_BUSY_STATES = {"queue", "downloading", "installing", "removing", "switching"}
# Home Assistant shows at most this many characters of release notes.
RELEASE_SUMMARY_LENGTH = 255

# Enclosures ("boxname") whose drives Storage Manager names in its own way:
# NAS models that only take M.2 drives, expansion units and M.2 cards.
M2_ONLY_MODELS = re.compile(r"AS6706F|AS6712F|AS6806F|AS6812F|AS8106F|AS8112F")
USB_EXPANSION_UNITS = re.compile(r"(?:AS6004U|AS5004U)(?:-[1-6])?")
SAS_EXPANSION_UNITS = re.compile(r"OneStor SP-3212|AX7012R")
M2_CARDS = re.compile(r"AS-T10G3(?:-[12])?")
# NVMe drives count data written in units of 1000 sectors of 512 bytes.
NVME_DATA_UNIT = 512_000

# Internal backup job states (numbers) and what they mean.
INTERNAL_BACKUP_STATES = {
    0: "finished",
    1: "failed",
    2: "never_run",
    4: "running",
    5: "aborted",
}
# Internal backup "failed" with this code is only a warning.
BACKUP_WARNING_CODE = 5612

# DataSync Center, an ASUSTOR app, syncs folders with cloud services. Its
# page in ADM polls this API every second; this client asks once a poll.
DATASYNC_CENTER = "datasync-center"
DATASYNC_CENTER_API = "/apps/datasync-center/datasync_center.cgi"


def _describe(err: BaseException) -> str:
    """Explain a client error without leaking the session id or passport."""
    if isinstance(err, aiohttp.ClientResponseError):
        return f"HTTP {err.status}"
    if isinstance(err, aiohttp.ClientConnectorCertificateError):
        return "the TLS certificate was not accepted"
    text = str(err) or type(err).__name__
    return _SECRETS.sub(r"\1***", text)


class _SessionExpiredError(AsustorAuthenticationError):
    """ADM ended the session (timed out, or another login replaced it)."""


@dataclass(slots=True, frozen=True)
class LoginInfo:
    """What ADM says about the NAS and the account when logging in."""

    account: str | None
    is_admin: bool
    serial: str | None = None
    model: str | None = None
    hostname: str | None = None
    adm_version: str | None = None
    mac: str | None = None
    can_suspend: bool | None = None
    can_wake_on_lan: bool | None = None
    passport: str | None = None


@dataclass(slots=True, frozen=True)
class PortDetails:
    """Per-port details that only the port's own settings page shows."""

    mac: str | None
    ipv6: str | None


@dataclass(slots=True, frozen=True)
class NvmeHealth:
    """What an NVMe drive's S.M.A.R.T. log adds to the drive list."""

    life_left: int | None
    written_gb: float | None
    critical_warning: int | None


class AsustorAdmClient:
    """Reads and controls a NAS through ADM's web API.

    Most of the API needs an account in the administrators group. Accounts
    with 2-step verification work too: after one login with a code, ADM hands
    out a "passport" that logs in again without a code. Keep it (see
    ``on_passport``) and pass it back next time.
    """

    def __init__(
        self,
        session: aiohttp.ClientSession,
        host: str,
        *,
        username: str,
        password: str | None = None,
        passport: str | None = None,
        port: int = 8001,
        use_ssl: bool = True,
        timeout: float = DEFAULT_TIMEOUT,
        language: str = "en",
    ) -> None:
        """Set up the client; nothing is sent until the first call."""
        self._session = session
        self.host = host
        self._base = URL.build(
            scheme="https" if use_ssl else "http", host=host, port=port
        )
        self._username = username
        self._password = password
        self.passport = passport
        self._timeout = timeout
        self._language = language
        self._sid: str | None = None
        self._login_lock = asyncio.Lock()
        self.login_info: LoginInfo | None = None
        # Called with the new passport (None when it stopped working).
        self.on_passport: Callable[[str | None], None] | None = None

        self._next_slow = 0.0
        self._next_firmware_check = 0.0
        self._apps: dict[str, App] | None = None
        self._apps_stale = False
        self._backups: dict[str, BackupJob] | None = None
        self._sync_connections: dict[str, SyncConnection] | None = None
        self._ports: dict[str, PortDetails] = {}
        self._nvme_health: dict[str, NvmeHealth] = {}  # by ADM drive id
        self._file_systems: dict[str, str] = {}
        self._firmware = Firmware()
        self._clock_offset: timedelta | None = None

    # ------------------------------------------------------------ transport

    async def _send(
        self,
        method: str,
        path: str,
        params: Mapping[str, str],
        data: Mapping[str, str] | None = None,
        time_limit: float | None = None,
        *,
        resend: bool = True,
    ) -> dict[str, Any]:
        """Send one request and return the decoded JSON object.

        ``path`` is relative to ``/portal/apis/``, or absolute for an app's
        own API. ``resend`` allows sending it again when the connection turns
        out to be closed; turn it off for actions, which must never run twice.
        """
        if not path.startswith("/"):
            path = f"/portal/apis/{path}"
        url = self._base.with_path(path).with_query(params)
        attempts = 1 + (STALE_CONNECTION_RETRIES if resend else 0)
        for attempt in range(1, attempts + 1):
            try:
                async with (
                    asyncio.timeout(time_limit or self._timeout),
                    self._session.request(
                        method,
                        url,
                        data=data,
                        headers=_HEADERS,
                        allow_redirects=False,
                    ) as response,
                ):
                    status = response.status
                    body = await response.read()
                break
            except (
                aiohttp.ServerDisconnectedError,
                aiohttp.ClientConnectionResetError,
            ) as err:
                if attempt == attempts:
                    raise AsustorConnectionError(
                        f"Cannot reach ADM on {self.host}: {_describe(err)}"
                    ) from err
                _LOGGER.debug("ADM closed the connection (%s); sending again", err)
            except TimeoutError as err:
                raise AsustorTimeoutError(
                    f"ADM on {self.host} did not answer in time"
                ) from err
            except aiohttp.ClientError as err:
                raise AsustorConnectionError(
                    f"Cannot reach ADM on {self.host}: {_describe(err)}"
                ) from err
        if status == HTTPStatus.FORBIDDEN:
            raise AsustorConnectionError(
                "ADM refused the request (HTTP 403). ADM Defender may have "
                "blocked this address after failed logins"
            )
        if status != HTTPStatus.OK:
            raise AsustorConnectionError(f"ADM answered HTTP {status}")
        try:
            payload = json.loads(body)
        except ValueError as err:
            raise AsustorConnectionError(
                "ADM did not answer with JSON; check the port and HTTPS setting"
            ) from err
        if not isinstance(payload, dict):
            raise AsustorConnectionError("ADM answered with unexpected JSON")
        return payload

    @staticmethod
    def _check(payload: dict[str, Any], what: str) -> dict[str, Any]:
        """Return a successful answer, or raise the error it reports."""
        if as_bool(payload.get("success")):
            return payload
        code = as_int(payload.get("error_code"))
        if code in (ERROR_SESSION_EXPIRED, ERROR_SESSION_KICKED):
            raise _SessionExpiredError(f"ADM ended the session (error {code})")
        if code in PERMISSION_ERRORS:
            raise AsustorPermissionError(
                f"The account may not use {what} (ADM error {code})"
            )
        raise AsustorResponseError(f"ADM error {code} for {what}", code)

    async def _call(
        self,
        path: str,
        act: str,
        *,
        method: str = "POST",
        query: Mapping[str, str] | None = None,
        data: Mapping[str, str] | None = None,
        time_limit: float | None = None,
        resend: bool = True,
    ) -> dict[str, Any]:
        """Call the API, logging in again once if the session has expired.

        Pass ``resend=False`` for actions (see ``_send``).
        """
        what = f"{path} ({act})"

        async def once(sid: str) -> dict[str, Any]:
            params = {"act": act, **(query or {}), "sid": sid}
            payload = await self._send(
                method, path, params, data, time_limit, resend=resend
            )
            return self._check(payload, what)

        sid = await self._session_id()
        try:
            return await once(sid)
        except _SessionExpiredError:
            _LOGGER.debug("ADM session expired; logging in again")
            if self._sid == sid:
                self._sid = None
        try:
            return await once(await self._session_id())
        except _SessionExpiredError as err:
            raise AsustorAuthenticationError(
                "ADM ended the session again right after logging in"
            ) from err

    async def _optional(
        self, what: str, call: Awaitable[dict[str, Any]]
    ) -> dict[str, Any] | None:
        """Await a call whose failure only costs one part of the readings."""
        try:
            return await call
        except AsustorAuthenticationError:
            raise
        except AsustorError as err:
            _LOGGER.debug("Could not read %s from ADM: %s", what, err)
            return None

    # -------------------------------------------------------------- session

    async def _session_id(self) -> str:
        sid = self._sid
        if sid is None:
            async with self._login_lock:
                sid = self._sid
                if sid is None:
                    sid = await self._login(None)
        return sid

    async def async_login(self, otp: str | None = None) -> LoginInfo:
        """Log in, with a 2-step verification code if ADM asked for one.

        Raises AsustorTwoFactorRequiredError when a code is needed, and
        AsustorTwoFactorInvalidError when the code given was not accepted.
        """
        async with self._login_lock:
            self._sid = None
            await self._login(otp)
        if self.login_info is None:  # pragma: no cover - set by _login
            raise AsustorResponseError("Login did not return account details")
        return self.login_info

    async def _login(self, otp: str | None) -> str:
        if self.passport and otp is None:
            try:
                return await self._login_with(
                    {
                        "account": self._username,
                        "passport": self.passport,
                        "two-step-auth": "false",
                    }
                )
            except AsustorAuthenticationError as err:
                if not self._password:
                    raise
                _LOGGER.debug("ADM did not take the saved passport: %s", err)
                self._set_passport(None)
        if not self._password:
            raise AsustorAuthenticationError("No password to log in with")
        form = {
            "account": self._username,
            "password": self._password,
            "two-step-auth": "true",
            "stay": "yes",
        }
        if otp:
            form["verifycode"] = otp
        return await self._login_with(form)

    async def _login_with(self, form: Mapping[str, str]) -> str:
        payload = await self._send("POST", "login.cgi", {"act": "login"}, form)
        if not as_bool(payload.get("success")):
            raise login_error(as_int(payload.get("error_code")))
        sid = as_str(payload.get("sid"))
        if sid is None:
            raise AsustorResponseError("ADM accepted the login but sent no session")
        info = parse_login(payload)
        if not info.is_admin:
            await self._logout(sid)
            raise AsustorPermissionError(
                "The account must be in ADM's administrators group"
            )
        self._sid = sid
        self.login_info = info
        if info.passport and info.passport != self.passport:
            self._set_passport(info.passport)
        return sid

    def _set_passport(self, passport: str | None) -> None:
        self.passport = passport
        if self.on_passport is not None:
            self.on_passport(passport)

    async def async_logout(self) -> None:
        """End the session.

        Skipped while a passport is in use: ADM may tie the passport to the
        session, and losing it would force a new 2-step code.
        """
        sid, self._sid = self._sid, None
        if sid is not None and not self.passport:
            await self._logout(sid)

    async def _logout(self, sid: str) -> None:
        try:
            await self._send("GET", "login.cgi", {"act": "logout", "sid": sid})
        except AsustorError as err:
            _LOGGER.debug("Logging out of ADM failed: %s", err)

    # ----------------------------------------------------------------- reads

    async def async_identify(self) -> SystemInfo:
        """Serial number, model and name of the NAS, for setting it up."""
        payload = await self._call("information/sysinfo.cgi", "sys")
        system, _, _ = parse_sysinfo(payload, datetime.now(UTC))
        self._add_login_info(system)
        if not system.serial:
            raise AsustorResponseError("ADM did not report a serial number")
        return system

    def _add_login_info(self, system: SystemInfo) -> None:
        info = self.login_info
        if info is None:
            return
        system.serial = system.serial or info.serial or ""
        system.model = system.model or info.model
        system.hostname = info.hostname or system.hostname
        system.adm_version = system.adm_version or info.adm_version
        system.mac = info.mac
        system.can_suspend = info.can_suspend
        system.can_wake_on_lan = info.can_wake_on_lan

    async def async_fetch(self) -> SourceData:
        """Read everything this source knows about the NAS."""
        now = datetime.now(UTC)
        # System information first, on its own: if ADM has ended the session,
        # only this call logs in again. Every parallel read would otherwise
        # try to, and with a changed password each failed login counts
        # toward ADM Defender blocking Home Assistant's address.
        sysinfo = await self._call("information/sysinfo.cgi", "sys")
        requests: dict[str, Awaitable[dict[str, Any]]] = {
            "activity": self._call("activityMonitor/act.cgi", "list", method="GET"),
            "temperatures": self._call(
                "settings/hardware.cgi",
                "get",
                query={"tab": "smart_fan", "info": "temp"},
            ),
            "volumes": self._call("storageManager/volume.cgi", "list"),
            "drives": self._call("storageManager/disk_smart.cgi", "list"),
            "ports": self._call("settings/network.cgi", "get", query={"tab": "Iflist"}),
            "UPS": self._call("external/extups.cgi", "get"),
        }
        results = await asyncio.gather(*requests.values(), return_exceptions=True)
        answers: dict[str, dict[str, Any] | None] = {}
        for what, result in zip(requests, results, strict=True):
            if isinstance(result, AsustorAuthenticationError):
                raise result
            if isinstance(result, AsustorError):
                _LOGGER.debug("Could not read %s from ADM: %s", what, result)
                answers[what] = None
            elif isinstance(result, BaseException):
                raise result
            else:
                answers[what] = result

        system, resources, offset = parse_sysinfo(sysinfo, now)
        if offset is not None:
            self._clock_offset = offset
        self._add_login_info(system)
        if not system.serial:
            raise AsustorResponseError("ADM did not report a serial number")

        if (activity := answers["activity"]) is not None:
            resources = fill_missing(parse_activity(activity), resources)
        if (temperatures := answers["temperatures"]) is not None:
            resources = fill_missing(resources, parse_temperatures(temperatures))

        slow_due = monotonic() >= self._next_slow
        volumes = None
        if (volume_list := answers["volumes"]) is not None:
            volumes = parse_volumes(volume_list)
            await self._add_volume_details(volume_list, volumes)

        disks = None
        if (drive_list := answers["drives"]) is not None:
            disks = parse_disks(drive_list)
            await self._add_drive_health(drive_list, disks, refresh=slow_due)

        interfaces = None
        if (port_list := answers["ports"]) is not None:
            await self._learn_ports(port_list, refresh=slow_due)
            rates = parse_net_rates(activity) if activity else {}
            interfaces = parse_ports(port_list, self._ports, rates)

        ups_answer = answers["UPS"]
        await self._refresh_slow(system)
        await self._refresh_sync_connections()

        return SourceData(
            system=system,
            resources=resources,
            disks=disks,
            volumes=volumes,
            interfaces=interfaces,
            ups=parse_ups(ups_answer) if ups_answer is not None else None,
            ups_supported=ups_answer is not None,
            apps=dict(self._apps) if self._apps is not None else None,
            backups=dict(self._backups) if self._backups is not None else None,
            sync_connections=(
                dict(self._sync_connections)
                if self._sync_connections is not None
                else None
            ),
            firmware=replace(self._firmware),
        )

    async def _add_volume_details(
        self, payload: Mapping[str, Any], volumes: dict[str, Volume]
    ) -> None:
        """Add file system and progress, which only the per-volume call has."""
        for item in _items(payload, "volumes"):
            vid = as_int(item.get("vid"))
            key = volume_key(vid)
            if vid is None or key is None or key not in volumes:
                continue
            volume = volumes[key]
            busy = normalize_state(volume.status) in VOLUME_PROGRESS_STATES
            if key in self._file_systems and not busy:
                volume.file_system = self._file_systems[key]
                continue
            details = await self._optional(
                f"volume {vid}",
                self._call("storageManager/volume.cgi", "get", data={"vid": str(vid)}),
            )
            if details is None:
                volume.file_system = self._file_systems.get(key)
                continue
            apply_volume_details(volume, details)
            if volume.file_system:
                self._file_systems[key] = volume.file_system

    async def _add_drive_health(
        self, payload: Mapping[str, Any], disks: dict[str, Disk], *, refresh: bool
    ) -> None:
        """Add the wear, data written and warnings of NVMe drives.

        Only each drive's S.M.A.R.T. log has them, and they change slowly,
        so the logs are read now and then. Only NVMe drives are asked:
        reading S.M.A.R.T. can wake a hard disk that has spun down.
        """
        drives = {
            did: disks[key]
            for key, _, item in drive_entries(payload)
            if key in disks
            and as_bool(item.get("nvme"))
            and (did := as_str(item.get("did"))) is not None
        }
        if refresh:
            known, self._nvme_health = self._nvme_health, {}
            for did in drives:
                log = await self._optional(
                    f"the S.M.A.R.T. log of drive {did}",
                    self._call(
                        "storageManager/disk_smart.cgi",
                        "smart",
                        method="GET",
                        query={"did": did},
                    ),
                )
                health = parse_nvme_health(log) if log is not None else known.get(did)
                if health is not None:
                    self._nvme_health[did] = health
        for did, disk in drives.items():
            if (health := self._nvme_health.get(did)) is not None:
                apply_nvme_health(disk, health)

    async def _learn_ports(self, payload: Mapping[str, Any], *, refresh: bool) -> None:
        """Read each port's MAC address (needed to key it) once, then rarely."""
        for item in _items(payload, "IfList"):
            name = as_str(item.get("Name"))
            if name is None or (name in self._ports and not refresh):
                continue
            details = await self._optional(
                f"port {name}",
                self._call(
                    "settings/network.cgi",
                    "get",
                    query={"tab": "Ethernet", "SectName": name},
                ),
            )
            if details is not None:
                self._ports[name] = parse_port_details(details)

    async def _refresh_slow(self, system: SystemInfo) -> None:
        """Apps, backup jobs and firmware: read now and then, not every poll."""
        clock = monotonic()
        due = clock >= self._next_slow
        if due or self._apps_stale or _apps_busy(self._apps):
            await self._refresh_apps()
        if due or _backups_running(self._backups):
            await self._refresh_backups()
        if self._firmware.updating:
            await self._refresh_firmware_progress()
        self._firmware.installed_version = system.adm_version
        if clock >= self._next_firmware_check:
            await self._check_for_firmware(system.adm_version, clock)
        if self._firmware.latest_version and system.adm_version:
            system.latest_adm_version = self._firmware.latest_version
            system.update_available = (
                self._firmware.latest_version != system.adm_version
            )
        if due:
            self._next_slow = clock + SLOW_INTERVAL

    async def _refresh_apps(self) -> None:
        """Read the installed apps, and the new versions of those with one.

        The installed list gives each app's own version and flags those with
        an update; only the update list says which version is new.
        """
        payload = await self._optional("installed apps", self._list_apps("installed"))
        if payload is None:
            return
        apps = parse_apps(payload)
        flagged = (as_int(payload.get("update")) or 0) > 0
        if flagged or any(app.status == "update" for app in apps.values()):
            updates = await self._optional("app updates", self._list_apps("update"))
            if updates is not None:
                apply_app_updates(apps, updates)
        self._apps = apps
        self._apps_stale = False

    def _list_apps(self, which: str) -> Awaitable[dict[str, Any]]:
        """App Central's list of installed apps, or of apps with an update."""
        return self._call(
            "appCentral/appcentral.cgi",
            f"list-{which}",
            data={
                "includeBeta": "1",
                "page": "1",
                "start": "0",
                "limit": "500",
                "category": "-1",
                "keyword": "",
                "sort": "name",
                "language": self._language,
            },
        )

    async def _refresh_backups(self) -> None:
        sources: tuple[
            tuple[str, str, str, Callable[..., dict[str, BackupJob]]], ...
        ] = (
            ("internal", "internalbackup.cgi", "list", self._parse_internal),
            ("rsync", "rsyncclient.cgi", "get_task_list", parse_remote_sync_jobs),
            ("external", "extbackup.cgi", "get_extbk_task_list", parse_usb_jobs),
        )
        query = {
            "list": {
                "properties": "name,last_time,next_time,status,fail_code,progress",
                "page": "1",
                "start": "0",
                "limit": "100",
            }
        }
        jobs: dict[str, BackupJob] = {}
        answered = False
        for kind, cgi, act, parse in sources:
            payload = await self._optional(
                f"{kind} backup jobs",
                self._call(
                    f"backupRestore/{cgi}", act, method="GET", query=query.get(act)
                ),
            )
            if payload is None:
                continue
            answered = True
            jobs.update(parse(payload))
        if answered:
            self._backups = jobs

    async def _refresh_sync_connections(self) -> None:
        """Read DataSync Center's connections while the app is installed and on."""
        app = (self._apps or {}).get(DATASYNC_CENTER)
        if app is None or app.enabled is False:
            self._sync_connections = None
            return
        payload = await self._optional(
            "DataSync Center",
            self._call(DATASYNC_CENTER_API, "list_connection_status"),
        )
        if payload is not None:
            self._sync_connections = parse_sync_connections(payload)

    def _parse_internal(self, payload: Mapping[str, Any]) -> dict[str, BackupJob]:
        return parse_internal_backup_jobs(payload, self._clock_offset)

    async def _refresh_firmware_progress(self) -> None:
        payload = await self._optional(
            "the ADM update status",
            self._call(
                "settings/firmwarestatus.cgi", "get_updating_status", method="GET"
            ),
        )
        if payload is not None:
            updating, progress = parse_update_progress(payload)
            self._firmware.updating = updating
            self._firmware.update_progress = progress

    async def _check_for_firmware(self, installed: str | None, clock: float) -> None:
        """Ask (through the NAS) whether ASUSTOR has a newer ADM."""
        try:
            payload = await self._call(
                "settings/firmwarestatus.cgi",
                "get_new_adm_info_from_remote_server",
                method="GET",
                query={
                    "timeout": str(FIRMWARE_CHECK_SERVER_TIMEOUT),
                    "distinguish_same_from_up_to_date": "true",
                    "lang": self._language,
                },
                time_limit=FIRMWARE_CHECK_TIMEOUT,
            )
        except AsustorResponseError as err:
            if err.code not in FIRMWARE_CURRENT:
                _LOGGER.debug("Checking for a new ADM failed: %s", err)
                self._next_firmware_check = clock + FIRMWARE_RETRY_INTERVAL
                return
            payload = {}
        except AsustorAuthenticationError:
            raise
        except AsustorError as err:
            _LOGGER.debug("Checking for a new ADM failed: %s", err)
            self._next_firmware_check = clock + FIRMWARE_RETRY_INTERVAL
            return
        self._next_firmware_check = clock + FIRMWARE_CHECK_INTERVAL
        self._firmware.latest_version = as_str(payload.get("version")) or installed
        self._firmware.release_url = as_str(payload.get("release_note_link"))

    # --------------------------------------------------------------- actions

    async def _ensure_idle(self) -> None:
        """Refuse to interrupt a volume operation, as ADM's own UI does.

        Older ADM, such as 4.0, cannot tell: its UI restarts and shuts down
        without asking, so this lets the action through there.
        """
        try:
            payload = await self._call("admin.cgi", "get-nonstop")
        except AsustorResponseError as err:
            if err.code != ERROR_UNKNOWN_ACTION:
                raise
            _LOGGER.debug("This ADM cannot tell whether it is busy: %s", err)
            return
        task = as_str(payload.get("nonstop"))
        if task is not None and task.lower() != "none":
            raise AsustorBusyError(f"The NAS is busy ({task})", task)

    async def _power(self, act: str) -> None:
        await self._ensure_idle()
        try:
            await self._call("admin.cgi", act, method="GET", resend=False)
        except AsustorConnectionError as err:
            # The NAS may drop the connection as it goes down.
            _LOGGER.debug("No answer to %s, expected while going down: %s", act, err)
        self._sid = None

    async def async_reboot(self) -> None:
        """Restart the NAS."""
        await self._power("restart")

    async def async_shutdown(self) -> None:
        """Turn the NAS off."""
        await self._power("shutdown")

    async def async_sleep(self) -> None:
        """Put the NAS to sleep (S3); only on models that can."""
        await self._power("suspend")

    async def async_set_app_enabled(self, package: str, enabled: bool) -> None:
        """Start (enable) or stop (disable) an App Central app."""
        await self._call(
            "appCentral/appcentral.cgi",
            "enable" if enabled else "disable",
            data={"name": package},
            resend=False,
        )
        self._apps_stale = True

    async def async_update_app(self, app: App) -> None:
        """Install the newest version of an app from App Central."""
        if not app.store_id:
            raise AsustorResponseError(f"App Central gave {app.name} no store id")
        await self._call(
            "appCentral/appcentral.cgi",
            "install",
            data={
                "id": app.store_id,
                "language": self._language,
                "agreelicense": "true",
                "agreeinfo": "true",
            },
            resend=False,
        )
        self._apps_stale = True

    async def async_update_firmware(self) -> None:
        """Download and install the newest ADM; the NAS restarts afterwards."""
        await self._ensure_idle()
        await self._call(
            "settings/firmwareupdate.cgi",
            "update_via_liveupdate",
            method="GET",
            resend=False,
        )
        self._firmware.updating = True
        self._firmware.update_progress = 0


# ------------------------------------------------------------------ parsing


def login_error(code: int | None) -> AsustorAuthenticationError:
    """The exception for a failed login's error code."""
    if code == ERROR_TWO_STEP_REQUIRED:
        return AsustorTwoFactorRequiredError("ADM asks for a 2-step verification code")
    if code == ERROR_TWO_STEP_WRONG:
        return AsustorTwoFactorInvalidError(
            "ADM did not accept the 2-step verification code"
        )
    message = _LOGIN_ERRORS.get(code or 0)
    if message is None:
        message = f"ADM rejected the user name or password (error {code})"
    return AsustorAuthenticationError(message)


def _items(payload: Mapping[str, Any], key: str) -> list[Mapping[str, Any]]:
    """The dictionaries in a list field, skipping anything else."""
    return [item for item in as_list(payload.get(key)) if isinstance(item, Mapping)]


def _gigabytes(value: float | None, unit: int = 1) -> float | None:
    """Convert a size in ``unit`` bytes to GB (10^9 bytes)."""
    if value is None or value < 0:
        return None
    return round(value * unit / 1e9, 2)


def parse_login(payload: Mapping[str, Any]) -> LoginInfo:
    """Account rights and NAS identity from a successful login."""
    admin = bool(as_bool(payload.get("isadministrators"))) or bool(
        as_bool(payload.get("isAdminGroup"))
    )
    return LoginInfo(
        account=as_str(payload.get("account")),
        is_admin=admin,
        serial=as_str(payload.get("serial")),
        model=as_str(payload.get("model")),
        hostname=as_str(payload.get("hostname")),
        adm_version=as_str(payload.get("version")),
        mac=normalize_mac(as_str(payload.get("hostid")) or "") or None,
        can_suspend=as_bool(payload.get("cansuspend")),
        can_wake_on_lan=as_bool(payload.get("canwol")),
        passport=as_str(payload.get("passport")),
    )


def parse_fans(value: Any) -> dict[str, int]:
    """Fan speeds (RPM) by fan number, counting from 1."""
    return {
        str(number): rpm
        for number, raw in enumerate(as_list(value), start=1)
        if (rpm := as_int(raw)) is not None and rpm >= 0
    }


def _as_utc_parts(value: Mapping[str, Any]) -> datetime | None:
    """Date and time parts (year ... minute) read as if they were UTC."""
    year, month, day, hour, minute = (
        as_int(value.get(key)) for key in ("year", "month", "day", "hour", "minute")
    )
    if year is None or month is None or day is None:
        return None
    if hour is None or minute is None:
        return None
    try:
        return datetime(year, month, day, hour, minute, tzinfo=UTC)
    except ValueError:
        return None


def nas_clock_offset(payload: Mapping[str, Any]) -> timedelta | None:
    """How far the NAS's local clock is ahead of UTC, to 15 minutes.

    System information has the time both as a Unix timestamp and as local
    date parts. Some job times are local, and need this to become UTC.
    """
    epoch = as_float(payload.get("time"))
    local = _as_utc_parts(payload)
    if epoch is None or local is None:
        return None
    try:
        offset = local - datetime.fromtimestamp(epoch, UTC)
    except OverflowError, OSError, ValueError:
        return None
    quarters = round(offset.total_seconds() / 900)
    return timedelta(minutes=15 * quarters)


def parse_sysinfo(
    payload: Mapping[str, Any], now: datetime
) -> tuple[SystemInfo, Resources, timedelta | None]:
    """System information: identity, uptime, temperatures, fans."""
    uptime = as_float(payload.get("uptime"))
    memory = as_int(payload.get("mem"))  # MB
    system = SystemInfo(
        serial=as_str(payload.get("serial")) or "",
        model=as_str(payload.get("model")),
        adm_version=as_str(payload.get("os")),
        bios_version=as_str(payload.get("bios")),
        cpu_model=as_str(payload.get("cpu")),
        memory_total_mb=memory,
        boot_time=(
            now - timedelta(seconds=uptime)
            if uptime is not None and uptime >= 0
            else None
        ),
    )
    resources = Resources(
        cpu_temperature=as_float(payload.get("cputemp")),
        system_temperature=as_float(payload.get("systemp")),
        memory_total_mb=memory,
        fans=parse_fans(payload.get("fan_speed")),
    )
    return system, resources, nas_clock_offset(payload)


def parse_activity(payload: Mapping[str, Any]) -> Resources:
    """CPU and memory load from the activity monitor."""
    cores = [
        usage
        for item in _items(payload, "cpus")
        if (usage := as_float(item.get("usage"))) is not None
    ]
    resources = Resources(
        cpu_usage=round(sum(cores) / len(cores), 1) if cores else None,
        cpu_core_usage=cores,
    )
    total = as_float(payload.get("memtotal"))  # KB
    used = as_float(payload.get("memused"))  # KB, without cache and buffers
    if total:
        resources.memory_total_mb = round(total / 1024)
        if used is not None:
            resources.memory_free_mb = round((total - used) / 1024)
    return resources


def parse_net_rates(
    payload: Mapping[str, Any],
) -> dict[str, tuple[float | None, float | None]]:
    """Receive and send rates (bytes/s) by interface name.

    The activity monitor reports KB/s (inferred), counted in 1024 bytes.
    """
    rates: dict[str, tuple[float | None, float | None]] = {}
    for item in _items(payload, "net"):
        name = as_str(item.get("name"))
        if name is None:
            continue
        rx = as_float(item.get("rx"))
        tx = as_float(item.get("tx"))
        rates[name] = (
            None if rx is None else rx * 1024,
            None if tx is None else tx * 1024,
        )
    return rates


def parse_temperatures(payload: Mapping[str, Any]) -> Resources:
    """Readings of the fan control page; each sensor may be absent."""
    return Resources(
        cpu_temperature=as_float(payload.get("cpu_temp")),
        system_temperature=as_float(payload.get("sys_temp")),
        lan_chip_temperature=as_float(payload.get("lan_chip_temp")),
        fans=parse_fans(payload.get("fan_speed")),
    )


def parse_volumes(payload: Mapping[str, Any]) -> dict[str, Volume]:
    """Volumes from Storage Manager. Sizes arrive in bytes."""
    volumes: dict[str, Volume] = {}
    for item in _items(payload, "volumes"):
        vid = as_int(item.get("vid"))
        key = volume_key(vid)
        if vid is None or key is None:
            continue
        capacity = as_float(item.get("capacity"))
        used = as_float(item.get("used"))
        volumes[key] = Volume(
            key=key,
            name=f"Volume {vid}",
            raid_level=as_str(item.get("level")),
            status=as_str(item.get("state")),
            total_gb=_gigabytes(capacity),
            free_gb=(
                _gigabytes(capacity - used)
                if capacity is not None and used is not None
                else None
            ),
        )
    return volumes


def apply_volume_details(volume: Volume, payload: Mapping[str, Any]) -> None:
    """Add the file system and any running operation's progress."""
    if file_system := as_str(payload.get("fstype")):
        volume.file_system = file_system
    rate = as_float(payload.get("rate"))
    busy = normalize_state(volume.status) in VOLUME_PROGRESS_STATES
    volume.sync_progress = rate if busy and rate is not None else None


def disk_label(item: Mapping[str, Any], card_ports: Sequence[str] = ()) -> str | None:
    """The name ADM's Storage Manager gives a drive, such as 'Disk 1' or 'M.2-1'.

    It depends on the enclosure the drive is in ("boxname"): the NAS itself,
    an expansion unit or an M.2 card. ``card_ports`` lists the ports of the
    M.2 cards that hold drives, in order; ADM numbers the cards when there
    is more than one.
    """
    slot = as_str(item.get("slot")) or as_str(item.get("did"))
    if slot is None:
        return None
    box = as_str(item.get("boxname")) or ""
    unit = as_str(item.get("dispname")) or box
    if unit == "M.2" or M2_ONLY_MODELS.fullmatch(box):
        return f"M.2-{slot}"
    if USB_EXPANSION_UNITS.fullmatch(box):
        port = as_str(item.get("port"))
        return f"Disk {slot} ({unit}-{port})" if port else f"Disk {slot} ({unit})"
    if SAS_EXPANSION_UNITS.fullmatch(box):
        return f"Disk {slot} ({unit})"
    if M2_CARDS.fullmatch(box):
        port = as_str(item.get("port"))
        if len(card_ports) > 1 and port in card_ports:
            box = f"{box}-{card_ports.index(port) + 1}"
        return f"{box}-{slot}"
    if as_str(item.get("type")) == "M.2":  # an all-M.2 model newer than the list
        return f"M.2-{slot}"
    return f"Disk {slot}"


def drive_entries(
    payload: Mapping[str, Any],
) -> Iterator[tuple[str, str, Mapping[str, Any]]]:
    """Key, name and entry of each drive in Storage Manager's list."""
    items = _items(payload, "disks")
    card_ports: list[str] = []
    for item in items:
        port = as_str(item.get("port"))
        box = as_str(item.get("boxname")) or ""
        if port is not None and M2_CARDS.fullmatch(box) and port not in card_ports:
            card_ports.append(port)
    keys: set[str] = set()
    for item in items:
        bay = disk_label(item, card_ports)
        key = disk_key(bay)
        if bay is None or key is None:
            continue
        if key in keys:  # never let one drive hide another
            key = f"{key}_{slugify_key(as_str(item.get('did')) or str(len(keys)))}"
        keys.add(key)
        yield key, bay, item


def parse_disks(payload: Mapping[str, Any]) -> dict[str, Disk]:
    """Drives and their health from Storage Manager."""
    disks: dict[str, Disk] = {}
    for key, bay, item in drive_entries(payload):
        temperature = as_float(item.get("temp"))
        if not temperature:  # 0 means "not available"
            temperature = first_number(item.get("temperature")) or None
        life_left = as_int(item.get("lifetime_left"))
        written = as_float(item.get("sector_write"))  # GiB (inferred)
        bad_block = as_str(item.get("badblock"))
        if as_bool(item.get("rotated")):
            kind = "HDD"
        elif as_bool(item.get("nvme")):
            kind = "NVMe SSD"
        else:
            kind = "SSD"
        disks[key] = Disk(
            key=key,
            bay=bay,
            model=as_str(item.get("model")),
            serial=as_str(item.get("serial")),
            firmware=as_str(item.get("fwver")),
            kind=kind,
            status=as_str(item.get("hdd_status")) or as_str(item.get("state")),
            smart_status=as_known(item.get("smart_status")),
            temperature=temperature,
            size_gb=_gigabytes(as_float(item.get("size")), 1024),
            life_left=life_left if life_left is not None and life_left >= 0 else None,
            written_gb=_gigabytes(written, 1024**3),
            error=as_str(item.get("error")),
            bad_blocks=None if bad_block is None else bad_block.lower() == "error",
            number=as_int(item.get("did")),
        )
    return disks


def parse_nvme_health(payload: Mapping[str, Any]) -> NvmeHealth:
    """Wear, data written and warnings from an NVMe drive's S.M.A.R.T. log.

    ADM passes on smartctl's lines as attribute and value: "Percentage Used"
    is "1" or "1%", "Data Units Written" is "8,873,607 [4.54 TB]" and
    "Critical Warning" is "0x00". ADM cuts some other values at the first
    comma, so a count is only taken in the bracketed form (or as "0").
    """
    values = {
        " ".join(attribute.lower().split()): as_str(item.get("value")) or ""
        for item in _items(payload, "infos")
        if (attribute := as_str(item.get("attribute"))) is not None
    }
    used = first_number(values.get("percentage used"))
    written = None
    units = values.get("data units written", "")
    if match := re.fullmatch(r"(\d[\d,]*)\s*\[[^\]]*\]", units):
        written = _gigabytes(int(match.group(1).replace(",", "")), NVME_DATA_UNIT)
    elif units == "0":
        written = 0.0
    warning = values.get("critical warning", "")
    try:
        critical_warning = int(warning, 16 if warning.lower().startswith("0x") else 10)
    except ValueError:
        critical_warning = None
    return NvmeHealth(
        life_left=None if used is None else max(0, 100 - round(used)),
        written_gb=written,
        critical_warning=critical_warning,
    )


def apply_nvme_health(disk: Disk, health: NvmeHealth) -> None:
    """Add what the drive list lacks; ADM's own wear reading comes first."""
    if disk.life_left is None:
        disk.life_left = health.life_left
    if disk.written_gb is None:
        disk.written_gb = health.written_gb
    disk.critical_warning = health.critical_warning


def parse_port_details(payload: Mapping[str, Any]) -> PortDetails:
    """MAC address and first global IPv6 address of one port."""
    mac = normalize_mac(as_str(payload.get("HWaddr")) or "") or None
    ipv6 = None
    for entry in (as_str(payload.get("RealIPv6addrs")) or "").split(","):
        address = entry.strip().split("/")[0]
        if address and not address.lower().startswith("fe80"):
            ipv6 = address
            break
    return PortDetails(mac=mac, ipv6=ipv6)


def parse_link_speed(value: Any) -> int | None:
    """Link speed in Mbit/s from text such as '10000', '1000Mb/s' or '10G'."""
    number = first_number(value)
    if number is None or number <= 0:
        return None
    text = (as_str(value) or "").lower()
    if re.search(r"\d\s*g", text):
        number *= 1000
    return round(number)


def _address(value: Any) -> str | None:
    """An IP address, or None for an empty or unspecified one (0.0.0.0)."""
    text = as_str(value)
    if text is None:
        return None
    try:
        if ipaddress.ip_address(text).is_unspecified:
            return None
    except ValueError:
        return None
    return text


def _port_label(name: str) -> str:
    """'Lan1' -> 'LAN 1'; other names are kept."""
    match = re.fullmatch(r"lan\s*(\d+)", name, re.IGNORECASE)
    return f"LAN {match.group(1)}" if match else name


def _match_rates(
    name: str, rates: Mapping[str, tuple[float | None, float | None]]
) -> tuple[float | None, float | None]:
    """Find a port's rates; the activity monitor may call Lan1 'eth0'."""
    by_name = {slugify_key(key): value for key, value in rates.items()}
    slug = slugify_key(name)
    if slug in by_name:
        return by_name[slug]
    match = re.fullmatch(r"lan_?(\d+)", slug)
    if match and (eth := f"eth{int(match.group(1)) - 1}") in by_name:
        return by_name[eth]
    return None, None


def parse_ports(
    payload: Mapping[str, Any],
    details: Mapping[str, PortDetails],
    rates: Mapping[str, tuple[float | None, float | None]],
) -> dict[str, NetworkInterface]:
    """Network ports, keyed by MAC address like the SNMP source."""
    ports: dict[str, NetworkInterface] = {}
    for item in _items(payload, "IfList"):
        name = as_str(item.get("Name"))
        if name is None:
            continue
        detail = details.get(name)
        if detail is None or detail.mac is None:
            continue
        key = detail.mac.replace(":", "")
        rx_rate, tx_rate = _match_rates(name, rates)
        ports[key] = NetworkInterface(
            key=key,
            name=_port_label(name),
            mac=detail.mac,
            ipv4=_address(item.get("IP")),
            ipv6=detail.ipv6,
            link_up=as_bool(item.get("Link")),
            speed_mbps=parse_link_speed(item.get("RealSpeed")),
            rx_rate=rx_rate,
            tx_rate=tx_rate,
        )
    return ports


def parse_ups(payload: Mapping[str, Any]) -> Ups | None:
    """The UPS as ADM sees it; None when no UPS is reporting.

    The status uses NUT words: OL is on line power, OB on battery.
    """
    words = (as_str(payload.get("status")) or "").upper().split()
    if "OB" not in words and "OL" not in words:
        return None
    on_battery = "OB" in words
    minutes = as_float(payload.get("timeleft"))  # minutes (inferred)
    return Ups(
        manufacturer=as_str(payload.get("Manufacturer")),
        model=as_str(payload.get("modelname")),
        battery_charge=as_int(payload.get("percent")),
        runtime_seconds=round(minutes * 60) if minutes is not None else None,
        status="on_battery" if on_battery else "online",
        on_battery=on_battery,
    )


def parse_apps(payload: Mapping[str, Any]) -> dict[str, App]:
    """App Central apps, from the list of installed apps or of updates.

    In the installed list "version" is the installed version, and the new
    version of an app with an update is unknown until ``apply_app_updates``
    adds it. The update list has "installed-version", and there "version"
    is the new one.
    """
    apps: dict[str, App] = {}
    for item in _items(payload, "items"):
        package = as_str(item.get("package"))
        if package is None:
            continue
        raw_status = item.get("status")
        code = as_int(raw_status)
        status = (
            APP_STATUS_CODES.get(code)
            if code is not None
            else normalize_state(as_str(raw_status))
        )
        version = as_str(item.get("version"))
        installed = as_str(item.get("installed-version"))
        if installed is not None:
            latest = version
        else:
            installed = version
            latest = None if status == "update" else version
        apps[package] = App(
            key=package,
            name=as_str(item.get("name")) or package,
            package=package,
            store_id=as_str(item.get("id")),
            installed_version=installed,
            latest_version=latest,
            enabled=as_bool(item.get("enabled")),
            status=status,
            progress=as_int(item.get("progress")),
            release_summary=release_summary(item.get("revision"), installed),
        )
    return apps


def apply_app_updates(apps: Mapping[str, App], payload: Mapping[str, Any]) -> None:
    """Add the new versions, and what they change, from the update list."""
    for package, update in parse_apps(payload).items():
        if (app := apps.get(package)) is None or update.latest_version is None:
            continue
        app.latest_version = update.latest_version
        app.installed_version = update.installed_version or app.installed_version
        app.release_summary = update.release_summary


def release_summary(notes: Any, installed: str | None) -> str | None:
    """What the versions after ``installed`` change, from App Central's notes.

    App Central sends the notes as JSON text, newest version first:
    '[{"version": "1.2.0.r226", "descript": "Fixed ..."}, ...]'.
    """
    if isinstance(notes, str):
        try:
            notes = json.loads(notes)
        except ValueError:
            return None
    changes: list[tuple[str | None, str]] = []
    for entry in as_list(notes):
        if not isinstance(entry, Mapping):
            continue
        version = as_str(entry.get("version"))
        if installed is not None and version == installed:
            break
        if text := as_str(entry.get("descript")):
            changes.append((version, text))
    if not changes:
        return None
    if len(changes) == 1:
        summary = changes[0][1]
    else:
        summary = "\n".join(
            f"{version}: {text}" if version else text for version, text in changes
        )
    if len(summary) <= RELEASE_SUMMARY_LENGTH:
        return summary
    cut = summary[: RELEASE_SUMMARY_LENGTH - 1]
    if (end := max(cut.rfind(" "), cut.rfind("\n"))) > 0:  # end on a whole word
        cut = cut[:end]
    return cut.rstrip() + "…"


def _local_time(value: Any, offset: timedelta | None) -> datetime | None:
    """A {year, month, day, hour, minute} NAS-local time, as UTC."""
    if not isinstance(value, Mapping) or offset is None:
        return None
    local = _as_utc_parts(value)
    return None if local is None else local - offset


def _epoch(value: Any) -> datetime | None:
    seconds = as_float(value)
    if not seconds or seconds <= 0:
        return None
    try:
        return datetime.fromtimestamp(seconds, UTC)
    except OverflowError, OSError, ValueError:
        return None


def parse_internal_backup_jobs(
    payload: Mapping[str, Any], offset: timedelta | None
) -> dict[str, BackupJob]:
    """Internal backup jobs (one volume or folder to another)."""
    jobs: dict[str, BackupJob] = {}
    for item in _items(payload, "tasks"):
        name = as_str(item.get("name"))
        job_id = as_str(item.get("id")) or (slugify_key(name) if name else None)
        if name is None or job_id is None:
            continue
        code = as_int(item.get("status"))
        status = INTERNAL_BACKUP_STATES.get(code) if code is not None else None
        if status == "failed" and as_int(item.get("fail_code")) == BACKUP_WARNING_CODE:
            status = "warning"
        progress = None
        if isinstance(raw := item.get("progress"), Mapping):
            total = as_float(raw.get("total"))
            done = as_float(raw.get("done"))
            if total and done is not None:
                progress = round(done / total * 100, 1)
        key = f"internal_{slugify_key(job_id)}"
        jobs[key] = BackupJob(
            key=key,
            kind="internal",
            name=name,
            status=status,
            last_run=_local_time(item.get("last_time"), offset),
            next_run=_local_time(item.get("next_time"), offset),
            progress=progress if status == "running" else None,
        )
    return jobs


def _text_status(value: Any) -> str | None:
    """Status words of Remote Sync and USB backup jobs."""
    text = as_str(value)
    if text is None:
        return "never_run"
    lowered = text.lower()
    if lowered.startswith("backing up"):
        return "running"
    if "finish" in lowered:
        return "finished"
    if "abort" in lowered:
        return "aborted"
    if "log" in lowered:
        return "warning"
    return "failed"


def _text_jobs(
    payload: Mapping[str, Any],
    kind: str,
    name_key: str,
    last_key: str,
    next_key: str,
) -> dict[str, BackupJob]:
    jobs: dict[str, BackupJob] = {}
    for item in _items(payload, "data"):
        name = as_str(item.get(name_key))
        if name is None:
            continue
        status = _text_status(item.get("status"))
        key = f"{kind}_{slugify_key(name)}"
        jobs[key] = BackupJob(
            key=key,
            kind=kind,
            name=name,
            status=status,
            last_run=_epoch(item.get(last_key)),
            next_run=_epoch(item.get(next_key)),
            progress=as_float(item.get("percent")) if status == "running" else None,
        )
    return jobs


def parse_remote_sync_jobs(payload: Mapping[str, Any]) -> dict[str, BackupJob]:
    """Remote Sync (rsync to another server) jobs."""
    return _text_jobs(
        payload,
        "rsync",
        "task_name",
        "last_active_date_in_second",
        "next_active_date_in_second",
    )


def parse_usb_jobs(payload: Mapping[str, Any]) -> dict[str, BackupJob]:
    """External (USB drive) backup jobs."""
    return _text_jobs(
        payload,
        "external",
        "name",
        "last_backup_date_in_second",
        "next_backup_date_in_second",
    )


def parse_sync_connections(payload: Mapping[str, Any]) -> dict[str, SyncConnection]:
    """DataSync Center's connections, one per linked cloud account.

    The status words are DataSync Center's own (done, syncing, pause,
    scheduled, auth_failed, ...). A scheduled connection also reports its
    next run (seconds since the epoch, UTC) and how its last run went.
    """
    connections: dict[str, SyncConnection] = {}
    for item in _items(payload, "list"):
        key = as_str(item.get("connection_id"))
        if key is None:
            continue
        status = normalize_state(as_str(item.get("status")))
        schedule = item.get("schedule_status")
        if status != "scheduled" or not isinstance(schedule, Mapping):
            schedule = {}
        failed = item.get("failed_list")
        connections[key] = SyncConnection(
            key=key,
            name=as_str(item.get("connection_name")) or key,
            service=as_str(item.get("service_type")),
            status=status,
            next_sync=_epoch(schedule.get("next_time")),
            last_status=normalize_state(as_str(schedule.get("last_status"))),
            task_error=as_bool(item.get("has_task_error")),
            failed_files=len(failed) if isinstance(failed, list) else None,
            unsynced_files=as_int(item.get("unsync_files")),
        )
    return connections


def parse_update_progress(payload: Mapping[str, Any]) -> tuple[bool, int | None]:
    """Whether ADM is updating itself, and how far along (0-100).

    ADM reports a phase (1-2 transfer, 4/7 and 5 installing, 6 restarting)
    and progress within the phase; this folds them into one percentage.
    """
    phase = as_int(payload.get("phase")) or 0
    if phase <= 0:
        return False, None
    step = max(0, min(100, as_int(payload.get("progress")) or 0))
    if phase in (1, 2):
        return True, step * 40 // 100
    if phase in (4, 7):
        return True, 40 + step * 30 // 100
    if phase == 5:
        return True, 70 + step * 29 // 100
    return True, 99


def _apps_busy(apps: Mapping[str, App] | None) -> bool:
    return bool(apps) and any(
        app.status in APP_BUSY_STATES for app in (apps or {}).values()
    )


def _backups_running(jobs: Mapping[str, BackupJob] | None) -> bool:
    return bool(jobs) and any(job.status == "running" for job in (jobs or {}).values())
