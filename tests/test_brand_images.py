"""The brand images follow Home Assistant's rules for them.

Hassfest only warns about these for a custom integration, so the rules are
checked here too: the same sizes the home-assistant/brands repository uses.
"""

from pathlib import Path
import struct

import pytest

BRAND = (
    Path(__file__).resolve().parent.parent / "custom_components" / "asustor" / "brand"
)
IMAGES = {
    "icon.png",
    "icon@2x.png",
    "logo.png",
    "logo@2x.png",
    "dark_logo.png",
    "dark_logo@2x.png",
}
ICON_SIZE = {"icon.png": 256, "icon@2x.png": 512}
LOGO_SHORTEST_SIDE = {"logo.png": (128, 256), "logo@2x.png": (256, 512)}


def png_size(path: Path) -> tuple[int, int]:
    """Read the width and height from a PNG header."""
    header = path.read_bytes()[:24]
    assert header[:8] == b"\x89PNG\r\n\x1a\n", f"{path.name} is not a PNG"
    assert header[12:16] == b"IHDR"
    width, height = struct.unpack(">II", header[16:24])
    return width, height


def test_brand_folder_holds_the_images() -> None:
    present = {path.name for path in BRAND.iterdir() if not path.name.startswith(".")}
    assert present == IMAGES


@pytest.mark.parametrize("name", sorted(IMAGES))
def test_image_size(name: str) -> None:
    width, height = png_size(BRAND / name)
    base = name.removeprefix("dark_")
    if base in ICON_SIZE:
        assert (width, height) == (ICON_SIZE[base], ICON_SIZE[base])
    else:
        low, high = LOGO_SHORTEST_SIDE[base]
        assert low <= min(width, height) <= high
        assert width > height  # a wide logo, not a second icon


def test_dark_logos_differ_from_the_light_ones() -> None:
    for name in ("logo.png", "logo@2x.png"):
        assert (BRAND / f"dark_{name}").read_bytes() != (BRAND / name).read_bytes()
