"""Exceptions raised by the ASUSTOR client library."""

from __future__ import annotations


class AsustorError(Exception):
    """Base class for every error raised by this library."""


class AsustorConnectionError(AsustorError):
    """The NAS could not be reached, or it answered with garbage."""


class AsustorTimeoutError(AsustorConnectionError):
    """The NAS did not answer in time."""


class AsustorAuthenticationError(AsustorError):
    """The NAS rejected the credentials, or the session expired for good."""


class AsustorTwoFactorRequiredError(AsustorAuthenticationError):
    """The account has 2-step verification enabled and needs a one-time code."""


class AsustorPermissionError(AsustorError):
    """The account is valid but is not allowed to do what was asked."""


class AsustorResponseError(AsustorError):
    """The NAS answered, but reported an error for the request."""

    def __init__(self, message: str, code: int | str | None = None) -> None:
        """Keep the NAS error code next to the message."""
        super().__init__(message)
        self.code = code


class AsustorSnmpError(AsustorConnectionError):
    """An SNMP request failed (timeout, wrong community, agent disabled)."""
