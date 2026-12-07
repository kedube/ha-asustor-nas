"""Tests for the release version helper script."""

from pathlib import Path
import subprocess
import sys
from unittest.mock import patch

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import release_version as rv  # noqa: E402


@pytest.mark.parametrize(
    ("version", "valid"),
    [
        ("0.01", True),
        ("0.99", True),
        ("1.00", True),
        ("12.34", True),
        ("v0.01", False),
        ("0.1", False),
        ("0.001", False),
        ("01.00", False),
        ("1.0.0", False),
    ],
)
def test_is_valid(version: str, valid: bool) -> None:
    assert rv.is_valid(version) is valid


@pytest.mark.parametrize(
    ("version", "following"),
    [("0.01", "0.02"), ("0.09", "0.10"), ("0.99", "1.00"), ("1.00", "1.01")],
)
def test_bump(version: str, following: str) -> None:
    assert rv.bump(version) == following


def test_bump_rejects_bad_version() -> None:
    with pytest.raises(ValueError, match="Not a release version"):
        rv.bump("v1.00")


def test_next_version(tmp_path: Path) -> None:
    manifest = tmp_path / "manifest.json"
    manifest.write_text('{"domain": "asustor", "version": "0.01"}\n')
    with patch.object(rv, "MANIFEST", manifest):
        with patch.object(rv, "latest_tag", return_value=None):
            assert rv.next_version() == "0.01"
        with patch.object(rv, "latest_tag", return_value="0.09"):
            assert rv.next_version() == "0.10"
        rv.set_version("0.50")
        assert rv.current() == "0.50"
        with patch.object(rv, "latest_tag", return_value="0.09"):
            assert rv.next_version() == "0.50"


def test_latest_tag_ignores_other_tags() -> None:
    result = subprocess.CompletedProcess(
        [], 0, stdout="v0.05\n0.09\n0.10\n1.00\nbeta\n0.99\n"
    )
    with patch.object(rv.subprocess, "run", return_value=result):
        assert rv.latest_tag() == "1.00"


def test_main(capsys: pytest.CaptureFixture[str], tmp_path: Path) -> None:
    manifest = tmp_path / "manifest.json"
    manifest.write_text('{"version": "0.01"}\n')
    with patch.object(rv, "MANIFEST", manifest):
        assert rv.main(["check", "0.01"]) == 0
        assert rv.main(["check", "v0.01"]) == 1
        assert rv.main(["set", "nope"]) == 1
        assert rv.main(["set", "0.02"]) == 0
        assert rv.main(["current"]) == 0
        assert capsys.readouterr().out.strip() == "0.02"
        assert rv.main([]) == 2
        assert rv.main(["unknown"]) == 2
