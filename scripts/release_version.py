"""Version helper for releases.

Versions are a whole number, a dot, and exactly two digits, with no leading
"v". There are two kinds of release:

    minor   adds 0.01: 0.01, 0.02, ... 0.99, 1.00, 1.01
    major   goes to the next whole number: 0.01 to 1.00, 1.37 to 2.00

Usage:
    release_version.py current           print the version in manifest.json
    release_version.py latest-tag        print the newest release tag, if any
    release_version.py next KIND         print the version the next release of
                                         KIND (minor or major) gets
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
KINDS = ("minor", "major")
BEFORE_FIRST_RELEASE = "0.00"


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


def bump(version: str, kind: str) -> str:
    """Return the version a release of ``kind`` after ``version`` gets.

    A minor release adds 0.01, so 0.99 is followed by 1.00. A major release
    goes to the next whole number, so 0.01 and 0.99 are both followed by 1.00.
    """
    value = to_hundredths(version)
    if kind == "minor":
        return from_hundredths(value + 1)
    if kind == "major":
        return from_hundredths((value // 100 + 1) * 100)
    raise ValueError(f"Not a release kind: {kind!r}")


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


def next_version(kind: str) -> str:
    """Return the version the next release of ``kind`` should get.

    That is one step of ``kind`` after the newest tag. Before the first
    release it counts from 0.00, so the first release is 0.01 or 1.00. If
    someone already raised the manifest version further by hand, that wins.
    """
    candidate = bump(latest_tag() or BEFORE_FIRST_RELEASE, kind)
    manifest = current()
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
    elif command == "next" and len(args) == 1:
        if args[0] not in KINDS:
            print(
                f"'{args[0]}' is not a kind of release. Use minor or major.",
                file=sys.stderr,
            )
            return 1
        print(next_version(args[0]))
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
