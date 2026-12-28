"""Cut the pictures of the home page out of the owner's sixth design (design/home-mockup-v6.png, 941 x 1672).

Only pictures are taken: the photos of the cards with their round signs, the banner, the reminder's mosque, the logo and the
icons. Titles, buttons and arrows are drawn by the page itself (js/pages/home.js), so the printed words are painted out
of the banner and of the reminder: those places are filled smoothly from the pixels around them.

Run:  python3 tools/extract_home_v6.py [enlarged.png]   ->  public/img/home9/*.webp
      enlarged.png is the same picture four times as large (Real-ESRGAN x4plus); the result is a mix of it and of the
      picture itself, so that edges are sharp and nothing is invented. Needs numpy and Pillow.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public/img/home9'
OUT.mkdir(parents=True, exist_ok=True)
SRC = Image.open(ROOT / 'design/home-mockup-v6.png').convert('RGB')
K = 4
BIG = SRC.resize((SRC.width * K, SRC.height * K), Image.LANCZOS)
if len(sys.argv) > 1:
    e = Image.open(sys.argv[1]).convert('RGB')
    assert e.size == BIG.size, e.size
    BIG = Image.blend(BIG, e, 0.8)


def cut(x0, y0, x1, y1):
    return BIG.crop(tuple(round(v * K) for v in (x0, y0, x1, y1)))


def fill(im, boxes, pad=0):
    """Replace the boxes (in pixels of im) by a smooth surface that continues what is around them."""
    a = None
    for step in (64, 32, 16, 8):                # from coarse to fine, so that the colours of the edges reach the middle
        w, h = -(-im.width // step), -(-im.height // step)
        fine = np.asarray(im.resize((w, h), Image.BOX)).astype(float)
        hole = np.zeros((h, w), bool)
        for x0, y0, x1, y1 in boxes:
            hole[max(0, int((y0 - pad) // step)):int(-(-(y1 + pad) // step)), max(0, int((x0 - pad) // step)):int(-(-(x1 + pad) // step))] = True
        before = fine[~hole].mean(0) if a is None else np.stack([np.asarray(Image.fromarray(a[:, :, c].astype(np.float32)).resize((w, h), Image.BILINEAR)) for c in range(3)], 2)[hole]
        a = fine
        a[hole] = before
        for _ in range(500):                    # heat equation inside the holes
            p = np.pad(a, ((1, 1), (1, 1), (0, 0)), 'edge')
            a[hole] = ((p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 4)[hole]
    smooth = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).resize(im.size, Image.BICUBIC)
    grain = np.random.default_rng(1).normal(0, 1.2, (im.height, im.width, 1))
    smooth = Image.fromarray(np.clip(np.asarray(smooth) + grain, 0, 255).astype(np.uint8))
    mask = Image.fromarray((hole * 255).astype(np.uint8)).resize(im.size, Image.NEAREST).filter(ImageFilter.GaussianBlur(step))
    return Image.composite(smooth, im, mask)


def save(im, name, w, q=82):
    im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    im.save(OUT / f'{name}.webp', quality=q, method=6)
    print(name, im.size, (OUT / f'{name}.webp').stat().st_size)


def loose(x0, y0, x1, y1, tol=26, inside=()):
    """A sign on a plain light ground: the ground around it becomes transparent (what it encloses stays)."""
    im = cut(x0, y0, x1, y1)
    a = np.asarray(im).astype(float)
    ground = np.median(np.concatenate([a[:6].reshape(-1, 3), a[-6:].reshape(-1, 3), a[:, :6].reshape(-1, 3), a[:, -6:].reshape(-1, 3)]), 0)
    far = np.abs(a - ground).max(2)
    seed = Image.fromarray(((far < tol) * 255).astype(np.uint8)).copy()   # (a copy: the array itself cannot be written)
    for p in [(0, 0), (im.width - 1, 0), (0, im.height - 1), (im.width - 1, im.height - 1), *[(int((x - x0) * K), int((y - y0) * K)) for x, y in inside]]:
        if seed.getpixel(p) == 255:
            ImageDraw.floodfill(seed, p, 128)
    out = np.asarray(seed) == 128
    alpha = Image.fromarray(((~out) * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.6))
    im.putalpha(alpha)
    return im


def main():
    # the banner: words and button painted out
    x, y = 20, 174
    hero = cut(x, y, 922, 527)
    words = [(576, 240, 884, 297), (550, 292, 902, 354), (528, 364, 912, 400), (590, 412, 877, 485), (590, 485, 860, 496)]
    hero = fill(hero, [tuple((v - o) * K for v, o in zip(b, (x, y, x, y))) for b in words])
    save(hero, 'hero-l', 2000, 80)
    save(hero, 'hero', 1200, 80)
    # the cards: photo with its sign, down to 16 pixels behind the label
    for name, x0, x1, y0, y1 in [('family', 21, 314, 604, 774), ('health', 330, 611, 604, 774), ('money', 628, 920, 604, 774),
                                 ('dua', 21, 239, 930, 1090), ('qa', 256, 463, 930, 1090), ('rulings', 479, 696, 930, 1090), ('names', 712, 920, 930, 1090),
                                 ('cats', 21, 239, 1170, 1328), ('scholar', 256, 463, 1170, 1326), ('quran', 479, 696, 1170, 1326), ('hadith', 712, 920, 1170, 1328)]:
        w = x1 - x0
        im = cut(x0 + 1, y0 + 1, x1 - 1, y1)
        save(im, name + '-l', w * 2, 82)
        save(im, name, round(w * 1.4), 84)
    # the reminder: bulb and words painted out
    x, y = 24, 1420
    rem = fill(cut(x, y, 919, 1517), [tuple((v - o) * K for v, o in zip(b, (x, y, x, y))) for b in [(42, 1430, 106, 1502), (110, 1436, 562, 1502)]])
    save(rem, 'reminder', 1790, 84)
    save(loose(44, 1433, 102, 1498, 30), 'bulb', 174, 88)
    save(loose(24, 868, 79, 918, 40), 'book', 165, 88)
    save(loose(153, 47, 278, 153, 34), 'logo', 375, 90)
    for name, x0 in [('home', 76), ('quran', 261), ('reels', 442), ('learn', 619), ('profile', 807)]:
        save(loose(x0 - 2, 1541, x0 + 64, 1599, 40), 'nav-' + name, 198, 90)
    # the Premium button: an oval
    im = cut(804, 60, 914, 163)
    m = Image.new('L', (im.width * 2, im.height * 2))
    ImageDraw.Draw(m).ellipse([(806.5 - 804) * 2 * K, (62.5 - 60) * 2 * K, (911.5 - 804) * 2 * K, (160.5 - 60) * 2 * K], fill=255)
    im.putalpha(m.resize(im.size, Image.LANCZOS))
    save(im, 'premium', 330, 90)


main()
