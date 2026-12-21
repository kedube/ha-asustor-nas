"""Checks on the GitHub Actions workflows."""

from pathlib import Path
import sys

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import release_version as rv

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


def test_python_jobs_use_home_assistants_library_versions() -> None:
    """Every Python job installs through the script that applies the constraints.

    A plain "pip install -r requirements_test.txt" takes the newest release of
    libraries Home Assistant pins, and breaks when one of them changes.
    """
    for name, jobs in (("ci.yml", ("lint", "test")), ("release.yml", ("verify",))):
        workflow = _load(name)
        for job in jobs:
            runs = [step.get("run", "") for step in workflow["jobs"][job]["steps"]]
            assert "scripts/install_test_requirements.sh" in runs
            assert not any("pip install" in run for run in runs)


def test_release_offers_minor_and_major() -> None:
    """The Run workflow form offers the kinds release_version.py knows."""
    workflow = _load("release.yml")
    # YAML 1.1 reads the bare key "on" as true.
    triggers = workflow.get("on", workflow.get(True))
    kind = triggers["workflow_dispatch"]["inputs"]["kind"]
    assert kind["type"] == "choice"
    assert tuple(kind["options"]) == rv.KINDS
    assert kind["default"] == "minor"

    steps = {step.get("name"): step for step in workflow["jobs"]["release"]["steps"]}
    version = steps["Work out the version"]
    assert version["env"]["KIND"] == "${{ inputs.kind }}"
    assert 'release_version.py next "$KIND"' in version["run"]
