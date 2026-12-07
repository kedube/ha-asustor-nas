"""Wake-on-LAN: build and send a magic packet."""

from __future__ import annotations

import asyncio
import socket

from .discovery import normalize_mac
from .exceptions import AsustorConnectionError

WOL_PORT = 9


def magic_packet(mac: str) -> bytes:
    """Return the magic packet for a MAC address: 6 x 0xFF, then the MAC 16 times."""
    normalized = normalize_mac(mac)
    if not normalized:
        raise ValueError(f"Not a MAC address: {mac!r}")
    return b"\xff" * 6 + bytes.fromhex(normalized.replace(":", "")) * 16


class _OneShot(asyncio.DatagramProtocol):
    """Datagram protocol that does nothing; we only send."""


async def async_send_magic_packet(
    mac: str, broadcast: str = "255.255.255.255", port: int = WOL_PORT
) -> None:
    """Broadcast a magic packet for ``mac`` on the local network."""
    packet = magic_packet(mac)
    loop = asyncio.get_running_loop()
    try:
        transport, _ = await loop.create_datagram_endpoint(
            _OneShot, family=socket.AF_INET, allow_broadcast=True
        )
    except OSError as err:
        raise AsustorConnectionError(f"Cannot open a UDP socket: {err}") from err
    try:
        transport.sendto(packet, (broadcast, port))
    except OSError as err:
        raise AsustorConnectionError(f"Cannot send the magic packet: {err}") from err
    finally:
        transport.close()
