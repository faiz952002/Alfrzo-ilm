"""Original Islamic geometric cover illustrations for the category cards (no third-party images).

Palette = the approved Light Blue + Gold design (public/css/app.css).
Each cover is drawn from a Rub el Hizb / star-rosette construction, so every one is different.
Run:  python3 tools/make_islamic_covers.py  ->  writes public/img/islamic/*.webp and manifest.json
"""
import json, math
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public' / 'img' / 'islamic'
W, H, SS = 1200, 800, 2          # draw at 2x, downscale for smooth edges
BG, BG2 = (230, 238, 251), (214, 228, 248)   # light blue
BLUE, DEEP, GOLD, GOLD2, WHITE = (30, 91, 214), (26, 69, 192), (242, 194, 91), (255, 212, 90), (255, 255, 255)

# key, file slug, alt text (English), motif: (folds, star_ratio, rotations)
COVERS = [
    ('farz-wajib-sunnat', 'farz-wajib-sunnat', 'Blue and gold eight-point star rosette on a light blue background', 8, .42, 2),
    ('namaz', 'namaz', 'Dense blue and gold ten-fold star rosette on light blue', 10, .40, 3),
    ('wuzu-taharat', 'wuzu-taharat', 'Twelve-fold blue and gold star rosette with concentric rings on light blue', 12, .30, 1),
    ('roza-ramadan', 'roza-ramadan', 'Blue eight-point star with a gold centre on light blue', 8, .36, 1),
    ('zakat-sadqa', 'zakat-sadqa', 'Six-fold blue and gold star pattern with a gold centre on light blue', 6, .46, 2),
    ('hajj-umrah', 'hajj-umrah', 'Layered blue and gold twelve-fold star rosette on light blue', 12, .44, 4),
    ('daily-sunnat', 'daily-sunnat', 'Blue and gold eight-fold star tile pattern on light blue', 8, .38, 2),
    ('quran-hadith', 'quran-hadith', 'Layered blue and gold ten-fold star rosette on light blue', 10, .34, 2),
    ('dua-zikr', 'dua-zikr', 'Twelve-fold gold and blue star rosette with a ring of gold dots on light blue', 12, .26, 1),
    ('akhlaq-adab', 'akhlaq-adab', 'Symmetric sixteen-fold gold star ornament on light blue', 16, .32, 1),
    ('nikah-family', 'nikah-family', 'Deep blue six-point star with a large gold centre on light blue', 6, .50, 2),
    ('aqeedah-knowledge', 'aqeedah-knowledge', 'Deep blue twelve-point star outlined in gold on light blue', 12, .48, 3),
]

def star_points(cx, cy, r_out, r_in, n, rot):
    pts = []
    for i in range(2 * n):
        r = r_out if i % 2 == 0 else r_in
        a = rot + math.pi * i / n
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts

def draw_cover(folds, ratio, rotations, accent):
    img = Image.new('RGB', (W * SS, H * SS), BG)
    d = ImageDraw.Draw(img)
    # soft vertical gradient
    for y in range(H * SS):
        t = y / (H * SS)
        c = tuple(int(BG[i] * (1 - t) + BG2[i] * t) for i in range(3))
        d.line([(0, y), (W * SS, y)], fill=c)
    cx, cy = W * SS / 2, H * SS / 2
    R = 330 * SS
    lw = 3 * SS
    # concentric guide rings
    for k in range(1, 4):
        d.ellipse([cx - R * k / 3, cy - R * k / 3, cx + R * k / 3, cy + R * k / 3], outline=(190, 208, 240), width=lw)
    # interlaced stars: rotations layered, each rotated by pi/(folds*rotations)
    r_out = R * 0.85
    r_in = r_out * ratio
    for j in range(rotations):
        rot = math.pi * j / (folds * max(rotations, 1))
        d.polygon(star_points(cx, cy, r_out, r_in, folds, rot), outline=BLUE, width=lw * 2)
    # inner blue star filled, gold outline on top
    d.polygon(star_points(cx, cy, r_in * 0.9, r_in * 0.9 * ratio, folds, 0), fill=DEEP)
    d.polygon(star_points(cx, cy, r_out * 0.98, r_in * 0.98, folds, math.pi / folds), outline=accent, width=lw * 3)
    # gold centre disc and small ring of dots
    rc = r_in * 0.42
    d.ellipse([cx - rc, cy - rc, cx + rc, cy + rc], fill=accent)
    d.ellipse([cx - rc * .5, cy - rc * .5, cx + rc * .5, cy + rc * .5], fill=GOLD2)
    for i in range(folds * 2):
        a = 2 * math.pi * i / (folds * 2)
        x, y = cx + R * 0.62 * math.cos(a), cy + R * 0.62 * math.sin(a)
        s = 9 * SS
        d.ellipse([x - s, y - s, x + s, y + s], fill=accent)
    return img.resize((W, H), Image.LANCZOS)

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = []
    for key, slug, alt, folds, ratio, rots in COVERS:
        accent = GOLD if folds % 4 == 0 else GOLD2
        img = draw_cover(folds, ratio, rots, accent)
        name = f'cat-{slug}.webp'
        img.save(OUT / name, 'WEBP', quality=82, method=6)
        manifest.append({'key': key, 'file': f'/img/islamic/{name}', 'alt': alt,
                         'source': 'Original geometric illustration created for this project (no third-party image)',
                         'licence': 'Project-owned'})
    (OUT / 'manifest.json').write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(f'wrote {len(manifest)} covers to {OUT}')

if __name__ == '__main__':
    main()
