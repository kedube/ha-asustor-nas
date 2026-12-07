"""Tests for the release version helper script."""

from pathlib import Path
import subprocess
import sys
from unittest.mock import patch

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import release_version as rv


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
    ("version", "kind", "following"),
    [
        ("0.00", "minor", "0.01"),
        ("0.01", "minor", "0.02"),
        ("0.09", "minor", "0.10"),
        ("0.99", "minor", "1.00"),
        ("1.00", "minor", "1.01"),
        ("0.00", "major", "1.00"),
        ("0.01", "major", "1.00"),
        ("0.99", "major", "1.00"),
        ("1.00", "major", "2.00"),
        ("1.37", "major", "2.00"),
        ("9.99", "major", "10.00"),
    ],
)
def test_bump(version: str, kind: str, following: str) -> None:
    assert rv.bump(version, kind) == following


def test_bump_rejects_bad_version() -> None:
    with pytest.raises(ValueError, match="Not a release version"):
        rv.bump("v1.00", "minor")


def test_bump_rejects_unknown_kind() -> None:
    with pytest.raises(ValueError, match="Not a release kind"):
        rv.bump("1.00", "patch")


@pytest.mark.parametrize(
    ("tag", "manifest", "minor", "major"),
    [
        # Before the first release.
        (None, "0.01", "0.01", "1.00"),
        ("0.09", "0.09", "0.10", "1.00"),
        ("1.00", "1.00", "1.01", "2.00"),
        # A release published in the GitHub UI leaves manifest.json behind.
        ("1.04", "0.01", "1.05", "2.00"),
        # A version raised by hand in manifest.json wins when it is higher.
        ("0.09", "0.50", "0.50", "1.00"),
        ("1.20", "3.00", "3.00", "3.00"),
    ],
)
def test_next_version(
    tmp_path: Path, tag: str | None, manifest: str, minor: str, major: str
) -> None:
    path = tmp_path / "manifest.json"
    path.write_text(f'{{"domain": "asustor", "version": "{manifest}"}}\n')
    with (
        patch.object(rv, "MANIFEST", path),
        patch.object(rv, "latest_tag", return_value=tag),
    ):
        assert rv.next_version("minor") == minor
        assert rv.next_version("major") == major


def test_set_version(tmp_path: Path) -> None:
    path = tmp_path / "manifest.json"
    path.write_text('{"domain": "asustor", "version": "0.01"}\n')
    with patch.object(rv, "MANIFEST", path):
        rv.set_version("0.50")
        assert rv.current() == "0.50"
    assert path.read_text() == '{\n  "domain": "asustor",\n  "version": "0.50"\n}\n'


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
        with patch.object(rv, "latest_tag", return_value="0.02"):
            assert rv.main(["next", "minor"]) == 0
            assert capsys.readouterr().out.strip() == "0.03"
            assert rv.main(["next", "major"]) == 0
            assert capsys.readouterr().out.strip() == "1.00"
            assert rv.main(["next", "patch"]) == 1
            assert "Use minor or major" in capsys.readouterr().err
            assert rv.main(["next"]) == 2
        assert rv.main([]) == 2
        assert rv.main(["unknown"]) == 2
