#!/usr/bin/env python3
"""
Programmatically generate sharp, high-contrast website & PWA icons for L'Atelier de Lecture (法文閱讀器).

Design:
  - Bold French Bordeaux (#7E1F2E) background (matches site --accent)
  - Crisp pure-white (#FFFFFF) stylized page/book-card emblem
  - Large, razor-sharp serif "Fr" monogram + bold French tricolor accent bar
  - Zero tiny thin lines or low-contrast strokes so it stays crystal-clear at 16px–512px

Outputs:
  - icons/icon.svg
  - icons/icon-512.png
  - icons/icon-192.png
  - icons/icon-maskable-512.png
  - icons/apple-touch-icon.png
  - icons/favicon-32.png
  - icons/favicon-16.png
  - favicon.ico
"""

from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ICONS_DIR = ROOT / "icons"

# High-contrast, crisp editorial palette
BG_BORDEAUX = (126, 31, 46)    # #7E1F2E rich French bordeaux
BG_SHADOW = (92, 18, 30)       # #5C121E crisp offset shadow
PAGE_WHITE = (255, 255, 255)   # #FFFFFF pure crisp white
TEXT_BORDEAUX = (126, 31, 46)  # #7E1F2E
FRENCH_BLUE = (29, 62, 114)    # #1D3E72 crisp French navy
FRENCH_WHITE = (232, 226, 216) # #E8E2D8 subtle warm divider on white
FRENCH_RED = (200, 40, 56)     # #C82838 crisp French red

SERIF_FONT_CANDIDATES = [
    "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf",
    "/usr/share/fonts/truetype/freefont/FreeSerifBold.ttf",
]


def load_serif_font(size: int) -> ImageFont.FreeTypeFont:
    for path in SERIF_FONT_CANDIDATES:
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def render_icon(final_size: int, *, rounded: bool = False, content_scale: float = 1.0) -> Image.Image:
    """Render ultra-crisp icon at 4x supersampling and downsample with LANCZOS."""
    ss = 4
    S = max(final_size * ss, 512)
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0) if rounded else BG_BORDEAUX + (255,))
    draw = ImageDraw.Draw(img, "RGBA")

    if rounded:
        draw.rounded_rectangle(
            (0, 0, S - 1, S - 1),
            radius=int(S * 0.22),
            fill=BG_BORDEAUX + (255,),
        )

    cx = S / 2.0
    cy = S / 2.0
    scale = (S / 512.0) * content_scale

    def pt(x: float, y: float) -> tuple[float, float]:
        return (cx + (x - 256.0) * scale, cy + (y - 256.0) * scale)

    def sc(v: float) -> float:
        return v * scale

    # Crisp offset shadow behind the white page card (solid, no blur)
    draw.rounded_rectangle(
        (*pt(108, 102), *pt(420, 434)),
        radius=sc(48),
        fill=BG_SHADOW + (255,),
    )

    # Pure white page card
    draw.rounded_rectangle(
        (*pt(96, 86), *pt(408, 418)),
        radius=sc(48),
        fill=PAGE_WHITE + (255,),
    )

    # Bold serif "Fr" monogram
    font_size = max(12, int(sc(206)))
    font = load_serif_font(font_size)
    text = "Fr"
    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    tx, ty = pt(252, 224)
    draw.text(
        (tx - tw / 2 - bbox[0], ty - th / 2 - bbox[1]),
        text,
        font=font,
        fill=TEXT_BORDEAUX + (255,),
    )

    # Bold French tricolor bar underneath "Fr"
    bar_y0, bar_y1 = 342, 366
    bar_r = sc(12)
    # Left blue pill
    draw.rounded_rectangle((*pt(146, bar_y0), *pt(220, bar_y1)), radius=bar_r, fill=FRENCH_BLUE + (255,))
    draw.rectangle((*pt(204, bar_y0), *pt(220, bar_y1)), fill=FRENCH_BLUE + (255,))
    # Center warm-white block
    draw.rectangle((*pt(220, bar_y0), *pt(284, bar_y1)), fill=FRENCH_WHITE + (255,))
    # Right red pill
    draw.rounded_rectangle((*pt(284, bar_y0), *pt(358, bar_y1)), radius=bar_r, fill=FRENCH_RED + (255,))
    draw.rectangle((*pt(284, bar_y0), *pt(300, bar_y1)), fill=FRENCH_RED + (255,))

    out = img.resize((final_size, final_size), Image.Resampling.LANCZOS)
    return out if rounded else out.convert("RGB")


def generate_svg() -> str:
    return """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <!-- Rich French Bordeaux background -->
  <rect width="512" height="512" rx="112" fill="#7e1f2e"/>

  <!-- Crisp offset shadow -->
  <rect x="108" y="102" width="312" height="332" rx="48" fill="#5c121e"/>

  <!-- Pure white page card -->
  <rect x="96" y="86" width="312" height="332" rx="48" fill="#ffffff"/>

  <!-- Bold serif Fr monogram -->
  <text x="252" y="294" text-anchor="middle" font-family="Georgia, 'Liberation Serif', 'Times New Roman', serif" font-size="206" font-weight="bold" fill="#7e1f2e">Fr</text>

  <!-- Crisp French tricolor bar -->
  <clipPath id="bar-clip">
    <rect x="146" y="342" width="212" height="24" rx="12"/>
  </clipPath>
  <g clip-path="url(#bar-clip)">
    <rect x="146" y="342" width="74" height="24" fill="#1d3e72"/>
    <rect x="220" y="342" width="64" height="24" fill="#e8e2d8"/>
    <rect x="284" y="342" width="74" height="24" fill="#c82838"/>
  </g>
</svg>
"""


def main() -> None:
    ICONS_DIR.mkdir(parents=True, exist_ok=True)

    # 1. SVG icon
    (ICONS_DIR / "icon.svg").write_text(generate_svg(), encoding="utf-8")

    # 2. Standard PWA PNG icons (opaque full-bleed RGB)
    render_icon(512, rounded=False, content_scale=1.0).save(ICONS_DIR / "icon-512.png", "PNG")
    render_icon(192, rounded=False, content_scale=1.0).save(ICONS_DIR / "icon-192.png", "PNG")

    # 3. Maskable PWA icon (80% safe-zone scaling)
    render_icon(512, rounded=False, content_scale=0.80).save(ICONS_DIR / "icon-maskable-512.png", "PNG")

    # 4. Apple Touch Icon (180x180 opaque RGB)
    render_icon(180, rounded=False, content_scale=0.96).save(ICONS_DIR / "apple-touch-icon.png", "PNG")

    # 5. Browser favicons
    fav32 = render_icon(32, rounded=True, content_scale=1.06)
    fav16 = render_icon(16, rounded=True, content_scale=1.10)
    fav32.save(ICONS_DIR / "favicon-32.png", "PNG")
    fav16.save(ICONS_DIR / "favicon-16.png", "PNG")

    # 6. Multi-size favicon.ico at repo root
    fav32.save(ROOT / "favicon.ico", format="ICO", sizes=[(16, 16), (32, 32)])

    print("Generated sharp icons successfully:")
    for p in sorted(ICONS_DIR.iterdir()):
        print(f"  - {p.relative_to(ROOT)} ({p.stat().st_size} bytes)")
    print(f"  - favicon.ico ({(ROOT / 'favicon.ico').stat().st_size} bytes)")


if __name__ == "__main__":
    main()
