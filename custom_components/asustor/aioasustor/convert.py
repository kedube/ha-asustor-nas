"""Tolerant converters for values the NAS sends.

ADM and SNMP are loose about types: a temperature can arrive as 48, "48",
"48.0", b"48" or "--". These helpers turn whatever arrives into the type we
want, or None when there is nothing meaningful.
"""

from __future__ import annotations

import math
import re
from typing import Any

# ADM reports a broken temperature sensor as the smallest 32-bit integer.
SENSOR_FAULT = -2147483648

_NOT_AVAILABLE = {"", "-", "--", "n/a", "na", "none", "null", "unknown"}
_NUMBER = re.compile(r"-?\d+(?:\.\d+)?")


def as_str(value: Any) -> str | None:
    """Text, stripped; None when empty."""
    if value is None:
        return None
    if isinstance(value, bytes):
        value = value.decode("utf-8", "replace")
    text = str(value).strip().strip("\x00").strip()
    return text or None


def as_known(value: Any) -> str | None:
    """Text, or None when it only says there is no value ('n/a', '--')."""
    text = as_str(value)
    if text is None or text.lower() in _NOT_AVAILABLE:
        return None
    return text


def as_float(value: Any) -> float | None:
    """A number, or None for anything that is not one (including '--')."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, int | float):
        number = float(value)
    else:
        text = as_str(value)
        if text is None or text.lower() in _NOT_AVAILABLE:
            return None
        try:
            number = float(text)
        except ValueError:
            return None
    # float() and JSON take "nan" and "inf"; neither is a reading.
    if number == SENSOR_FAULT or not math.isfinite(number):
        return None
    return number


def as_int(value: Any) -> int | None:
    """A whole number, rounded; None for anything that is not a number."""
    number = as_float(value)
    return None if number is None else round(number)


def first_number(value: Any) -> float | None:
    """The first number inside text such as '10000 Mb/s'."""
    if isinstance(value, int | float) and not isinstance(value, bool):
        return as_float(value)
    text = as_str(value)
    if text is None:
        return None
    match = _NUMBER.search(text)
    return float(match.group()) if match else None


def as_bool(value: Any) -> bool | None:
    """True/False from bools, 1/0, 'yes'/'no', 'true'/'false', 'on'/'off'."""
    if value is None:
        return None
    if isinstance(value, bool):
        return value
    if isinstance(value, int | float):
        return value != 0
    text = as_str(value)
    if text is None:
        return None
    lowered = text.lower()
    if lowered in {"1", "yes", "true", "on", "enabled", "enable"}:
        return True
    if lowered in {"0", "no", "false", "off", "disabled", "disable"}:
        return False
    return None


def as_list(value: Any) -> list[Any]:
    """A list; a single value becomes a one-item list, None an empty one."""
    if value is None:
        return []
    if isinstance(value, list):
        return value
    if isinstance(value, tuple):
        return list(value)
    return [value]


def slugify_key(text: str) -> str:
    """Make a stable, lowercase key out of a label such as 'M.2 Slot 1'."""
    out: list[str] = []
    for char in text.lower():
        if char.isalnum():
            out.append(char)
        elif out and out[-1] != "_":
            out.append("_")
    return "".join(out).strip("_")


def volume_key(label: Any) -> str | None:
    """A key that is the same for 'Volume 1', 'Volume1', 'volume_1' and 1.

    ADM numbers volumes (vid) and SNMP names them; both map to 'volume_1', so
    the integration keeps the same entities whichever source answered.
    """
    text = as_str(label)
    if text is None:
        return None
    digits = re.search(r"\d+", text)
    if digits:
        return f"volume_{int(digits.group())}"
    return slugify_key(text) or None


def disk_key(label: Any) -> str | None:
    """A key for a drive bay that is the same from ADM and SNMP.

    'M.2-1', 'M.2 1' and 'm_2_1' all become 'm_2_1'.
    """
    text = as_str(label)
    if text is None:
        return None
    return slugify_key(text) or None
