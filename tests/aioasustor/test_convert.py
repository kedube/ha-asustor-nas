"""Tests for the tolerant converters."""

from typing import Any

import pytest

from custom_components.asustor.aioasustor.adm import parse_link_speed
from custom_components.asustor.aioasustor.convert import (
    SENSOR_FAULT,
    as_float,
    as_int,
    first_number,
)


@pytest.mark.parametrize(
    ("value", "number"),
    [(48, 48.0), ("48.5", 48.5), (b"48", 48.0), (" -3 ", -3.0)],
)
def test_numbers(value: Any, number: float) -> None:
    assert as_float(value) == number
    assert as_int(value) == round(number)


@pytest.mark.parametrize(
    "value",
    [
        None,
        True,
        "--",
        "n/a",
        "abc",
        SENSOR_FAULT,
        # float() and json.loads take these; they are not readings.
        "nan",
        "NaN",
        "inf",
        "-Infinity",
        "1e999",
        float("nan"),
        float("-inf"),
    ],
)
def test_not_numbers_are_none(value: Any) -> None:
    assert as_float(value) is None
    assert as_int(value) is None


def test_first_number() -> None:
    assert first_number("10000 Mb/s") == 10000
    assert first_number(2.5) == 2.5
    assert first_number("--") is None
    for value in (float("nan"), float("inf")):
        assert first_number(value) is None
        assert parse_link_speed(value) is None  # round() would raise
