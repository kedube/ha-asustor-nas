"""Tests for the ADM web API client and its parsers."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
import json
from typing import Any
from unittest.mock import MagicMock, patch

import aiohttp
import pytest
from pytest_homeassistant_custom_component.test_util.aiohttp import (
    AiohttpClientMocker,
    AiohttpClientMockResponse,
)

from custom_components.asustor.aioasustor import (
    App,
    AsustorAdmClient,
    AsustorAuthenticationError,
    AsustorBusyError,
    AsustorConnectionError,
    AsustorPermissionError,
    AsustorResponseError,
    AsustorTimeoutError,
    AsustorTwoFactorInvalidError,
    AsustorTwoFactorRequiredError,
    SyncConnection,
    Volume,
    adm as adm_module,
)
from custom_components.asustor.aioasustor.adm import (
    FIRMWARE_RETRY_INTERVAL,
    STALE_CONNECTION_RETRIES,
    NvmeHealth,
    PortDetails,
    apply_app_updates,
    apply_nvme_health,
    apply_volume_details,
    disk_label,
    login_error,
    nas_clock_offset,
    parse_apps,
    parse_disks,
    parse_internal_backup_jobs,
    parse_link_speed,
    parse_nvme_health,
    parse_port_details,
    parse_ports,
    parse_remote_sync_jobs,
    parse_sync_connections,
    parse_update_progress,
    parse_ups,
    parse_usb_jobs,
    parse_volumes,
    release_summary,
)
from tests.payloads import (
    APPS,
    BASE,
    DATASYNC,
    DISKS,
    HOST,
    LOGIN,
    MAC,
    MAC2,
    NOW,
    NVME_SMART,
    PASSPORT,
    ROUTES,
    SERIAL,
    SID,
    SYSINFO,
    UPS,
    calls,
    no_secrets,
    register_adm,
    reply,
)

LOGIN_KEY = ("post", "login.cgi", "act=login")
SYSINFO_KEY = ("post", "information/sysinfo.cgi", "act=sys")
FIRMWARE_KEY = (
    "get",
    "settings/firmwarestatus.cgi",
    "act=get_new_adm_info_from_remote_server",
)
APPS_KEY = ("post", "appCentral/appcentral.cgi", "act=list-installed")
DATASYNC_KEY = (
    "post",
    "/apps/datasync-center/datasync_center.cgi",
    "act=list_connection_status",
)


@pytest.fixture
def mocker() -> AiohttpClientMocker:
    return AiohttpClientMocker()


@pytest.fixture
async def session(mocker: AiohttpClientMocker) -> AsyncIterator[aiohttp.ClientSession]:
    session = mocker.create_session(asyncio.get_running_loop())
    yield session
    await session.close()


def make_client(session: aiohttp.ClientSession, **kwargs: Any) -> AsustorAdmClient:
    kwargs.setdefault("password", "secret")
    return AsustorAdmClient(session, HOST, username="ha", **kwargs)


def answer(payload: Any) -> Any:
    """A side effect that answers with the payload."""

    async def _side_effect(method: str, url: Any, data: Any) -> Any:
        return AiohttpClientMockResponse(method, url, json=payload)

    return _side_effect


def sequence(*payloads: Any) -> Any:
    """A side effect that answers with each payload in turn."""
    remaining = list(payloads)

    async def _side_effect(method: str, url: Any, data: Any) -> Any:
        return AiohttpClientMockResponse(method, url, json=remaining.pop(0))

    return _side_effect


# ------------------------------------------------------------------ login


async def test_login_keeps_identity_and_passport(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    register_adm(mocker)
    client = make_client(session)
    passports: list[str | None] = []
    client.on_passport = passports.append

    info = await client.async_login()

    assert info.is_admin
    assert info.serial == SERIAL
    assert info.mac == MAC
    assert info.hostname == "nas"
    assert info.can_suspend is True
    assert passports == [PASSPORT]
    assert client.passport == PASSPORT
    ((_, url, form),) = calls(mocker, "login.cgi", "login")
    assert form == {
        "account": "ha",
        "password": "secret",
        "two-step-auth": "true",
        "stay": "yes",
    }
    assert "sid" not in url.query


async def test_login_sends_the_code(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    register_adm(mocker)
    await make_client(session).async_login("123456")
    ((_, _, form),) = calls(mocker, "login.cgi", "login")
    assert form["verifycode"] == "123456"


@pytest.mark.parametrize(
    ("payload", "error", "text"),
    [
        ({"success": False, "error_code": 5034}, AsustorTwoFactorRequiredError, "code"),
        ({"success": False, "error_code": 6200}, AsustorTwoFactorInvalidError, "code"),
        ({"success": False, "error_code": 5001}, AsustorAuthenticationError, "5001"),
        (
            {"success": False, "error_code": 1002},
            AsustorAuthenticationError,
            "disabled",
        ),
        ({"success": False, "error_code": 5620}, AsustorAuthenticationError, "expired"),
        ({"success": False}, AsustorAuthenticationError, "None"),
        ({"success": True, "account": "ha"}, AsustorResponseError, "no session"),
    ],
)
async def test_login_errors(
    mocker: AiohttpClientMocker,
    session: aiohttp.ClientSession,
    payload: dict[str, Any],
    error: type[Exception],
    text: str,
) -> None:
    register_adm(mocker, {LOGIN_KEY: reply(side_effect=answer(payload))})
    with pytest.raises(error, match=text) as caught:
        await make_client(session).async_login()
    assert type(caught.value) is error


async def test_login_refuses_non_admins_and_logs_out(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    user = {**LOGIN, "isAdminGroup": False, "isadministrators": False}
    register_adm(mocker, {LOGIN_KEY: reply(side_effect=answer(user))})
    with pytest.raises(AsustorPermissionError):
        await make_client(session).async_login()
    assert calls(mocker, "login.cgi", "logout")


async def test_login_with_passport(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    register_adm(mocker)
    client = make_client(session, passport=PASSPORT)
    await client.async_login()
    ((_, _, form),) = calls(mocker, "login.cgi", "login")
    assert form == {"account": "ha", "passport": PASSPORT, "two-step-auth": "false"}


async def test_stale_passport_falls_back_to_password(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    async def _login(method: str, url: Any, data: Any) -> Any:
        if "passport" in data:
            return AiohttpClientMockResponse(
                method, url, json={"success": False, "error_code": 5001}
            )
        return AiohttpClientMockResponse(method, url, json=LOGIN)

    register_adm(mocker, {LOGIN_KEY: reply(side_effect=_login)})
    client = make_client(session, passport="OLD")
    passports: list[str | None] = []
    client.on_passport = passports.append

    await client.async_login()

    assert passports == [None, PASSPORT]
    assert len(calls(mocker, "login.cgi", "login")) == 2


async def test_stale_passport_without_password(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    register_adm(
        mocker,
        {LOGIN_KEY: reply(side_effect=answer({"success": False, "error_code": 5001}))},
    )
    with pytest.raises(AsustorAuthenticationError):
        await make_client(session, password=None, passport="OLD").async_login()


async def test_no_password_no_passport(session: aiohttp.ClientSession) -> None:
    with pytest.raises(AsustorAuthenticationError, match="No password"):
        await make_client(session, password=None).async_login()


def test_login_error_messages() -> None:
    assert "expired" in str(login_error(1003))
    assert "new password" in str(login_error(5621))
    assert type(login_error(None)) is AsustorAuthenticationError


# -------------------------------------------------------------- transport


@pytest.mark.parametrize(
    ("override", "error", "text"),
    [
        (reply(status=403), AsustorConnectionError, "Defender"),
        (reply(status=500), AsustorConnectionError, "HTTP 500"),
        (reply(text="<html>login</html>"), AsustorConnectionError, "JSON"),
        (reply(text="[1, 2]"), AsustorConnectionError, "unexpected"),
        (reply(exc=TimeoutError()), AsustorTimeoutError, "in time"),
        (
            reply(exc=aiohttp.ClientConnectionError(f"reset sid={SID}&act=sys")),
            AsustorConnectionError,
            "reset",
        ),
        (
            reply(
                exc=aiohttp.ClientResponseError(
                    MagicMock(real_url=f"https://nas/?sid={SID}"), (), status=502
                )
            ),
            AsustorConnectionError,
            "HTTP 502",
        ),
    ],
)
async def test_transport_errors(
    mocker: AiohttpClientMocker,
    session: aiohttp.ClientSession,
    override: Any,
    error: type[Exception],
    text: str,
) -> None:
    register_adm(mocker, {SYSINFO_KEY: override})
    with pytest.raises(error, match=text) as caught:
        await make_client(session).async_identify()
    assert no_secrets(str(caught.value))


async def test_certificate_errors_are_explained(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    err = aiohttp.ClientConnectorCertificateError(MagicMock(), Exception("bad cert"))
    register_adm(mocker, {LOGIN_KEY: reply(exc=err)})
    with pytest.raises(AsustorConnectionError, match="certificate"):
        await make_client(session).async_login()


@pytest.mark.parametrize(
    "closed",
    [aiohttp.ServerDisconnectedError(), aiohttp.ClientConnectionResetError("reset")],
)
async def test_closed_connection_is_tried_again(
    mocker: AiohttpClientMocker,
    session: aiohttp.ClientSession,
    closed: Exception,
) -> None:
    # ADM closes idle connections; a read that hits one goes out again.
    attempts = 0

    async def _closes_once(method: str, url: Any, data: Any) -> Any:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            raise closed
        return AiohttpClientMockResponse(method, url, json=SYSINFO)

    register_adm(mocker, {SYSINFO_KEY: reply(side_effect=_closes_once)})
    system = await make_client(session).async_identify()
    assert system.serial == SERIAL
    assert attempts == 2


async def test_connection_closed_every_time(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    register_adm(mocker, {SYSINFO_KEY: reply(exc=aiohttp.ServerDisconnectedError())})
    with pytest.raises(AsustorConnectionError, match="disconnected"):
        await make_client(session).async_identify()
    assert len(calls(mocker, "sysinfo.cgi", "sys")) == 1 + STALE_CONNECTION_RETRIES


async def test_actions_are_never_sent_twice(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    dropped = reply(exc=aiohttp.ServerDisconnectedError())
    register_adm(
        mocker, {("post", "appCentral/appcentral.cgi", "act=install"): dropped}
    )
    app = App(key="docker-ce", name="Docker Engine", package="docker-ce", store_id="7")
    with pytest.raises(AsustorConnectionError):
        await make_client(session).async_update_app(app)
    assert len(calls(mocker, "appcentral.cgi", "install")) == 1


async def test_expired_session_logs_in_again(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    expired = {"success": False, "error_code": 5000}
    register_adm(mocker, {SYSINFO_KEY: reply(side_effect=sequence(expired, SYSINFO))})
    system = await make_client(session).async_identify()
    assert system.serial == SERIAL
    assert len(calls(mocker, "login.cgi", "login")) == 2


async def test_session_ended_twice(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    kicked = {"success": False, "error_code": 5053}
    register_adm(mocker, {SYSINFO_KEY: reply(side_effect=answer(kicked))})
    with pytest.raises(AsustorAuthenticationError, match="again"):
        await make_client(session).async_identify()


@pytest.mark.parametrize(
    ("code", "error"),
    [(5001, AsustorPermissionError), (5302, AsustorResponseError)],
)
async def test_api_errors(
    mocker: AiohttpClientMocker,
    session: aiohttp.ClientSession,
    code: int,
    error: type[Exception],
) -> None:
    register_adm(
        mocker,
        {
            SYSINFO_KEY: reply(
                side_effect=answer({"success": False, "error_code": code})
            )
        },
    )
    with pytest.raises(error):
        await make_client(session).async_identify()


async def test_identify_needs_a_serial(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    sysinfo = {key: value for key, value in SYSINFO.items() if key != "serial"}
    login = {key: value for key, value in LOGIN.items() if key != "serial"}
    register_adm(
        mocker,
        {
            SYSINFO_KEY: reply(side_effect=answer(sysinfo)),
            LOGIN_KEY: reply(side_effect=answer(login)),
        },
    )
    with pytest.raises(AsustorResponseError, match="serial"):
        await make_client(session).async_identify()


async def test_identify(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    register_adm(mocker)
    system = await make_client(session).async_identify()
    assert system.serial == SERIAL
    assert system.hostname == "nas"
    assert system.mac == MAC
    assert system.can_wake_on_lan is True


# ------------------------------------------------------------------ reads


async def test_fetch_reads_everything(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    register_adm(mocker)
    client = make_client(session)
    data = await client.async_fetch()

    system = data.system
    assert system.serial == SERIAL
    assert system.model == "FS6806X"
    assert system.hostname == "nas"
    assert system.adm_version == "5.1.5.RNU1"
    assert system.bios_version == "1.06"
    assert system.memory_total_mb == 16384
    assert system.boot_time is not None
    assert abs(datetime.now(UTC) - timedelta(days=1) - system.boot_time) < timedelta(
        minutes=1
    )
    assert system.update_available is True
    assert system.latest_adm_version == "5.1.6.RNA1"

    resources = data.resources
    assert resources is not None
    assert resources.cpu_usage == 10.0
    assert resources.cpu_core_usage == [10, 20, 6, 4]
    # The activity monitor's total (what the system can use) wins.
    assert resources.memory_total_mb == 15872
    assert resources.memory_free_mb == 11904
    assert resources.memory_used_percent == 25.0
    assert resources.cpu_temperature == 48
    assert resources.system_temperature == 41
    assert resources.lan_chip_temperature == 55
    assert resources.fans == {"1": 1180}

    assert data.volumes is not None
    volume = data.volumes["volume_1"]
    assert (volume.name, volume.raid_level, volume.status) == (
        "Volume 1",
        "raid5",
        "healthy",
    )
    assert (volume.total_gb, volume.free_gb, volume.file_system) == (
        4000.0,
        3000.0,
        "btrfs",
    )

    assert data.disks is not None
    assert set(data.disks) == {"m_2_1", "m_2_2"}
    disk = data.disks["m_2_1"]
    assert disk.bay == "M.2-1"
    assert disk.number == 32  # ADM's drive id, which SNMP shows as "Disk32"
    assert disk.kind == "NVMe SSD"
    assert disk.temperature == 45
    assert disk.size_gb == 2000.4
    assert disk.life_left == 99
    assert disk.written_gb == 1099.51
    assert disk.firmware == "4B2QJXD7"
    assert disk.smart_status == "Healthy"
    assert disk.problem is False
    assert disk.critical_warning == 0
    plain = data.disks["m_2_2"]
    assert (plain.bay, plain.status, plain.smart_status) == ("M.2-2", "sync", None)
    # Wear and data written from the drive's NVMe log (2,000,000 units).
    assert (plain.life_left, plain.written_gb) == (98, 1024.0)
    assert plain.critical_warning == 0
    assert plain.problem is False
    assert [
        url.query["did"] for _, url, _ in calls(mocker, "disk_smart.cgi", "smart")
    ] == [
        "32",
        "33",
    ]

    assert data.interfaces is not None
    lan1 = data.interfaces["021132aabbcc"]
    assert (lan1.name, lan1.mac, lan1.ipv4, lan1.ipv6) == (
        "LAN 1",
        MAC,
        HOST,
        "2001:db8::20",
    )
    assert (lan1.link_up, lan1.speed_mbps) == (True, 10000)
    assert (lan1.rx_rate, lan1.tx_rate) == (2000 * 1024, 100 * 1024)
    lan2 = data.interfaces["021132aabbcd"]
    assert (lan2.mac, lan2.ipv4, lan2.link_up, lan2.speed_mbps) == (
        MAC2,
        None,
        False,
        None,
    )
    assert (lan2.rx_rate, lan2.tx_rate) == (0, 0)

    assert data.ups_supported
    assert data.ups is not None
    assert (data.ups.battery_charge, data.ups.runtime_seconds) == (100, 2700)
    assert data.ups.on_battery is False

    assert data.apps is not None
    docker = data.apps["docker-ce"]
    assert docker.update_available
    assert (docker.installed_version, docker.latest_version) == ("26.1.0", "27.0.1")
    assert docker.release_summary == "Fixed container restarts."
    assert docker.store_id == "1234"
    plex = data.apps["plexmediaserver"]
    assert not plex.update_available
    assert (plex.installed_version, plex.latest_version) == ("1.41.0", "1.41.0")
    assert plex.release_summary is None
    assert plex.enabled is False

    assert data.backups is not None
    assert set(data.backups) == {"internal_1", "rsync_offsite"}
    photos = data.backups["internal_1"]
    assert photos.status == "finished"
    # 02:00 on a NAS whose clock is UTC-5.
    assert photos.last_run == datetime(2026, 12, 7, 7, 0, tzinfo=UTC)
    offsite = data.backups["rsync_offsite"]
    assert offsite.status == "finished"
    assert offsite.last_run == NOW - timedelta(hours=1)

    assert data.firmware is not None
    assert data.firmware.latest_version == "5.1.6.RNA1"
    assert data.firmware.release_url == "https://example.com/adm-5.1.6"
    assert not data.firmware.updating

    for _, url, _ in calls(mocker, "sysinfo.cgi"):
        assert url.query["sid"] == SID


async def test_fetch_reads_datasync_center(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    register_adm(mocker)
    data = await make_client(session).async_fetch()

    assert data.sync_connections is not None
    offsite = data.sync_connections["1"]
    assert (offsite.name, offsite.service, offsite.status) == (
        "Offsite photos",
        "googledrive",
        "scheduled",
    )
    assert offsite.next_sync == NOW + timedelta(hours=1)
    assert (offsite.last_status, offsite.problem) == ("done", False)
    dropbox = data.sync_connections["2"]
    assert dropbox.status == "auth_failed"
    assert (dropbox.unsynced_files, dropbox.failed_files) == (12, 1)
    assert dropbox.next_sync is None
    assert dropbox.problem is True

    # DataSync Center serves its API under /apps, not /portal/apis.
    ((_, url, _),) = calls(mocker, "datasync_center.cgi", "list_connection_status")
    assert url.path == "/apps/datasync-center/datasync_center.cgi"
    assert url.query["sid"] == SID


@pytest.mark.parametrize(
    "items",
    [
        [item for item in APPS["items"] if item["package"] != "datasync-center"],
        [
            {**item, "enabled": False} if item["package"] == "datasync-center" else item
            for item in APPS["items"]
        ],
    ],
    ids=["not installed", "turned off"],
)
async def test_datasync_center_is_only_asked_while_running(
    mocker: AiohttpClientMocker,
    session: aiohttp.ClientSession,
    items: list[dict[str, Any]],
) -> None:
    register_adm(
        mocker, {APPS_KEY: reply(side_effect=answer({**APPS, "items": items}))}
    )
    data = await make_client(session).async_fetch()
    assert data.sync_connections is None
    assert not calls(mocker, "datasync_center.cgi")


async def test_datasync_center_failure_keeps_the_last_reading(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    register_adm(
        mocker,
        {
            DATASYNC_KEY: reply(
                side_effect=sequence(DATASYNC, {"success": False, "error_code": 5302})
            )
        },
    )
    client = make_client(session)
    with patch.object(adm_module, "monotonic", return_value=1000.0):
        await client.async_fetch()
    with patch.object(adm_module, "monotonic", return_value=1030.0):
        data = await client.async_fetch()
    assert len(calls(mocker, "datasync_center.cgi")) == 2  # every poll
    assert data.sync_connections is not None
    assert set(data.sync_connections) == {"1", "2"}


async def test_fetch_survives_missing_parts(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    failed = reply(side_effect=answer({"success": False, "error_code": 5302}))
    register_adm(
        mocker,
        {
            ("get", "activityMonitor/act.cgi", "act=list"): reply(status=500),
            (
                "post",
                "settings/hardware.cgi",
                "act=get&tab=smart_fan&info=temp",
            ): failed,
            ("post", "storageManager/volume.cgi", "act=list"): failed,
            ("post", "storageManager/disk_smart.cgi", "act=list"): failed,
            ("post", "settings/network.cgi", "act=get&tab=Iflist"): failed,
            ("post", "external/extups.cgi", "act=get"): failed,
            ("post", "appCentral/appcentral.cgi", "act=list-installed"): failed,
            ("get", "backupRestore/internalbackup.cgi", "act=list"): failed,
            ("get", "backupRestore/rsyncclient.cgi", "act=get_task_list"): failed,
            FIRMWARE_KEY: reply(status=500),
        },
    )
    client = make_client(session)
    data = await client.async_fetch()

    assert data.system.serial == SERIAL
    assert data.resources is not None
    assert data.resources.cpu_usage is None
    assert data.resources.cpu_temperature == 48
    assert data.volumes is None
    assert data.disks is None
    assert data.interfaces is None
    assert data.ups is None
    assert not data.ups_supported
    assert data.apps is None
    assert data.backups is None
    assert data.firmware is not None
    assert data.firmware.latest_version is None
    assert data.system.update_available is None


async def test_fetch_fails_without_system_information(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    register_adm(mocker, {SYSINFO_KEY: reply(status=500)})
    with pytest.raises(AsustorConnectionError):
        await make_client(session).async_fetch()


async def test_fetch_raises_authentication_errors(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    kicked = reply(side_effect=answer({"success": False, "error_code": 5053}))
    register_adm(mocker, {("post", "external/extups.cgi", "act=get"): kicked})
    with pytest.raises(AsustorAuthenticationError):
        await make_client(session).async_fetch()


async def test_ended_session_and_changed_password_cost_one_login(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    """ADM Defender blocks addresses after failed logins, so a poll must not
    log in again once for each of its parallel reads."""
    attempts = 0

    async def login(method: str, url: Any, data: Any) -> Any:
        nonlocal attempts
        attempts += 1
        # The first login works; then the password is changed on the NAS.
        payload = LOGIN if attempts == 1 else {"success": False, "error_code": 5001}
        return AiohttpClientMockResponse(method, url, json=payload)

    ended = reply(side_effect=answer({"success": False, "error_code": 5000}))
    register_adm(
        mocker,
        {LOGIN_KEY: reply(side_effect=login)}
        | {key: ended for key in ROUTES if key[1] != "login.cgi"},
    )
    client = make_client(session)
    await client.async_login()  # a session, and a passport
    with pytest.raises(AsustorAuthenticationError):
        await client.async_fetch()  # ADM has ended that session
    assert attempts == 3  # the first login, then the passport and the password


async def test_reading_that_is_not_a_number_is_dropped(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    """JSON allows NaN; one such value must not fail the whole poll."""
    body = json.dumps({**UPS, "timeleft": float("nan")})
    register_adm(mocker, {("post", "external/extups.cgi", "act=get"): reply(text=body)})
    data = await make_client(session).async_fetch()
    assert data.system.serial == SERIAL
    assert data.ups is not None
    assert data.ups.runtime_seconds is None


async def test_fetch_needs_a_serial(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    sysinfo = {key: value for key, value in SYSINFO.items() if key != "serial"}
    login = {key: value for key, value in LOGIN.items() if key != "serial"}
    register_adm(
        mocker,
        {
            SYSINFO_KEY: reply(side_effect=answer(sysinfo)),
            LOGIN_KEY: reply(side_effect=answer(login)),
        },
    )
    with pytest.raises(AsustorResponseError, match="serial"):
        await make_client(session).async_fetch()


async def test_slow_parts_are_read_now_and_then(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    register_adm(mocker)
    client = make_client(session)
    with patch.object(adm_module, "monotonic", return_value=1000.0):
        await client.async_fetch()
    with patch.object(adm_module, "monotonic", return_value=1030.0):
        data = await client.async_fetch()

    assert len(calls(mocker, "appcentral.cgi", "list-installed")) == 1
    assert len(calls(mocker, "rsyncclient.cgi")) == 1
    assert len(calls(mocker, "network.cgi", "get")) == 4  # 2 lists + 2 ports
    assert len(calls(mocker, "volume.cgi", "get")) == 1
    assert len(calls(mocker, "firmwarestatus.cgi")) == 1
    assert len(calls(mocker, "disk_smart.cgi", "smart")) == 2  # one per drive
    # Cached parts are still reported.
    assert data.disks is not None
    assert data.disks["m_2_2"].life_left == 98
    assert data.apps is not None
    assert "docker-ce" in data.apps
    assert data.volumes is not None
    assert data.volumes["volume_1"].file_system == "btrfs"
    assert data.interfaces is not None
    assert len(data.interfaces) == 2


async def test_busy_parts_are_read_every_poll(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    resync = {
        "success": True,
        "volumes": [{"vid": 1, "state": "resyncing", "used": 1, "capacity": 2}],
    }
    running = {
        "success": True,
        "data": [{"task_name": "Offsite", "status": "Backing up", "percent": 40}],
    }
    installing = {
        "success": True,
        "items": [{"package": "docker-ce", "status": "installing", "progress": 30}],
    }
    register_adm(
        mocker,
        {
            ("post", "storageManager/volume.cgi", "act=list"): reply(
                side_effect=answer(resync)
            ),
            ("post", "storageManager/volume.cgi", "act=get"): reply(
                side_effect=answer({"success": True, "rate": 42.5})
            ),
            ("get", "backupRestore/rsyncclient.cgi", "act=get_task_list"): reply(
                side_effect=answer(running)
            ),
            ("post", "appCentral/appcentral.cgi", "act=list-installed"): reply(
                side_effect=answer(installing)
            ),
        },
    )
    client = make_client(session)
    with patch.object(adm_module, "monotonic", return_value=1000.0):
        await client.async_fetch()
    with patch.object(adm_module, "monotonic", return_value=1030.0):
        data = await client.async_fetch()

    assert len(calls(mocker, "volume.cgi", "get")) == 2
    assert len(calls(mocker, "rsyncclient.cgi")) == 2
    assert len(calls(mocker, "appcentral.cgi", "list-installed")) == 2
    assert data.volumes is not None
    assert data.volumes["volume_1"].sync_progress == 42.5
    assert data.volumes["volume_1"].file_system is None
    assert data.backups is not None
    assert data.backups["rsync_offsite"].progress == 40
    assert data.apps is not None
    assert data.apps["docker-ce"].progress == 30


async def test_drive_logs_keep_the_last_reading(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    unreadable = {"success": False, "error_code": 5011}
    register_adm(
        mocker,
        {
            ("get", "storageManager/disk_smart.cgi", "act=smart"): reply(
                side_effect=sequence(
                    unreadable,
                    unreadable,
                    NVME_SMART,
                    NVME_SMART,
                    unreadable,
                    NVME_SMART,
                )
            )
        },
    )
    client = make_client(session)
    wear = []
    for clock in (1000.0, 1400.0, 1800.0):  # each poll is due for slow parts
        with patch.object(adm_module, "monotonic", return_value=clock):
            data = await client.async_fetch()
        assert data.disks is not None
        wear.append(data.disks["m_2_2"].life_left)
    # Never read: nothing. Read, then unreadable: the last reading stays.
    assert wear == [None, 98, 98]


async def test_only_nvme_drives_are_asked_for_their_log(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    # Reading S.M.A.R.T. could wake a hard disk that has spun down.
    hdd = {**DISKS["disks"][1], "nvme": "false", "rotated": "true"}
    register_adm(
        mocker,
        {
            ("post", "storageManager/disk_smart.cgi", "act=list"): {
                "success": True,
                "disks": [hdd],
            }
        },
    )
    data = await make_client(session).async_fetch()
    assert not calls(mocker, "disk_smart.cgi", "smart")
    assert data.disks is not None
    assert data.disks["m_2_2"].life_left is None


async def test_app_updates_are_read_only_when_there_is_one(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    current = {
        **APPS,
        "update": 0,
        "items": [{**item, "status": 4} for item in APPS["items"]],
    }
    register_adm(
        mocker, {("post", "appCentral/appcentral.cgi", "act=list-installed"): current}
    )
    data = await make_client(session).async_fetch()
    assert not calls(mocker, "appcentral.cgi", "list-update")
    assert data.apps is not None
    docker = data.apps["docker-ce"]
    assert (docker.installed_version, docker.latest_version) == ("26.1.0", "26.1.0")
    assert not docker.update_available


async def test_unread_app_update_has_no_latest_version(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    # Without the update list the new version is unknown; never "up to date".
    failed = {"success": False, "error_code": 5302}
    register_adm(
        mocker, {("post", "appCentral/appcentral.cgi", "act=list-update"): failed}
    )
    data = await make_client(session).async_fetch()
    assert data.apps is not None
    docker = data.apps["docker-ce"]
    assert docker.update_available
    assert (docker.installed_version, docker.latest_version) == ("26.1.0", None)
    assert data.apps["plexmediaserver"].latest_version == "1.41.0"


async def test_volume_details_failure_keeps_known_file_system(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    register_adm(
        mocker,
        {("post", "storageManager/volume.cgi", "act=get"): reply(status=500)},
    )
    data = await make_client(session).async_fetch()
    assert data.volumes is not None
    assert data.volumes["volume_1"].file_system is None


@pytest.mark.parametrize(
    "check",
    [
        reply(side_effect=answer({"success": False, "error_code": 6209})),
        reply(side_effect=answer({"success": True, "error_code": 6209})),
    ],
)
async def test_firmware_already_newest(
    mocker: AiohttpClientMocker,
    session: aiohttp.ClientSession,
    check: Any,
) -> None:
    register_adm(mocker, {FIRMWARE_KEY: check})
    data = await make_client(session).async_fetch()
    assert data.firmware is not None
    assert data.firmware.latest_version == "5.1.5.RNU1"
    assert data.system.update_available is False


@pytest.mark.parametrize(
    "check",
    [
        reply(side_effect=answer({"success": False, "error_code": 5601})),
        reply(status=500),
    ],
)
async def test_firmware_check_failure_retries_sooner(
    mocker: AiohttpClientMocker,
    session: aiohttp.ClientSession,
    check: Any,
) -> None:
    register_adm(mocker, {FIRMWARE_KEY: check})
    client = make_client(session)
    with patch.object(adm_module, "monotonic", return_value=1000.0):
        data = await client.async_fetch()
    assert data.firmware is not None
    assert data.firmware.latest_version is None
    assert client._next_firmware_check == 1000.0 + FIRMWARE_RETRY_INTERVAL


async def test_firmware_check_raises_authentication_errors(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    kicked = reply(side_effect=answer({"success": False, "error_code": 5000}))
    register_adm(mocker, {FIRMWARE_KEY: kicked})
    with pytest.raises(AsustorAuthenticationError):
        await make_client(session).async_fetch()


async def test_firmware_update_progress(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    register_adm(
        mocker,
        {
            ("get", "settings/firmwarestatus.cgi", "act=get_updating_status"): reply(
                side_effect=answer({"success": True, "phase": 2, "progress": 50})
            )
        },
    )
    client = make_client(session)
    await client.async_update_firmware()
    data = await client.async_fetch()
    assert data.firmware is not None
    assert data.firmware.updating
    assert data.firmware.update_progress == 20
    assert calls(mocker, "firmwareupdate.cgi", "update_via_liveupdate")


# --------------------------------------------------------------- actions


@pytest.mark.parametrize(
    ("method", "act"),
    [
        ("async_reboot", "restart"),
        ("async_shutdown", "shutdown"),
        ("async_sleep", "suspend"),
    ],
)
async def test_power_actions(
    mocker: AiohttpClientMocker,
    session: aiohttp.ClientSession,
    method: str,
    act: str,
) -> None:
    register_adm(mocker)
    client = make_client(session)
    await getattr(client, method)()
    assert calls(mocker, "admin.cgi", "get-nonstop")
    assert calls(mocker, "admin.cgi", act)
    assert client._sid is None


async def test_power_action_without_answer(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    dropped = reply(exc=aiohttp.ServerDisconnectedError())
    register_adm(mocker, {("get", "admin.cgi", "act=restart"): dropped})
    await make_client(session).async_reboot()
    assert len(calls(mocker, "admin.cgi", "restart")) == 1


async def test_power_action_refused_while_busy(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    busy = reply(side_effect=answer({"success": True, "nonstop": "raid-resync"}))
    register_adm(mocker, {("post", "admin.cgi", "act=get-nonstop"): busy})
    with pytest.raises(AsustorBusyError) as caught:
        await make_client(session).async_shutdown()
    assert caught.value.task == "raid-resync"
    assert not calls(mocker, "admin.cgi", "shutdown")


@pytest.mark.parametrize(
    ("method", "cgi", "act"),
    [
        ("async_reboot", "admin.cgi", "restart"),
        ("async_shutdown", "admin.cgi", "shutdown"),
        ("async_sleep", "admin.cgi", "suspend"),
        ("async_update_firmware", "firmwareupdate.cgi", "update_via_liveupdate"),
    ],
)
async def test_actions_on_adm_without_the_busy_check(
    mocker: AiohttpClientMocker,
    session: aiohttp.ClientSession,
    method: str,
    cgi: str,
    act: str,
) -> None:
    """ADM 4.0 has no get-nonstop, and its own interface does not ask."""
    unknown = reply(side_effect=answer({"success": False, "error_code": 5301}))
    register_adm(mocker, {("post", "admin.cgi", "act=get-nonstop"): unknown})
    await getattr(make_client(session), method)()
    assert len(calls(mocker, cgi, act)) == 1


async def test_power_action_refused_when_the_busy_check_fails(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    failed = reply(side_effect=answer({"success": False, "error_code": 5302}))
    register_adm(mocker, {("post", "admin.cgi", "act=get-nonstop"): failed})
    with pytest.raises(AsustorResponseError):
        await make_client(session).async_shutdown()
    assert not calls(mocker, "admin.cgi", "shutdown")


@pytest.mark.parametrize(("enabled", "act"), [(True, "enable"), (False, "disable")])
async def test_set_app_enabled(
    mocker: AiohttpClientMocker,
    session: aiohttp.ClientSession,
    enabled: bool,
    act: str,
) -> None:
    register_adm(mocker)
    client = make_client(session)
    await client.async_set_app_enabled("docker-ce", enabled)
    ((_, _, form),) = calls(mocker, "appcentral.cgi", act)
    assert form == {"name": "docker-ce"}
    assert client._apps_stale


async def test_update_app(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    register_adm(mocker)
    client = make_client(session)
    app = App(key="docker-ce", name="Docker Engine", package="docker-ce", store_id="7")
    await client.async_update_app(app)
    ((_, _, form),) = calls(mocker, "appcentral.cgi", "install")
    assert form["id"] == "7"

    app.store_id = None
    with pytest.raises(AsustorResponseError):
        await client.async_update_app(app)


async def test_logout(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    register_adm(mocker)
    client = make_client(session)
    await client.async_logout()  # not logged in: nothing to do
    assert not calls(mocker, "login.cgi", "logout")

    await client.async_login()
    client.passport = None
    await client.async_logout()
    assert calls(mocker, "login.cgi", "logout")


async def test_logout_keeps_passport_sessions(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    register_adm(mocker)
    client = make_client(session)
    await client.async_login()  # ADM hands out a passport
    await client.async_logout()
    assert not calls(mocker, "login.cgi", "logout")


async def test_failed_logout_is_ignored(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    register_adm(mocker, {("get", "login.cgi", "act=logout"): reply(status=500)})
    client = make_client(session)
    await client.async_login()
    client.passport = None
    await client.async_logout()


# ---------------------------------------------------------------- parsers


def test_parse_ups() -> None:
    ups = parse_ups({"status": "OB DISCHRG", "percent": "80", "timeleft": "--"})
    assert ups is not None
    assert ups.on_battery is True
    assert ups.status == "on_battery"
    assert ups.runtime_seconds is None
    assert parse_ups({"status": ""}) is None
    assert parse_ups({}) is None


def test_parse_apps() -> None:
    apps = parse_apps(
        {
            "items": [
                # From the update list: "version" is the new version.
                {"package": "a", "status": 3, "version": "2", "installed-version": "1"},
                {"status": "installed"},
                "garbage",
                # From the installed list: "version" is the installed version.
                {"package": "b", "enabled": "1", "version": "5"},
                {"package": "c", "status": 3, "version": "4"},
            ]
        }
    )
    assert set(apps) == {"a", "b", "c"}
    assert apps["a"].status == "update"
    assert apps["a"].update_available
    assert (apps["a"].installed_version, apps["a"].latest_version) == ("1", "2")
    assert apps["b"].enabled is True
    assert (apps["b"].installed_version, apps["b"].latest_version) == ("5", "5")
    assert not apps["b"].update_available
    # An update whose version only the update list has.
    assert (apps["c"].installed_version, apps["c"].latest_version) == ("4", None)
    assert apps["c"].update_available


def test_apply_app_updates() -> None:
    apps = parse_apps(
        {
            "items": [
                {"package": "a", "status": 3, "version": "1"},
                {"package": "c", "status": 3, "version": "3"},
            ]
        }
    )
    apply_app_updates(
        apps,
        {
            "items": [
                {
                    "package": "a",
                    "status": 3,
                    "version": "2",
                    "installed-version": "1",
                    "revision": '[{"version": "2", "descript": "New."}]',
                },
                # Not installed, or no new version: nothing to add.
                {"package": "b", "version": "9", "installed-version": "8"},
                {"package": "c", "status": 3, "installed-version": "3"},
            ]
        },
    )
    assert set(apps) == {"a", "c"}
    assert (apps["a"].latest_version, apps["a"].release_summary) == ("2", "New.")
    assert (apps["c"].installed_version, apps["c"].latest_version) == ("3", None)


def test_release_summary() -> None:
    notes = json.dumps(
        [
            {"version": "3", "descript": "Third."},
            {"version": "2", "descript": "Second."},
            {"version": "1", "descript": "First."},
        ]
    )
    assert release_summary(notes, "2") == "Third."
    assert release_summary(notes, "1") == "3: Third.\n2: Second."
    assert release_summary(notes, "3") is None
    assert release_summary(notes, None) == "3: Third.\n2: Second.\n1: First."
    assert release_summary("", "1") is None
    assert release_summary("[{", "1") is None
    odd = [{"version": "2"}, "junk", {"descript": "No version."}]
    assert release_summary(odd, "1") == "No version."
    long = release_summary([{"version": "2", "descript": "word " * 100}], "1")
    assert long is not None
    assert len(long) <= 255
    assert long.endswith(" word…")


def test_parse_internal_backup_jobs() -> None:
    offset = timedelta(hours=-5)
    jobs = parse_internal_backup_jobs(
        {
            "tasks": [
                {"id": 1, "name": "A", "status": 1, "fail_code": 5612},
                {"id": 2, "name": "B", "status": 1, "fail_code": 5001},
                {
                    "id": 3,
                    "name": "C",
                    "status": 4,
                    "progress": {"total": 4, "done": 2},
                },
                {"id": 4, "name": "D", "status": 3, "last_time": {"year": 2026}},
                {"name": "E", "status": 2, "last_time": "bad"},
                {"id": 6, "status": 0},
                {
                    "id": 7,
                    "name": "F",
                    "status": 0,
                    "last_time": {
                        "year": 2026,
                        "month": 2,
                        "day": 30,
                        "hour": 1,
                        "minute": 0,
                    },
                },
            ]
        },
        offset,
    )
    assert jobs["internal_1"].status == "warning"
    assert jobs["internal_2"].status == "failed"
    assert jobs["internal_3"].status == "running"
    assert jobs["internal_3"].progress == 50.0
    assert jobs["internal_4"].status is None
    assert jobs["internal_4"].last_run is None
    assert jobs["internal_e"].status == "never_run"
    assert jobs["internal_7"].last_run is None  # 30 February
    assert len(jobs) == 6


def test_internal_backup_times_need_the_clock_offset() -> None:
    task = {
        "id": 1,
        "name": "A",
        "status": 0,
        "last_time": {"year": 2026, "month": 1, "day": 2, "hour": 3, "minute": 4},
    }
    assert (
        parse_internal_backup_jobs({"tasks": [task]}, None)["internal_1"].last_run
        is None
    )


@pytest.mark.parametrize(
    ("status", "expected"),
    [
        ("Backing up", "running"),
        ("Backup finished", "finished"),
        ("Aborted by user", "aborted"),
        ("Finished with log 5612", "finished"),
        ("Warning: see log 5612", "warning"),
        ("Error 5001", "failed"),
        ("", "never_run"),
    ],
)
def test_text_job_status(status: str, expected: str) -> None:
    jobs = parse_usb_jobs({"data": [{"name": "USB", "status": status}]})
    assert jobs["external_usb"].status == expected


def test_text_jobs_skip_nameless_and_bad_times() -> None:
    jobs = parse_remote_sync_jobs(
        {
            "data": [
                {"status": "Backup finished"},
                {
                    "task_name": "X",
                    "last_active_date_in_second": 10**20,
                    "next_active_date_in_second": 0,
                },
            ]
        }
    )
    assert list(jobs) == ["rsync_x"]
    assert jobs["rsync_x"].last_run is None
    assert jobs["rsync_x"].next_run is None


def test_parse_sync_connections() -> None:
    payload = {
        "success": True,
        "list": [
            {"connection_name": "No id"},
            {"connection_id": "7", "status": "Syncing", "schedule_status": None},
            {
                "connection_id": 8,
                "status": "done",
                "schedule_status": {"next_time": 1, "last_status": "done"},
                "failed_list": "not a list",
                "unsync_files": "3",
            },
            {"connection_id": 9, "status": "scheduled", "schedule_status": "?"},
        ],
    }
    connections = parse_sync_connections(payload)
    assert list(connections) == ["7", "8", "9"]
    syncing = connections["7"]
    assert (syncing.name, syncing.status, syncing.problem) == ("7", "syncing", False)
    done = connections["8"]
    # Only a scheduled connection's schedule means anything.
    assert (done.next_sync, done.last_status) == (None, None)
    assert (done.failed_files, done.unsynced_files) == (None, 3)
    scheduled = connections["9"]
    assert (scheduled.next_sync, scheduled.last_status) == (None, None)
    assert parse_sync_connections({"success": True}) == {}


@pytest.mark.parametrize(
    ("connection", "problem"),
    [
        (SyncConnection(key="1", name="a"), None),
        (SyncConnection(key="1", name="a", status="done"), False),
        (SyncConnection(key="1", name="a", status="syncing"), False),
        (SyncConnection(key="1", name="a", status="pause"), False),
        (SyncConnection(key="1", name="a", status="remote_no_space"), True),
        (SyncConnection(key="1", name="a", status="disconnected"), True),
        (SyncConnection(key="1", name="a", status="scheduled"), None),
        (
            SyncConnection(key="1", name="a", status="scheduled", last_status="done"),
            False,
        ),
        (
            SyncConnection(
                key="1", name="a", status="scheduled", last_status="auth_failed"
            ),
            True,
        ),
        (SyncConnection(key="1", name="a", status="done", task_error=True), True),
        (SyncConnection(key="1", name="a", status="done", failed_files=2), True),
        (
            SyncConnection(
                key="1", name="a", status="done", task_error=False, failed_files=0
            ),
            False,
        ),
    ],
)
def test_sync_connection_problem(
    connection: SyncConnection, problem: bool | None
) -> None:
    assert connection.problem is problem


@pytest.mark.parametrize(
    ("payload", "expected"),
    [
        ({"phase": 0}, (False, None)),
        ({}, (False, None)),
        ({"phase": 2, "progress": 50}, (True, 20)),
        ({"phase": 4, "progress": 100}, (True, 70)),
        ({"phase": 7, "progress": 0}, (True, 40)),
        ({"phase": 5, "progress": 100}, (True, 99)),
        ({"phase": 6, "progress": 10}, (True, 99)),
        ({"phase": 1, "progress": 500}, (True, 40)),
    ],
)
def test_parse_update_progress(
    payload: dict[str, Any], expected: tuple[bool, int | None]
) -> None:
    assert parse_update_progress(payload) == expected


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("10000", 10000),
        ("1000Mb/s", 1000),
        ("10G", 10000),
        ("2.5 Gbps", 2500),
        ("", None),
        (0, None),
        (None, None),
    ],
)
def test_parse_link_speed(value: Any, expected: int | None) -> None:
    assert parse_link_speed(value) == expected


def test_nas_clock_offset() -> None:
    india = {
        "time": int(NOW.timestamp()),
        "year": 2026,
        "month": 12,
        "day": 7,
        "hour": 20,
        "minute": 31,
    }
    assert nas_clock_offset(india) == timedelta(hours=5, minutes=30)
    assert nas_clock_offset({**india, "month": 13}) is None
    assert nas_clock_offset({**india, "time": None}) is None
    assert nas_clock_offset({**india, "hour": None}) is None
    assert nas_clock_offset({**india, "time": 10**20}) is None


def test_parse_port_details() -> None:
    details = parse_port_details({"HWaddr": "", "RealIPv6addrs": "fe80::1/64"})
    assert details == PortDetails(mac=None, ipv6=None)


def test_parse_ports_matches_rates_by_name() -> None:
    details = {
        "Lan1": PortDetails(mac=MAC, ipv6=None),
        "Bond0": PortDetails(mac=MAC2, ipv6=None),
        "Lan3": PortDetails(mac=None, ipv6=None),
    }
    ports = parse_ports(
        {
            "IfList": [
                {"Name": "Lan1", "IP": "not an address"},
                {"Name": "Bond0"},
                {"Name": "Lan3"},
                {"Name": "Lan4"},
                {"IP": HOST},
            ]
        },
        details,
        {"LAN1": (1.0, 2.0)},
    )
    assert set(ports) == {"021132aabbcc", "021132aabbcd"}
    assert ports["021132aabbcc"].rx_rate == 1.0
    assert ports["021132aabbcc"].ipv4 is None
    assert ports["021132aabbcd"].name == "Bond0"
    assert ports["021132aabbcd"].rx_rate is None


@pytest.mark.parametrize(
    ("drive", "label"),
    [
        # All-M.2 models give every drive the same dispname; slots differ.
        ({"boxname": "AS6806F", "dispname": "FS6806X", "slot": 3}, "M.2-3"),
        # The bays and M.2 slots of a model that takes 3.5" drives.
        ({"boxname": "AS6704T", "dispname": "AS6704T", "slot": 2}, "Disk 2"),
        ({"boxname": "AS6704T", "dispname": "M.2", "slot": 1}, "M.2-1"),
        # Expansion units and M.2 cards.
        (
            {"boxname": "AS6004U", "dispname": "AS6004U", "port": 2, "slot": 4},
            "Disk 4 (AS6004U-2)",
        ),
        ({"boxname": "AS6004U", "slot": 1}, "Disk 1 (AS6004U)"),
        (
            {"boxname": "AX7012R", "dispname": "AX7012R", "slot": 12},
            "Disk 12 (AX7012R)",
        ),
        ({"boxname": "AS-T10G3", "port": 3, "slot": 1}, "AS-T10G3-1"),
        # An all-M.2 model newer than ADM's list in this integration.
        (
            {"boxname": "AS9906F", "dispname": "FS9906", "type": "M.2", "slot": 2},
            "M.2-2",
        ),
        # Without a slot, ADM's drive id stands in.
        ({"did": 7}, "Disk 7"),
        ({"model": "no bay"}, None),
    ],
)
def test_disk_label(drive: dict[str, Any], label: str | None) -> None:
    assert disk_label(drive) == label


def test_disk_label_numbers_m2_cards() -> None:
    card = {"boxname": "AS-T10G3", "slot": 1}
    ports = ["3", "4"]
    assert disk_label({**card, "port": 3}, ports) == "AS-T10G3-1-1"
    assert disk_label({**card, "port": 4}, ports) == "AS-T10G3-2-1"
    cards = parse_disks({"disks": [{**card, "port": 3}, {**card, "port": 4}]})
    assert set(cards) == {"as_t10g3_1_1", "as_t10g3_2_1"}


def test_parse_disks() -> None:
    hdd = {
        "did": 3,
        "slot": 3,
        "boxname": "AS6704T",
        "dispname": "AS6704T",
        "model": "ST8000VN004",
        "rotated": "true",
        "nvme": "false",
        "temp": 0,  # not available: the vendor reading stands in
        "temperature": "38",
        "hdd_status": "normal",
        "smart_status": "scan40",
        "badblock": "error",
        "lifetime_left": -1,
    }
    sata_ssd = {
        **DISKS["disks"][1],
        "nvme": "false",
        "badblock": None,
        "smart_status": "--",
    }
    same_slot = {**DISKS["disks"][1], "did": 40}
    risky = {**DISKS["disks"][0], "slot": 5, "smart_status": "Risky"}
    disks = parse_disks(
        {"disks": [hdd, sata_ssd, same_slot, risky, {"model": "no bay"}]}
    )
    assert set(disks) == {"disk_3", "m_2_2", "m_2_2_40", "m_2_5"}
    drive = disks["disk_3"]
    assert (drive.bay, drive.kind, drive.temperature) == ("Disk 3", "HDD", 38)
    assert drive.bad_blocks is True
    assert drive.life_left is None
    # A running S.M.A.R.T. scan is no verdict; the bad blocks are the problem.
    assert drive.smart_status == "scan40"
    assert drive.smart_ok is None
    assert drive.problem is True
    ssd = disks["m_2_2"]
    assert (ssd.kind, ssd.bad_blocks, ssd.smart_status) == ("SSD", None, None)
    assert ssd.problem is False
    assert disks["m_2_2_40"].bay == "M.2-2"
    assert disks["m_2_5"].smart_ok is False
    assert disks["m_2_5"].problem is True


def _log(**values: str) -> dict[str, Any]:
    return {
        "infos": [
            {"attribute": name.replace("_", " ").title(), "value": value}
            for name, value in values.items()
        ]
    }


@pytest.mark.parametrize(
    ("log", "life_left", "written_gb", "warning"),
    [
        (NVME_SMART, 98, 1024.0, 0),
        # Firmware differs: "1" or "1%"; above 100 % used means worn out.
        (_log(percentage_used="1"), 99, None, None),
        (_log(percentage_used="0%\n"), 100, None, None),
        (_log(percentage_used="120%"), 0, None, None),
        # A warning flag (0x04: reliability degraded), and garbage.
        (_log(critical_warning="0x04\n"), None, None, 4),
        (_log(critical_warning="4"), None, None, 4),
        (_log(critical_warning="0xZZ"), None, None, None),
        # Only a bracketed count is whole; ADM may cut others at a comma.
        (_log(data_units_written="0"), None, 0.0, None),
        (_log(data_units_written="8"), None, None, None),
        (_log(data_units_written="8,873,607 [4.54 TB]\n"), None, 4543.29, None),
        ({"infos": ["junk", {"value": "1"}]}, None, None, None),
    ],
)
def test_parse_nvme_health(
    log: dict[str, Any],
    life_left: int | None,
    written_gb: float | None,
    warning: int | None,
) -> None:
    assert parse_nvme_health(log) == NvmeHealth(life_left, written_gb, warning)


def test_drive_list_wear_comes_first() -> None:
    disks = parse_disks(DISKS)
    for disk in disks.values():
        apply_nvme_health(disk, parse_nvme_health(NVME_SMART))
    # The first drive reports its own wear in the list; the log adds the rest.
    assert (disks["m_2_1"].life_left, disks["m_2_1"].written_gb) == (99, 1099.51)
    assert (disks["m_2_2"].life_left, disks["m_2_2"].written_gb) == (98, 1024.0)
    assert disks["m_2_2"].problem is False
    apply_nvme_health(disks["m_2_2"], NvmeHealth(98, 1024.0, critical_warning=2))
    assert disks["m_2_2"].problem is True


def test_parse_volumes_and_details() -> None:
    volumes = parse_volumes(
        {"volumes": [{"vid": 2, "state": "resyncing", "capacity": 10}, {"state": "x"}]}
    )
    assert list(volumes) == ["volume_2"]
    assert volumes["volume_2"].free_gb is None

    volume = Volume(key="volume_2", name="Volume 2", status="resyncing")
    apply_volume_details(volume, {"fstype": "ext4", "rate": "12.5"})
    assert (volume.file_system, volume.sync_progress) == ("ext4", 12.5)
    volume.status = "healthy"
    apply_volume_details(volume, {"rate": 100})
    assert volume.sync_progress is None


async def test_base_url_for_http_and_ipv6(
    mocker: AiohttpClientMocker, session: aiohttp.ClientSession
) -> None:
    register_adm(mocker, base="http://[2001:db8::20]:8000/portal/apis")
    client = AsustorAdmClient(
        session, "2001:db8::20", username="ha", password="x", port=8000, use_ssl=False
    )
    await client.async_login()
    ((_, url, _),) = calls(mocker, "login.cgi", "login")
    assert str(url).startswith(
        f"http://[2001:db8::20]:8000{BASE[len('https://192.0.2.20:8001') :]}"
    )
