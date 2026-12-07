"""Parse the mDNS (zeroconf) announcement an ASUSTOR NAS makes.

ADM announces the service type ``_ASUSTOR_ADM._tcp`` with TXT records that
carry the model, firmware, serial number, web ports and the MAC address of
every network port. That is enough to identify a NAS without logging in.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
import json
import logging
from typing import Any

_LOGGER = logging.getLogger(__name__)

SERVICE_TYPE = "_ASUSTOR_ADM._tcp.local."


@dataclass(slots=True, frozen=True)
class DiscoveredPort:
    """One network port as described in the announcement."""

    name: str
    mac: str | None
    ipv4: str | None
    ipv6: str | None
    wol: bool


@dataclass(slots=True, frozen=True)
class DiscoveryInfo:
    """What a NAS says about itself on the network."""

    serial: str | None
    model: str | None
    adm_version: str | None
    bios_version: str | None
    http_port: int | None
    http_enabled: bool
    https_port: int | None
    https_enabled: bool
    host_id: str | None
    wol_supported: bool
    update_version: str | None
    ports: tuple[DiscoveredPort, ...] = field(default_factory=tuple)

    @property
    def preferred_port(self) -> tuple[int, bool] | None:
        """Pick the web port to use: HTTPS when it is on, else HTTP."""
        if self.https_enabled and self.https_port:
            return self.https_port, True
        if self.http_enabled and self.http_port:
            return self.http_port, False
        return None

    @property
    def macs(self) -> list[str]:
        """MAC addresses of every port, normalised to aa:bb:cc:dd:ee:ff."""
        found = [normalize_mac(port.mac) for port in self.ports if port.mac]
        if not found and self.host_id:
            found.append(normalize_mac(self.host_id))
        return [mac for mac in found if mac]


def normalize_mac(value: str) -> str:
    """Return a MAC address as lowercase, colon separated."""
    digits = "".join(ch for ch in value.lower() if ch in "0123456789abcdef")
    if len(digits) != 12:
        return ""
    return ":".join(digits[i : i + 2] for i in range(0, 12, 2))


def _text(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, bytes):
        value = value.decode("utf-8", "replace")
    text = str(value).strip()
    return text or None


def _yes(value: Any) -> bool:
    return (_text(value) or "").lower() in {"yes", "true", "1", "on"}


def _int(value: Any) -> int | None:
    try:
        return int(_text(value) or "")
    except ValueError:
        return None


def _json(value: Any) -> Any:
    text = _text(value)
    if text is None:
        return None
    # Some mDNS stacks keep the backslash escapes from the TXT record.
    for candidate in (text, text.replace("\\", "")):
        try:
            return json.loads(candidate)
        except ValueError:
            continue
    _LOGGER.debug("Ignoring TXT value that is not JSON: %s", text)
    return None


def parse_txt_records(properties: Mapping[str, Any]) -> DiscoveryInfo:
    """Turn the TXT records of ``_ASUSTOR_ADM._tcp`` into a DiscoveryInfo."""
    props = {
        (key.decode() if isinstance(key, bytes) else str(key)).lower(): value
        for key, value in properties.items()
    }

    names: list[str] = []
    if isinstance(ifnames := _json(props.get("ifnames")), list):
        names = [str(name) for name in ifnames]
    netif = _json(props.get("netif"))
    if not names and isinstance(netif, list):
        names = [str(item.get("name")) for item in netif if isinstance(item, dict)]

    ports: list[DiscoveredPort] = []
    for name in names:
        detail = _json(props.get(name.lower()))
        if not isinstance(detail, dict):
            detail = {}
        mac = _text(detail.get("mac"))
        if mac is None and isinstance(netif, list):
            mac = next(
                (
                    _text(item.get("mac"))
                    for item in netif
                    if isinstance(item, dict) and item.get("name") == name
                ),
                None,
            )
        ports.append(
            DiscoveredPort(
                name=name,
                mac=(normalize_mac(mac) or None) if mac else None,
                ipv4=_text(detail.get("v4ip")),
                ipv6=_text(detail.get("v6ip")),
                wol=_yes(detail.get("wol")),
            )
        )

    return DiscoveryInfo(
        serial=_text(props.get("serialnumber")),
        model=_text(props.get("model")),
        adm_version=_text(props.get("version")),
        bios_version=_text(props.get("bios")),
        http_port=_int(props.get("httpport")),
        http_enabled=_yes(props.get("httpenabled")),
        https_port=_int(props.get("httpsport")),
        https_enabled=_yes(props.get("httpsenabled")),
        host_id=_text(props.get("hostid")),
        wol_supported=_yes(props.get("wol")),
        update_version=_text(props.get("admupdate")),
        ports=tuple(ports),
    )
