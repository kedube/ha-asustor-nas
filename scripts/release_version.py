"""Version helper for releases.

Versions are a whole number, a dot, and exactly two digits, with no leading
"v": 0.01, 0.02, ... 0.99, 1.00, 1.01. Each release adds 0.01.

Usage:
    release_version.py current           print the version in manifest.json
    release_version.py latest-tag        print the newest release tag, if any
    release_version.py next              print the version the next release gets
    release_version.py check VERSION     exit 1 unless VERSION has the right format
    release_version.py set VERSION       write VERSION into manifest.json
"""

from __future__ import annotations

import json
from pathlib import Path
import re
import subprocess
import sys

MANIFEST = (
    Path(__file__).resolve().parent.parent
    / "custom_components"
    / "asustor"
    / "manifest.json"
)
VERSION_RE = re.compile(r"^(0|[1-9]\d*)\.(\d{2})$")


def is_valid(version: str) -> bool:
    """Return whether a version has the 0.01 / 1.00 format."""
    return VERSION_RE.fullmatch(version) is not None


def to_hundredths(version: str) -> int:
    """Turn '1.04' into 104 so versions compare and add as integers."""
    match = VERSION_RE.fullmatch(version)
    if match is None:
        raise ValueError(f"Not a release version: {version!r}")
    return int(match.group(1)) * 100 + int(match.group(2))


def from_hundredths(value: int) -> str:
    """Turn 104 into '1.04'."""
    return f"{value // 100}.{value % 100:02d}"


def bump(version: str) -> str:
    """Return the version after ``version``: 0.99 is followed by 1.00."""
    return from_hundredths(to_hundredths(version) + 1)


def current() -> str:
    """Return the version recorded in manifest.json."""
    return str(json.loads(MANIFEST.read_text())["version"])


def latest_tag() -> str | None:
    """Return the highest tag that looks like a release version."""
    tags = subprocess.run(
        ["git", "tag", "--list"], capture_output=True, text=True, check=True
    ).stdout.split()
    releases = [tag for tag in tags if is_valid(tag)]
    return max(releases, key=to_hundredths) if releases else None


def next_version() -> str:
    """Return the version the next release should get.

    With no release yet, that is the manifest version. Otherwise it is one
    step after the newest tag, or the manifest version if someone already
    raised it further by hand.
    """
    manifest = current()
    tag = latest_tag()
    if tag is None:
        return manifest
    candidate = bump(tag)
    if is_valid(manifest) and to_hundredths(manifest) > to_hundredths(candidate):
        return manifest
    return candidate


def set_version(version: str) -> None:
    """Write ``version`` into manifest.json, keeping its formatting."""
    data = json.loads(MANIFEST.read_text())
    data["version"] = version
    MANIFEST.write_text(json.dumps(data, indent=2) + "\n")


def main(argv: list[str]) -> int:
    """Run the command named in ``argv``."""
    if not argv:
        print(__doc__)
        return 2
    command, *args = argv
    if command == "current":
        print(current())
    elif command == "latest-tag":
        print(latest_tag() or "")
    elif command == "next":
        print(next_version())
    elif command == "check" and len(args) == 1:
        if not is_valid(args[0]):
            print(
                f"'{args[0]}' is not a release version. Use a number, a dot and "
                "two digits, with no 'v' (for example 0.01 or 1.00).",
                file=sys.stderr,
            )
            return 1
    elif command == "set" and len(args) == 1:
        if not is_valid(args[0]):
            print(f"'{args[0]}' is not a release version.", file=sys.stderr)
            return 1
        set_version(args[0])
    else:
        print(__doc__)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
