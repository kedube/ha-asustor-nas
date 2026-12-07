"""Tests for parsing the zeroconf announcement."""

from custom_components.asustor.aioasustor.discovery import (
    normalize_mac,
    parse_txt_records,
)

# Shape copied from a real FS6806X announcement; identifying values replaced.
TXT = {
    "data_version": "1.1.1",
    "httpport": "8000",
    "httpenabled": "No",
    "httpsport": "8001",
    "httpsenabled": "Yes",
    "model": "FS6806X",
    "version": "5.1.5.RNU1",
    "hostid": "02-11-32-AA-BB-CC",
    "serialnumber": "AS0000000000TEST",
    "qrserialnumber": "",
    "wol": "Yes",
    "canSuspend": "Yes",
    "hashdmi": "No",
    "netif": '[{"name":"LAN1","mac":"02:11:32:aa:bb:cc"}]',
    "ifnames": '["LAN1"]',
    "LAN1": '{"mac":"02:11:32:aa:bb:cc","wol":"Yes","v4ip":"192.0.2.20","v6ip":"fe80::1"}',
    "admupdate": "",
    "bios": "1.31",
}


def test_parse_full_announcement() -> None:
    info = parse_txt_records(TXT)
    assert info.serial == "AS0000000000TEST"
    assert info.model == "FS6806X"
    assert info.adm_version == "5.1.5.RNU1"
    assert info.bios_version == "1.31"
    assert info.https_enabled is True
    assert info.http_enabled is False
    assert info.preferred_port == (8001, True)
    assert info.wol_supported is True
    assert info.update_version is None
    assert len(info.ports) == 1
    port = info.ports[0]
    assert port.name == "LAN1"
    assert port.mac == "02:11:32:aa:bb:cc"
    assert port.ipv4 == "192.0.2.20"
    assert port.wol is True
    assert info.macs == ["02:11:32:aa:bb:cc"]


def test_escaped_json_and_bytes_keys() -> None:
    """Some mDNS stacks keep backslash escapes or hand over bytes."""
    txt = {
        b"serialnumber": b"AS1",
        b"ifnames": r"[\"LAN1\",\"LAN2\"]",
        b"netif": r"[{\"name\":\"LAN2\",\"mac\":\"02:00:00:00:00:02\"}]",
        b"LAN1": r"{\"mac\":\"02-00-00-00-00-01\",\"wol\":\"No\"}",
        b"httpenabled": b"Yes",
        b"httpport": b"8000",
    }
    info = parse_txt_records(txt)
    assert info.serial == "AS1"
    assert [p.name for p in info.ports] == ["LAN1", "LAN2"]
    assert info.ports[0].mac == "02:00:00:00:00:01"
    assert info.ports[0].wol is False
    # LAN2 has no detail record, so its MAC comes from netif.
    assert info.ports[1].mac == "02:00:00:00:00:02"
    assert info.preferred_port == (8000, False)


def test_minimal_announcement_falls_back_to_hostid() -> None:
    info = parse_txt_records({"hostid": "02-11-32-AA-BB-CC", "netif": "not json"})
    assert info.serial is None
    assert info.ports == ()
    assert info.macs == ["02:11:32:aa:bb:cc"]
    assert info.preferred_port is None


def test_update_version_is_kept() -> None:
    info = parse_txt_records({"admupdate": "5.1.6.RQ11"})
    assert info.update_version == "5.1.6.RQ11"


def test_normalize_mac() -> None:
    assert normalize_mac("02-11-32-AA-BB-CC") == "02:11:32:aa:bb:cc"
    assert normalize_mac("021132aabbcc") == "02:11:32:aa:bb:cc"
    assert normalize_mac("nope") == ""
