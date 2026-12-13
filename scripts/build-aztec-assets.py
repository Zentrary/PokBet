#!/usr/bin/env python3
"""Split the Aztec art pack into the individual files the board loads.

The pack in the operator's Drive folder ships as merged sheets: one 210×210 canvas holding every
symbol, digit sheets holding 0–9 in one image, four-height tile stacks (`*_block_a..d`) and the
expanding wild (`s_wild_a..d`). Nothing in it is named for what it is. This script does the split
once and writes a normalised set to `public/games/aztec/`:

    sym-<name>.webp    one square 256×256 file per reel symbol, trimmed to its content and
                       re-centred, so a designer can edit any single symbol on its own
    frame-gold/silver  the payment highlight tiles (5-of-a-kind / 4-of-a-kind)
    bg-landscape       1280-wide backdrop for the cabinet
    bg-portrait        720-wide backdrop for the phone view
    logo-th/en         the two localised title locks, trimmed to 640px tall
    tile               512×512 lobby tile
    feature-buy        540×960 feature-buy art

Usage (raw downloads are not committed — put them in ./google_drive first):

    pip install --break-system-packages pillow
    python3 scripts/build-aztec-assets.py
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "google_drive"
OUT = ROOT / "public" / "games" / "aztec"

# source file -> output name. The pack's names are `treasures-of-aztec_<id>.png`.
SYMBOLS = {
    "lady": "treasures-of-aztec_lady1.png",
    "mask-red": "treasures-of-aztec_h_red_mask_a.png",
    "mask-violet": "treasures-of-aztec_h_redviolet_mask_a.png",
    "mask-purple": "treasures-of-aztec_h_purple_mask_a.png",
    "mask-brown": "treasures-of-aztec_h_brown_mask_a.png",
    "flower": "treasures-of-aztec_h_flower_a.png",
    "grass": "treasures-of-aztec_h_grass_a.png",
    "a": "treasures-of-aztec_l_a.png",
    "k": "treasures-of-aztec_l_k.png",
    "q": "treasures-of-aztec_l_q.png",
    "j": "treasures-of-aztec_l_j.png",
    "t10": "treasures-of-aztec_l_10.png",
    "wild": "treasures-of-aztec_s_wild_a_en.png",
    "scatter": "treasures-of-aztec_s_scatter_a_en.png",
}


def write(image: Image.Image, name: str, quality: int = 88) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    image.save(OUT / name, "WEBP", quality=quality, method=6)


def trimmed(path: str) -> Image.Image:
    image = Image.open(SRC / path).convert("RGBA")
    box = image.getbbox()
    return image.crop(box) if box else image


def square_symbol(path: str, size: int = 256, pad: float = 0.06) -> Image.Image:
    """Trim to content, scale to fit, then centre on a square canvas so every tile lines up."""
    glyph = trimmed(path)
    w, h = glyph.size
    scale = (size * (1 - pad * 2)) / max(w, h)
    glyph = glyph.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.alpha_composite(glyph, ((size - glyph.width) // 2, (size - glyph.height) // 2))
    return canvas


def main() -> None:
    for name, source in SYMBOLS.items():
        write(square_symbol(source), f"sym-{name}.webp")

    for name, source in {
        "gold": "treasures-of-aztec_s_gold_frame.png",
        "silver": "treasures-of-aztec_s_silver_frame.png",
    }.items():
        write(trimmed(source).resize((256, 216), Image.LANCZOS), f"frame-{name}.webp")

    background = Image.open(SRC / "treasures-of-aztec_background-landscape-1.jpg").convert("RGB")
    write(background.resize((1280, round(background.height * 1280 / background.width)), Image.LANCZOS),
          "bg-landscape.webp", 82)

    portrait = Image.open(SRC / "treasures-of-aztec_background-portrait-1.jpg").convert("RGB")
    write(portrait.resize((720, round(portrait.height * 720 / portrait.width)), Image.LANCZOS),
          "bg-portrait.webp", 78)

    for lang, source in {
        "th": "treasures-of-aztec_logo_th.png",
        "en": "treasures-of-aztec_logo_en.png",
    }.items():
        logo = trimmed(source)
        write(logo.resize((round(logo.width * 640 / logo.height), 640), Image.LANCZOS),
              f"logo-{lang}.webp", 90)

    tile = Image.open(SRC / "treasure-of-aztec_web_banner_500_500_en.jpg").convert("RGB")
    write(tile.resize((512, 512), Image.LANCZOS), "tile.webp", 82)

    buy = Image.open(SRC / "treasure-of-aztec_feature-buy1_en.jpg").convert("RGB")
    write(buy.resize((540, 960), Image.LANCZOS), "feature-buy.webp", 78)

    total = sum(f.stat().st_size for f in OUT.glob("*.webp"))
    print(f"{len(list(OUT.glob('*.webp')))} files, {total / 1024:.0f} KB -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
