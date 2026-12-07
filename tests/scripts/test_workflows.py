"""Checks on the GitHub Actions workflows."""

from pathlib import Path

import yaml

WORKFLOWS = Path(__file__).resolve().parents[2] / ".github" / "workflows"


def _load(name: str) -> dict:
    return yaml.safe_load((WORKFLOWS / name).read_text())


def test_only_the_publish_job_can_write() -> None:
    """The jobs that install packages and run tests get a read-only token.

    A compromised test dependency must not be able to push to the repository.
    """
    workflow = _load("release.yml")
    assert workflow["permissions"] == {"contents": "read"}
    jobs = workflow["jobs"]
    assert "permissions" not in jobs["verify"]
    assert jobs["release"]["permissions"] == {"contents": "write"}


def test_other_workflows_are_read_only() -> None:
    for name in ("ci.yml", "validate.yml"):
        assert _load(name)["permissions"] == {"contents": "read"}
