"""Tests for Wake-on-LAN."""

import asyncio
from unittest.mock import MagicMock, patch

import pytest

from custom_components.asustor.aioasustor.exceptions import AsustorConnectionError
from custom_components.asustor.aioasustor.wol import (
    async_send_magic_packet,
    magic_packet,
)


def test_magic_packet_layout() -> None:
    packet = magic_packet("02:11:32:aa:bb:cc")
    assert len(packet) == 102
    assert packet[:6] == b"\xff" * 6
    assert packet[6:12] == bytes.fromhex("021132aabbcc")
    assert packet[6:] == bytes.fromhex("021132aabbcc") * 16


def test_magic_packet_rejects_garbage() -> None:
    with pytest.raises(ValueError, match="Not a MAC"):
        magic_packet("zz")


async def test_send_magic_packet() -> None:
    transport = MagicMock()
    loop = asyncio.get_running_loop()
    with patch.object(
        loop, "create_datagram_endpoint", return_value=(transport, None)
    ) as create:
        await async_send_magic_packet("02:11:32:aa:bb:cc", "192.0.2.255")
    assert create.call_args.kwargs["allow_broadcast"] is True
    transport.sendto.assert_called_once_with(
        magic_packet("02:11:32:aa:bb:cc"), ("192.0.2.255", 9)
    )
    transport.close.assert_called_once()


async def test_send_magic_packet_socket_errors() -> None:
    loop = asyncio.get_running_loop()
    with (
        patch.object(loop, "create_datagram_endpoint", side_effect=OSError("no")),
        pytest.raises(AsustorConnectionError),
    ):
        await async_send_magic_packet("02:11:32:aa:bb:cc")

    transport = MagicMock()
    transport.sendto.side_effect = OSError("unreachable")
    with (
        patch.object(loop, "create_datagram_endpoint", return_value=(transport, None)),
        pytest.raises(AsustorConnectionError),
    ):
        await async_send_magic_packet("02:11:32:aa:bb:cc")
    transport.close.assert_called_once()
