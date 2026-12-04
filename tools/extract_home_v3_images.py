"""Cut the home-page images out of the third approved mockup (design/home-mockup-v3.png, 1024 x 1536, light blue).

- logo, hero banner and the Premium button are used as drawn (their English text stays in the picture; the app
  adds the same text for screen readers and makes the buttons clickable).
- category tiles: the printed two-line label is painted out; the app draws the label itself (Hindi / English).
  Empty tiles in each colour are made for categories that have no picture (the app adds their emoji).
- the "Our Scholars" photos and the reel thumbnails of the mockup are NOT used: the app shows the verified
  scholars and the published reels from the database.
Run:  python3 tools/extract_home_v3_images.py   ->  writes public/img/home3/*
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC, OUT = ROOT / 'design' / 'home-mockup-v3.png', ROOT / 'public' / 'img' / 'home3'


def hfill(im, x0, x1, y0, y1):
    """Paint rows y0..y1 between x0 and x1 with, per row, a left-to-right blend of the tile's own edge colours
    (the tiles are plain gradients there, so the label disappears without smearing the picture above it)."""
    px = im.load()
    for y in range(y0, y1):
        a = [sum(px[x0 + k, y][c] for k in range(3)) / 3 for c in range(3)]
        b = [sum(px[x1 - 1 - k, y][c] for k in range(3)) / 3 for c in range(3)]
        for x in range(x0, x1):
            t = (x - x0) / (x1 - x0)
            px[x, y] = tuple(int(a[c] + (b[c] - a[c]) * t) for c in range(3))
    band = im.crop((x0, y0 - 3, x1, y1 + 3)).filter(ImageFilter.GaussianBlur(3))
    im.paste(band.crop((3, 3, band.width - 3, band.height - 3)), (x0 + 3, y0))


def save(im, name, q=88):
    if name.endswith('.png'):
        im.save(OUT / name, optimize=True)
    else:
        im.convert('RGB').save(OUT / name, quality=q, optimize=True, progressive=True)
    print(f'{name:22s} {im.size[0]}x{im.size[1]}')


def unbg(im, ref, soft=26, hard=60):
    """Make the light-blue page background transparent (distance to the local background colour)."""
    im = im.convert('RGBA'); px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, _ = px[x, y]
            d = ((r - ref[0]) ** 2 + (g - ref[1]) ** 2 + (b - ref[2]) ** 2) ** .5
            a = 0 if d < soft else 255 if d > hard else int((d - soft) * 255 / (hard - soft))
            px[x, y] = (r, g, b, a)
    return im


BLANK = {'aqeedah': 'green', 'quran': 'blue', 'namaz': 'purple', 'fiqh': 'orange', 'health': 'red', 'knowledge': 'teal'}
TILES = ['aqeedah', 'quran', 'namaz', 'dua', 'fiqh', 'family', 'health', 'hajj', 'calendar', 'knowledge']
COLS = [(22, 214), (227, 414), (425, 609), (620, 806), (817, 1004)]
ROWS = [(617, 767, 86, 140), (774, 920, 83, 136)]   # y0, y1, label from, label to (inside the tile)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    m = Image.open(SRC).convert('RGB')
    assert m.size == (1024, 1536), m.size

    save(unbg(m.crop((236, 12, 390, 138)), m.getpixel((236, 70))), 'logo.png')
    save(m.crop((14, 142, 1010, 466)), 'hero.jpg', 86)

    # Premium button: a gold circle, everything outside it transparent
    p = m.crop((900, 48, 1004, 132)).convert('RGBA')
    mask = Image.new('L', (p.width * 4, p.height * 4), 0)
    ImageDraw.Draw(mask).ellipse((10, 4, p.width * 4 - 10, p.height * 4 - 4), fill=255)
    p.putalpha(mask.resize(p.size, Image.LANCZOS))
    save(p, 'premium.png')

    for i, name in enumerate(TILES):
        y0, y1, l0, l1 = ROWS[i // 5]
        x0, x1 = COLS[i % 5]
        t = m.crop((x0, y0, x1, y1)).copy()
        hfill(t, 14, t.width - 14, l0, l1)
        save(t, f'cat-{name}.jpg', 88)
        # one empty tile per colour (green, blue, purple, orange/red, teal) for categories without a picture
        if name in BLANK:
            b = m.crop((x0, y0, x1, y1)).copy()
            hfill(b, 14, b.width - 14, 12, l1)
            save(b, f'cat-blank-{BLANK[name]}.jpg', 88)


if __name__ == '__main__':
    main()
