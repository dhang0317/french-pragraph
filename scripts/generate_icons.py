#!/usr/bin/env python3
"""
Programmatically generate all website & PWA icons for L'Atelier de Lecture (法文閱讀器).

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

# Palette harmonized with css/styles.css (--bg-page: #F7F5F0, --accent: #8A2534)
BG_TOP = (249, 246, 239)       # #F9F6EF warm ivory
BG_BOTTOM = (237, 228, 211)    # #EDE4D3 warm parchment
FRAME_STROKE = (212, 198, 174) # #D4C6AE muted gold-taupe
BOOK_COVER = (138, 37, 52)     # #8A2534 bordeaux (--accent)
BOOK_COVER_DARK = (104, 24, 37)# #681825 deeper bordeaux
PAGE_LIGHT = (255, 253, 249)   # #FFFDF9 crisp paper
PAGE_SHADE = (244, 237, 225)   # #F4EDE1 inner spine shade
TEXT_LINE_MAIN = (138, 37, 52) # #8A2534
TEXT_LINE_SUB = (182, 165, 141)# #B6A58D
FRENCH_NAVY = (38, 66, 107)    # #26426B muted French blue
FRENCH_WHITE = (250, 248, 243) # #FAF8F3
FRENCH_RED = (164, 46, 58)     # #A42E3A muted French red
SHADOW_COLOR = (74, 46, 36, 34)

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


def create_gradient_bg(size: int, rounded: bool = True) -> Image.Image:
    """Create a vertical warm parchment gradient background."""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    grad = Image.new("RGBA", (size, size))
    px = grad.load()
    for y in range(size):
        t = y / max(size - 1, 1)
        r = int(BG_TOP[0] + (BG_BOTTOM[0] - BG_TOP[0]) * t)
        g = int(BG_TOP[1] + (BG_BOTTOM[1] - BG_TOP[1]) * t)
        b = int(BG_TOP[2] + (BG_BOTTOM[2] - BG_TOP[2]) * t)
        for x in range(size):
            px[x, y] = (r, g, b, 255)

    if rounded:
        mask = Image.new("L", (size, size), 0)
        mdraw = ImageDraw.Draw(mask)
        radius = int(size * 0.22)
        mdraw.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
        img.paste(grad, (0, 0), mask)
    else:
        img = grad
    return img


def render_icon(final_size: int, *, rounded: bool = True, content_scale: float = 1.0) -> Image.Image:
    """
    Render the icon at 4x supersampling and downsample with LANCZOS for crisp edges.
    """
    ss = 4
    S = final_size * ss
    img = create_gradient_bg(S, rounded=rounded)
    draw = ImageDraw.Draw(img, "RGBA")

    # Coordinate helper: maps 512-space coordinates with optional safe-zone scaling
    cx_base = 256.0
    cy_base = 256.0
    scale = (S / 512.0) * content_scale

    def pt(x: float, y: float) -> tuple[float, float]:
        return (
            (S / 2.0) + (x - cx_base) * scale,
            (S / 2.0) + (y - cy_base) * scale,
        )

    def sc(v: float) -> float:
        return v * scale

    # Subtle inner border frame (only on standard rounded icons)
    if rounded and content_scale >= 0.95:
        pad = int(S * 0.055)
        draw.rounded_rectangle(
            (pad, pad, S - pad, S - pad),
            radius=int(S * 0.175),
            outline=FRAME_STROKE + (180,),
            width=max(1, int(S * 0.008)),
        )

    # Soft drop shadow under the open book
    draw.rounded_rectangle(
        (*pt(86, 152), *pt(426, 386)),
        radius=sc(24),
        fill=SHADOW_COLOR,
    )

    # Book hard cover (burgundy backing)
    draw.rounded_rectangle(
        (*pt(82, 144), *pt(430, 376)),
        radius=sc(22),
        fill=BOOK_COVER,
    )
    # Subtle darker bottom edge of cover for depth
    draw.rounded_rectangle(
        (*pt(82, 354), *pt(430, 376)),
        radius=sc(14),
        fill=BOOK_COVER_DARK,
    )

    # Left page
    draw.rounded_rectangle(
        (*pt(98, 130), *pt(256, 356)),
        radius=sc(14),
        fill=PAGE_LIGHT,
        outline=FRAME_STROKE,
        width=max(1, int(sc(3))),
    )
    # Right page
    draw.rounded_rectangle(
        (*pt(256, 130), *pt(414, 356)),
        radius=sc(14),
        fill=PAGE_LIGHT,
        outline=FRAME_STROKE,
        width=max(1, int(sc(3))),
    )

    # Subtle inner spine shading
    draw.rectangle((*pt(242, 133), *pt(256, 353)), fill=PAGE_SHADE)
    draw.rectangle((*pt(256, 133), *pt(270, 353)), fill=(250, 246, 238, 255))
    # Center spine crease line
    draw.line((*pt(256, 132), *pt(256, 356)), fill=FRAME_STROKE, width=max(1, int(sc(3))))

    # French tricolor bookmark ribbon peeking from top-left of the spine
    ribbon_x = 132
    ribbon_w = 12
    ribbon_top = 112
    ribbon_bot = 178
    for idx, color in enumerate((FRENCH_NAVY, FRENCH_WHITE, FRENCH_RED)):
        x0 = ribbon_x + idx * ribbon_w
        x1 = x0 + ribbon_w
        draw.rectangle((*pt(x0, ribbon_top), *pt(x1, ribbon_bot)), fill=color)
    # Bookmark notch (V-cutout at bottom of ribbon)
    draw.polygon(
        [
            pt(ribbon_x, ribbon_bot),
            pt(ribbon_x + ribbon_w * 1.5, ribbon_bot - 12),
            pt(ribbon_x + ribbon_w * 3, ribbon_bot),
        ],
        fill=PAGE_LIGHT,
    )

    # Left page editorial text lines
    lines = [
        (126, 214, 224, TEXT_LINE_MAIN, 10),
        (126, 246, 228, TEXT_LINE_SUB, 8),
        (126, 274, 218, TEXT_LINE_SUB, 8),
        (126, 302, 200, TEXT_LINE_SUB, 8),
    ]
    for x0, y, x1, color, w in lines:
        r = sc(w / 2.0)
        draw.rounded_rectangle((*pt(x0, y - w / 2), *pt(x1, y + w / 2)), radius=r, fill=color)

    # Right page serif monogram "Fr"
    font_size = max(10, int(sc(104)))
    font = load_serif_font(font_size)
    text = "Fr"
    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    tx, ty = pt(336, 240)
    draw.text(
        (tx - tw / 2 - bbox[0], ty - th / 2 - bbox[1]),
        text,
        font=font,
        fill=BOOK_COVER,
    )

    # Small decorative burgundy underline beneath "Fr"
    draw.rounded_rectangle(
        (*pt(304, 298), *pt(368, 305)),
        radius=sc(3.5),
        fill=(138, 37, 52, 160),
    )

    return img.resize((final_size, final_size), Image.Resampling.LANCZOS)


def generate_svg() -> str:
    return """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f9f6ef"/>
      <stop offset="100%" stop-color="#ede4d3"/>
    </linearGradient>
    <filter id="shadow" x="-10%" y="-10%" width="120%" height="125%">
      <feDropShadow dx="0" dy="8" stdDeviation="8" flood-color="#4a2e24" flood-opacity="0.14"/>
    </filter>
  </defs>

  <!-- Warm parchment squircle background -->
  <rect width="512" height="512" rx="112" fill="url(#bg)"/>
  <rect x="28" y="28" width="456" height="456" rx="90" fill="none" stroke="#d4c6ae" stroke-width="4" stroke-opacity="0.7"/>

  <!-- Open book -->
  <g filter="url(#shadow)">
    <!-- Burgundy hardcover -->
    <rect x="82" y="144" width="348" height="232" rx="22" fill="#8a2534"/>
    <rect x="82" y="354" width="348" height="22" rx="11" fill="#681825"/>

    <!-- Left & Right pages -->
    <rect x="98" y="130" width="158" height="226" rx="14" fill="#fffdf9" stroke="#d4c6ae" stroke-width="3"/>
    <rect x="256" y="130" width="158" height="226" rx="14" fill="#fffdf9" stroke="#d4c6ae" stroke-width="3"/>

    <!-- Spine shading & crease -->
    <rect x="242" y="133" width="14" height="220" fill="#f4ede1"/>
    <rect x="256" y="133" width="14" height="220" fill="#faf6ee"/>
    <line x1="256" y1="132" x2="256" y2="356" stroke="#d4c6ae" stroke-width="3"/>
  </g>

  <!-- French tricolor bookmark ribbon -->
  <g>
    <rect x="132" y="112" width="12" height="66" fill="#26426b"/>
    <rect x="144" y="112" width="12" height="66" fill="#faf8f3"/>
    <rect x="156" y="112" width="12" height="66" fill="#a42e3a"/>
    <polygon points="132,178 150,166 168,178" fill="#fffdf9"/>
  </g>

  <!-- Left page editorial text lines -->
  <rect x="126" y="209" width="98" height="10" rx="5" fill="#8a2534"/>
  <rect x="126" y="242" width="102" height="8" rx="4" fill="#b6a58d"/>
  <rect x="126" y="270" width="92" height="8" rx="4" fill="#b6a58d"/>
  <rect x="126" y="298" width="74" height="8" rx="4" fill="#b6a58d"/>

  <!-- Right page Fr monogram -->
  <text x="336" y="274" text-anchor="middle" font-family="Georgia, 'Liberation Serif', 'Times New Roman', serif" font-size="104" font-weight="bold" fill="#8a2534">Fr</text>
  <rect x="304" y="298" width="64" height="7" rx="3.5" fill="#8a2534" fill-opacity="0.62"/>
</svg>
"""


def main() -> None:
    ICONS_DIR.mkdir(parents=True, exist_ok=True)

    # 1. SVG icon
    svg_path = ICONS_DIR / "icon.svg"
    svg_path.write_text(generate_svg(), encoding="utf-8")

    # 2. Standard PWA PNG icons (opaque full-bleed square; OS applies its own mask)
    render_icon(512, rounded=False, content_scale=0.92).convert("RGB").save(ICONS_DIR / "icon-512.png")
    render_icon(192, rounded=False, content_scale=0.92).convert("RGB").save(ICONS_DIR / "icon-192.png")

    # 3. Maskable PWA icon (full-bleed square, 80% safe-zone scaling)
    render_icon(512, rounded=False, content_scale=0.80).convert("RGB").save(ICONS_DIR / "icon-maskable-512.png")

    # 4. Apple Touch Icon (180x180 full-bleed square; iOS applies its own corner mask)
    render_icon(180, rounded=False, content_scale=0.92).convert("RGB").save(ICONS_DIR / "apple-touch-icon.png")

    # 5. Browser favicons
    fav32 = render_icon(32, rounded=True, content_scale=1.06)
    fav16 = render_icon(16, rounded=True, content_scale=1.08)
    fav32.save(ICONS_DIR / "favicon-32.png")
    fav16.save(ICONS_DIR / "favicon-16.png")

    # 6. Multi-size favicon.ico at repo root
    fav32.save(ROOT / "favicon.ico", format="ICO", sizes=[(16, 16), (32, 32)])

    print("Generated icons successfully:")
    for p in sorted(ICONS_DIR.iterdir()):
        print(f"  - {p.relative_to(ROOT)} ({p.stat().st_size} bytes)")
    print(f"  - favicon.ico ({(ROOT / 'favicon.ico').stat().st_size} bytes)")


if __name__ == "__main__":
    main()
