"""Draw the integration's brand images: its icon and its logo.

Home Assistant 2026.10 and later show the images in
custom_components/asustor/brand/ for this integration, and HACS checks that
brand/icon.png is there. The design is original: a tower NAS on a blue tile,
and next to it the name, set in Overpass (SIL Open Font License). It is not
ASUSTOR's logo.

Usage:
    brand_images.py [--out DIR] [--bold FONT] [--regular FONT]

FONT defaults to Overpass Bold and Regular from the usual font folders. Get
Overpass from https://overpassfont.org if they are missing. Needs Pillow,
which the test requirements install with Home Assistant.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from pathlib import Path
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

BRAND_DIR = (
    Path(__file__).resolve().parent.parent / "custom_components" / "asustor" / "brand"
)
FONT_DIRS = (
    Path.home() / "Library" / "Fonts",
    Path("/Library/Fonts"),
    Path.home() / ".local" / "share" / "fonts",
    Path("/usr/share/fonts"),
    Path("/usr/local/share/fonts"),
)

# Shapes are drawn this many times larger than the result, then scaled down,
# which smooths their edges.
SUPERSAMPLE = 4

type Color = tuple[int, int, int]
type Box = tuple[float, float, float, float]


def rgb(value: str) -> Color:
    """Turn a color such as '#0e7490' into an (r, g, b) tuple."""
    value = value.removeprefix("#")
    return (int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16))


# The tile, a diagonal gradient from its top left to its bottom right corner.
TILE_START = rgb("#1d4ed8")
TILE_END = rgb("#0e7490")
TILE_RADIUS = 0.225

# The NAS, in fractions of the tile size.
BODY: Box = (0.24, 0.15, 0.76, 0.85)
BODY_RADIUS = 0.078
BODY_COLOR = rgb("#f8fafc")
SHADOW_COLOR = rgb("#020617")
SHADOW_OFFSET = 0.02
SHADOW_BLUR = 0.03
SHADOW_OPACITY = 0.35
POWER_LED = (0.33, 0.245, 0.023)  # center x, center y, radius
POWER_LED_COLOR = rgb("#22c55e")
DISPLAY: Box = (0.395, 0.233, 0.67, 0.257)
DISPLAY_COLOR = rgb("#cbd5e1")
BAYS: Box = (0.29, 0.325, 0.71, 0.795)
BAY_GAP = 0.03
BAY_RADIUS = 0.02
BAY_COLOR = rgb("#0f2a5a")
BAY_HANDLE_COLOR = rgb("#2b4c80")
BAY_LED_RADIUS = 0.0135
BAY_LED_COLORS = (rgb("#4ade80"), rgb("#4ade80"), rgb("#67e8f9"), rgb("#4ade80"))

# The logo: the tile, then the name. Fractions of the logo height.
NAME_GAP = 0.22
CAP_HEIGHT = 0.40
WORD_GAP = 0.32


@dataclass(frozen=True, kw_only=True)
class Theme:
    """Colors of the name for a light or a dark background."""

    prefix: str
    name: Color
    accent: Color


LIGHT = Theme(prefix="", name=rgb("#0f172a"), accent=rgb("#0e7490"))
DARK = Theme(prefix="dark_", name=rgb("#f1f5f9"), accent=rgb("#22d3ee"))


def scaled(box: Box, size: int) -> tuple[int, int, int, int]:
    """Turn a box in fractions of the tile into pixels."""
    left, top, right, bottom = box
    return (
        round(left * size),
        round(top * size),
        round(right * size),
        round(bottom * size),
    )


def shrink(image: Image.Image, size: tuple[int, int]) -> Image.Image:
    """Scale an image down without dark fringes at transparent edges."""
    premultiplied = image.convert("RGBa")
    small = premultiplied.resize(size, Image.Resampling.LANCZOS, reducing_gap=3.0)
    return small.convert("RGBA")


def gradient(size: int, start: Color, end: Color) -> Image.Image:
    """Return a square going from ``start`` (top left) to ``end`` (bottom right)."""
    down = Image.linear_gradient("L")
    across = down.transpose(Image.Transpose.TRANSPOSE)
    mask = ImageChops.add(down, across, scale=2.0).resize(
        (size, size), Image.Resampling.BICUBIC
    )
    return Image.composite(
        Image.new("RGBA", (size, size), (*end, 255)),
        Image.new("RGBA", (size, size), (*start, 255)),
        mask,
    )


def draw_tile(size: int) -> Image.Image:
    """Draw the icon at full size: a NAS on a rounded blue tile."""
    tile = gradient(size, TILE_START, TILE_END)
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (0, 0, size - 1, size - 1), radius=round(TILE_RADIUS * size), fill=255
    )
    tile.putalpha(mask)

    body = scaled(BODY, size)
    body_radius = round(BODY_RADIUS * size)

    shadow_mask = Image.new("L", (size, size), 0)
    offset = round(SHADOW_OFFSET * size)
    ImageDraw.Draw(shadow_mask).rounded_rectangle(
        (body[0], body[1] + offset, body[2], body[3] + offset),
        radius=body_radius,
        fill=round(255 * SHADOW_OPACITY),
    )
    shadow = Image.new("RGBA", (size, size), (*SHADOW_COLOR, 0))
    shadow.putalpha(shadow_mask.filter(ImageFilter.GaussianBlur(SHADOW_BLUR * size)))
    # Keep the shadow inside the tile.
    shadow.putalpha(ImageChops.multiply(shadow.getchannel("A"), mask))
    tile = Image.alpha_composite(tile, shadow)

    draw = ImageDraw.Draw(tile)
    draw.rounded_rectangle(body, radius=body_radius, fill=BODY_COLOR)

    led_x, led_y, led_radius = (value * size for value in POWER_LED)
    draw.ellipse(
        (
            led_x - led_radius,
            led_y - led_radius,
            led_x + led_radius,
            led_y + led_radius,
        ),
        fill=POWER_LED_COLOR,
    )
    display = scaled(DISPLAY, size)
    draw.rounded_rectangle(
        display, radius=(display[3] - display[1]) // 2, fill=DISPLAY_COLOR
    )

    left, top, right, bottom = BAYS
    count = len(BAY_LED_COLORS)
    width = (right - left - BAY_GAP * (count - 1)) / count
    for index, led_color in enumerate(BAY_LED_COLORS):
        bay_left = left + index * (width + BAY_GAP)
        bay = (bay_left, top, bay_left + width, bottom)
        draw.rounded_rectangle(
            scaled(bay, size), radius=round(BAY_RADIUS * size), fill=BAY_COLOR
        )
        center = bay_left + width / 2
        handle = scaled(
            (center - 0.022, top + 0.035, center + 0.022, top + 0.047), size
        )
        draw.rounded_rectangle(
            handle, radius=(handle[3] - handle[1]) // 2, fill=BAY_HANDLE_COLOR
        )
        led_y = bottom - 0.045
        draw.ellipse(
            scaled(
                (
                    center - BAY_LED_RADIUS,
                    led_y - BAY_LED_RADIUS,
                    center + BAY_LED_RADIUS,
                    led_y + BAY_LED_RADIUS,
                ),
                size,
            ),
            fill=led_color,
        )
    return tile


def draw_icon(size: int) -> Image.Image:
    """Return the square icon, ``size`` pixels wide."""
    return shrink(draw_tile(size * SUPERSAMPLE), (size, size))


def cap_height_ratio(font_path: Path) -> float:
    """Return a font's capital height as a fraction of its size."""
    font = ImageFont.truetype(font_path, 1000)
    _, top, _, _ = font.getbbox("H", anchor="ls")
    return -top / 1000


def draw_logo(height: int, theme: Theme, bold: Path, regular: Path) -> Image.Image:
    """Return the logo, ``height`` pixels tall: the tile, then the name."""
    size = height * SUPERSAMPLE
    cap = CAP_HEIGHT * size
    bold_font = ImageFont.truetype(bold, round(cap / cap_height_ratio(bold)))
    regular_font = ImageFont.truetype(regular, round(cap / cap_height_ratio(regular)))

    first, second = "ASUSTOR", "NAS"
    x = size + NAME_GAP * size
    second_x = x + bold_font.getlength(first) + WORD_GAP * cap
    width = round(second_x + regular_font.getlength(second) + size)

    logo = Image.new("RGBA", (width, size), (0, 0, 0, 0))
    logo.alpha_composite(draw_tile(size))
    draw = ImageDraw.Draw(logo)
    baseline = size / 2 + cap / 2
    draw.text((x, baseline), first, font=bold_font, fill=theme.name, anchor="ls")
    draw.text(
        (second_x, baseline), second, font=regular_font, fill=theme.accent, anchor="ls"
    )

    # Trim to what was drawn, as Home Assistant's brand images must be.
    bounds = logo.getchannel("A").getbbox()
    if bounds is None:
        raise RuntimeError("The logo came out empty")
    logo = logo.crop(bounds)
    return shrink(logo, (round(logo.width * height / logo.height), height))


def find_font(name: str) -> Path | None:
    """Look for a font file in the usual font folders."""
    for folder in FONT_DIRS:
        if folder.is_dir():
            for path in folder.rglob(name):
                return path
    return None


def main(argv: list[str]) -> int:
    """Write the brand images."""
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--out", type=Path, default=BRAND_DIR)
    parser.add_argument("--bold", type=Path, default=find_font("Overpass-Bold.ttf"))
    parser.add_argument(
        "--regular", type=Path, default=find_font("Overpass-Regular.ttf")
    )
    args = parser.parse_args(argv)
    if args.bold is None or args.regular is None:
        print(
            "Overpass Bold and Regular were not found; install Overpass or pass "
            "--bold and --regular",
            file=sys.stderr,
        )
        return 1

    args.out.mkdir(parents=True, exist_ok=True)
    images = {"icon.png": draw_icon(256), "icon@2x.png": draw_icon(512)}
    for theme in (LIGHT, DARK):
        for height, suffix in ((128, ""), (256, "@2x")):
            images[f"{theme.prefix}logo{suffix}.png"] = draw_logo(
                height, theme, args.bold, args.regular
            )
    for name, image in images.items():
        image.save(args.out / name, optimize=True)
        print(f"{name}: {image.width}x{image.height}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
