#!/usr/bin/env python3
"""Build Amazon Appstore listing images for Tuned (Fire tablet + Fire TV).

Sources: docs/branding mark, Roborazzi / blog / Play listing demo screens (sample data only).
Run from the repo root:  python3 docs/amazon-store/generate.py
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parent / "assets"
FONT_BOLD = ROOT / "docs/play-store/fonts/Roboto-Bold.ttf"
FONT_BLACK = ROOT / "docs/play-store/fonts/Roboto-Black.ttf"

# Channel-stack paths from docs/branding/icon.svg (viewBox 0 0 108 108).
MARK_PATHS = [
    (
        "#8466FF",
        [
            (33.89, 37.13),
            (33.10, 37.00),
            (32.30, 37.08),
            (31.56, 37.37),
            (30.91, 37.84),
            (30.42, 38.47),
            (30.11, 39.21),
            (30.00, 40.00),
            (30.00, 68.00),
            (30.11, 68.79),
            (30.42, 69.53),
            (30.91, 70.16),
            (31.56, 70.63),
            (32.30, 70.92),
            (33.10, 71.00),
            (33.89, 70.87),
            (34.61, 70.53),
            (37.84, 68.47),
            (37.82, 68.29),
            (37.80, 68.00),
            (37.80, 40.00),
            (37.82, 39.71),
            (37.84, 39.53),
            (34.61, 37.47),
        ],
    ),
    (
        "#5FF5DA",
        [
            (43.89, 37.13),
            (43.10, 37.00),
            (42.30, 37.08),
            (41.56, 37.37),
            (40.91, 37.84),
            (40.42, 38.47),
            (40.11, 39.21),
            (40.00, 40.00),
            (40.00, 68.00),
            (40.11, 68.79),
            (40.42, 69.53),
            (40.91, 70.16),
            (41.56, 70.63),
            (42.30, 70.92),
            (43.10, 71.00),
            (43.89, 70.87),
            (44.61, 70.53),
            (47.84, 68.47),
            (47.82, 68.29),
            (47.80, 68.00),
            (47.80, 40.00),
            (47.82, 39.71),
            (47.84, 39.53),
            (44.61, 37.47),
        ],
    ),
    (
        "#FFFFFF",
        [
            (54.61, 37.47),
            (53.89, 37.13),
            (53.10, 37.00),
            (52.30, 37.08),
            (51.56, 37.37),
            (50.91, 37.84),
            (50.42, 38.47),
            (50.11, 39.21),
            (50.00, 40.00),
            (50.00, 68.00),
            (50.11, 68.79),
            (50.42, 69.53),
            (50.91, 70.16),
            (51.56, 70.63),
            (52.30, 70.92),
            (53.10, 71.00),
            (53.89, 70.87),
            (54.61, 70.53),
            (76.61, 56.53),
            (77.19, 56.05),
            (77.63, 55.44),
            (77.91, 54.75),
            (78.00, 54.00),
            (77.91, 53.25),
            (77.63, 52.56),
            (77.19, 51.95),
            (76.61, 51.47),
        ],
    ),
]

INK_TOP = (0x26, 0x21, 0x3A)
INK_BOT = (0x0B, 0x0A, 0x10)


def ink_gradient(size: tuple[int, int]) -> Image.Image:
    w, h = size
    img = Image.new("RGB", size)
    px = img.load()
    for y in range(h):
        for x in range(w):
            t = (x / max(w - 1, 1) + y / max(h - 1, 1)) / 2.0
            px[x, y] = tuple(int(a + (b - a) * t) for a, b in zip(INK_TOP, INK_BOT))
    return img


def draw_mark(draw: ImageDraw.ImageDraw, ox: float, oy: float, scale: float) -> None:
    for colour, points in MARK_PATHS:
        pts = [(ox + x * scale, oy + y * scale) for x, y in points]
        draw.polygon(pts, fill=colour)


def square_icon(size: int) -> Image.Image:
    """Full-bleed mark on ink (no rounded corners — Amazon guideline)."""
    img = ink_gradient((size, size))
    draw = ImageDraw.Draw(img)
    scale = size / 108.0
    draw_mark(draw, 0.0, 0.0, scale)
    # Keep an alpha channel so the Console's "PNG with transparency" slot accepts it,
    # while every pixel is opaque (edge-to-edge key art).
    return img.convert("RGBA")


def firetv_icon() -> Image.Image:
    """1280×720 App Icon from the official TV banner (2×), no transparency."""
    banner = Image.open(ROOT / "docs/branding/tv-banner-640.png").convert("RGB")
    return banner.resize((1280, 720), Image.Resampling.LANCZOS)


def promotional_1024x500() -> Image.Image:
    """1024×500 promo: same layout as Play's feature graphic, Fire TV wording."""
    img = ink_gradient((1024, 500))
    draw = ImageDraw.Draw(img)
    # Soft violet glow behind the copy (like the Play graphic).
    glow = Image.new("RGBA", (1024, 500), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    for r, a in ((420, 28), (320, 40), (220, 55)):
        gd.ellipse((560 - r, 250 - r, 560 + r, 250 + r), fill=(0x6D, 0x4A, 0xFF, a))
    img = Image.alpha_composite(img.convert("RGBA"), glow).convert("RGB")
    draw = ImageDraw.Draw(img)

    # App icon tile (rounded) on the left — ≥50 px from edges.
    tile = square_icon(280).convert("RGBA")
    # Mask to a rounded square for the promo only (listing icons stay full-bleed).
    mask = Image.new("L", (280, 280), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, 279, 279), radius=56, fill=255)
    tile.putalpha(mask)
    img_rgba = img.convert("RGBA")
    img_rgba.paste(tile, (64, 110), tile)
    img = img_rgba.convert("RGB")
    draw = ImageDraw.Draw(img)

    title = ImageFont.truetype(str(FONT_BLACK if FONT_BLACK.exists() else FONT_BOLD), 72)
    sub = ImageFont.truetype(str(FONT_BOLD), 32)
    draw.text((400, 175), "Built for speed", font=title, fill="#FFFFFF", anchor="ls")
    draw.text((400, 270), "IPTV player for Fire TV", font=sub, fill="#B8A8E8", anchor="ls")
    draw.rectangle((400, 320, 472, 326), fill="#00C2A8")
    return img


def fit_cover(src: Image.Image, size: tuple[int, int]) -> Image.Image:
    """Scale to cover, centre-crop, force opaque RGB."""
    tw, th = size
    img = src.convert("RGB")
    sw, sh = img.size
    scale = max(tw / sw, th / sh)
    nw, nh = int(sw * scale + 0.5), int(sh * scale + 0.5)
    img = img.resize((nw, nh), Image.Resampling.LANCZOS)
    left = (nw - tw) // 2
    top = (nh - th) // 2
    return img.crop((left, top, left + tw, top + th))


def fit_exact(src: Image.Image, size: tuple[int, int]) -> Image.Image:
    """Stretch-free: letterbox onto ink if aspect differs (prefer cover for screenshots)."""
    return fit_cover(src, size)


def firetv_background(shot: Image.Image) -> Image.Image:
    """1920×1080 background: app imagery on the right, no logo/title (Amazon rule)."""
    base = ink_gradient((1920, 1080))
    # Crop the right ~70% of a TV screenshot so the rail/logo aren't the focus.
    src = shot.convert("RGB")
    sw, sh = src.size
    crop = src.crop((int(sw * 0.22), 0, sw, sh))
    panel = fit_cover(crop, (1220, 1000))
    fade = Image.new("L", panel.size)
    fp = fade.load()
    pw, ph = panel.size
    for x in range(pw):
        a = 0 if x < pw * 0.04 else min(255, int(255 * (x - pw * 0.04) / (pw * 0.12)))
        for y in range(ph):
            # Soften top/bottom slightly for the Fire TV chrome.
            edge_y = min(y, ph - 1 - y)
            ya = 255 if edge_y > 40 else int(255 * edge_y / 40)
            fp[x, y] = min(a, ya)
    placed = Image.new("RGB", (1920, 1080))
    placed.paste(base)
    # Right-biased into the 1214×830 safe zone.
    placed.paste(panel, (640, 40), fade)
    return placed


def save(img: Image.Image, name: str) -> Path:
    path = OUT / name
    img.save(path, format="PNG", optimize=True)
    print(f"wrote {path.relative_to(ROOT)} ({img.size[0]}×{img.size[1]} {img.mode})")
    return path


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)

    icon512 = square_icon(512)
    save(icon512, "tablet-icon-512.png")
    # Downsample for cleaner edges than drawing polygons at 114 px.
    save(icon512.resize((114, 114), Image.Resampling.LANCZOS), "tablet-icon-114.png")
    save(promotional_1024x500(), "tablet-promo-1024x500.png")
    save(firetv_icon(), "firetv-icon-1280x720.png")

    # Tablet screenshots (allowed sizes; demo playlist only).
    tablet_shots = [
        ("tablet-shot-01-live.png", ROOT / "devices/public/blog/img/guides/live-tv-tablet.webp", (1280, 800)),
        ("tablet-shot-02-home.png", ROOT / "docs/play-store/assets/tablet-01.png", (1920, 1200)),
        ("tablet-shot-03-live-tv.png", ROOT / "app/build/outputs/roborazzi/browse-live-tv-tv.png", (1920, 1080)),
        ("tablet-shot-04-shows.png", ROOT / "app/build/outputs/roborazzi/browse-show-tv.png", (1920, 1080)),
        ("tablet-shot-05-guide.png", ROOT / "devices/public/blog/img/guides/browse-guide-grid-tv.webp", (1920, 1080)),
        ("tablet-shot-06-player.png", ROOT / "docs/play-store/assets/phone-09-player-landscape.png", (1920, 1080)),
    ]
    for name, src, size in tablet_shots:
        save(fit_exact(Image.open(src), size), name)

    # Fire TV screenshots — must be exactly 1920×1080, opaque.
    firetv_shots = [
        ("firetv-shot-01-live.png", ROOT / "app/build/outputs/roborazzi/browse-live-tv-tv.png"),
        ("firetv-shot-02-shows.png", ROOT / "app/build/outputs/roborazzi/browse-show-tv.png"),
        ("firetv-shot-03-guide.png", ROOT / "devices/public/blog/img/guides/browse-guide-grid-tv.webp"),
        ("firetv-shot-04-welcome.png", ROOT / "devices/public/blog/img/guides/playlist-welcome-tv.webp"),
        ("firetv-shot-05-profiles.png", ROOT / "devices/public/blog/img/guides/browse-profiles-tv.webp"),
        ("firetv-shot-06-search.png", ROOT / "devices/public/blog/img/guides/browse-search-tv.webp"),
        ("firetv-shot-07-player.png", ROOT / "docs/play-store/assets/phone-09-player-landscape.png"),
        ("firetv-shot-08-settings.png", ROOT / "devices/public/blog/img/guides/settings-tv.webp"),
    ]
    shots_rgb: dict[str, Image.Image] = {}
    for name, src in firetv_shots:
        shot = fit_exact(Image.open(src), (1920, 1080))
        save(shot, name)
        shots_rgb[name] = shot

    # Prefer Shows art for the browse background (cinematic posters on the right).
    bg_src = shots_rgb.get("firetv-shot-02-shows.png") or next(iter(shots_rgb.values()))
    save(firetv_background(bg_src), "firetv-background-1920x1080.png")
    print("done")


if __name__ == "__main__":
    main()
