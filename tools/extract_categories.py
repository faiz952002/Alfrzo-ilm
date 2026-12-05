"""Cut the 8 group icons and 80 subcategory icons out of the "All Categories" mockup
(design/categories-mockup.png, 1212 x 1298). The printed labels are NOT used (the app draws them in Hindi /
English); each icon's pastel tile background is made transparent (flood fill from the edges).
Run:  python3 tools/extract_categories.py   ->  writes public/img/cats/<slug>.png and group-<group>.png
"""
from collections import deque
from pathlib import Path
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC, OUT = ROOT / 'design' / 'categories-mockup.png', ROOT / 'public' / 'img' / 'cats'

LEFT = [(27, 141), (148, 258), (266, 373), (381, 487), (492, 597)]
RIGHT = [(622, 737), (745, 851), (860, 965), (972, 1077), (1085, 1190)]
# per row of panels: icon band of the first and of the second tile row (the label below is left out)
BANDS = [((318, 379), (423, 479)), ((594, 643), (692, 742)), ((840, 882), (920, 948)), ((1043, 1075), (1108, 1142))]
# panels in reading order: (group slug, column set, band row, header icon box)
PANELS = [
    ('islamic', LEFT, 0, (44, 268, 98, 314)), ('health', RIGHT, 0, (630, 268, 684, 314)),
    ('finance', LEFT, 1, (38, 524, 92, 570)), ('career', RIGHT, 1, (628, 524, 692, 570)),
    ('family', LEFT, 2, (38, 773, 94, 817)), ('growth', RIGHT, 2, (632, 776, 684, 816)),
    ('knowledge', LEFT, 3, (36, 1000, 94, 1040)), ('lifestyle', RIGHT, 3, (630, 998, 682, 1040)),
]
SUBS = {
    'islamic': ['quran', 'hadith', 'namaz', 'dua', 'islamic-history', 'fiqh', 'aqeedah', 'seerah', 'islamic-calendar', 'zakat'],
    'health': ['general-health', 'mental-health', 'diet', 'fitness', 'sleep', 'stress', 'womens-health', 'mens-health', 'healthy-lifestyle', 'ask-health'],
    'finance': ['personal-finance', 'investing', 'saving', 'budgeting', 'taxes', 'banking', 'loans', 'insurance', 'business-finance', 'financial-planning'],
    'career': ['career-guidance', 'job-search', 'resume', 'interview', 'skills', 'online-courses', 'higher-education', 'exam-prep', 'study-tips', 'education-planning'],
    'family': ['family', 'parenting', 'nikah', 'relationships', 'life-goals', 'children', 'elder-care', 'home-family', 'social-life', 'happiness'],
    'growth': ['self-growth', 'motivation', 'productivity', 'time-management', 'confidence', 'goal-setting', 'habits', 'discipline', 'mindset', 'success'],
    'knowledge': ['general-knowledge', 'science', 'technology', 'history', 'geography', 'languages', 'literature', 'arts-culture', 'current-affairs', 'research'],
    'lifestyle': ['cooking', 'home-tips', 'travel', 'fashion', 'beauty', 'food-nutrition', 'daily-routine', 'household-finance', 'minimalism', 'smart-living'],
}


def cutout(im, tol=30):
    """Transparent background: flood fill from the border over pixels close to the tile's own colour, which is
    read from its left and right edge columns (the icons sit in the middle, the edges are plain)."""
    im = im.convert('RGB'); W, H = im.size; px = im.load()
    border = [px[x, y] for y in range(0, H, 2) for x in (1, W - 2)]
    near = lambda c, d: sum((c[i] - d[i]) ** 2 for i in range(3)) < tol * tol
    seen = [[False] * H for _ in range(W)]
    q = deque((x, y) for x in range(W) for y in (0, H - 1))
    q.extend((x, y) for y in range(H) for x in (0, W - 1))
    while q:
        x, y = q.popleft()
        if seen[x][y]:
            continue
        c = px[x, y]
        if not any(near(c, b) for b in border):
            continue
        seen[x][y] = True
        for a, b in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= a < W and 0 <= b < H and not seen[a][b]:
                q.append((a, b))
    m = Image.new('L', (W, H), 255); mp = m.load()
    for x in range(W):
        for y in range(H):
            if seen[x][y]:
                mp[x, y] = 0
    m = m.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.7))
    o = im.convert('RGBA'); o.putalpha(m)
    box = m.point(lambda v: 255 if v > 40 else 0).getbbox()
    return o.crop(box) if box else o


# icons whose light parts are close to the tile colour: a stricter background match
TOL = {'daily-routine': 12, 'science': 16, 'elder-care': 16, 'technology': 18, 'mental-health': 20}
# header icons that do not cut out cleanly from their coloured title bar: use one of the group's own icons
HEAD_FROM = {'islamic': 'islamic-history', 'health': 'general-health', 'family': 'family', 'growth': 'goal-setting', 'lifestyle': 'home-tips'}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    m = Image.open(SRC).convert('RGB')
    assert m.size == (1212, 1298), m.size
    n = 0
    for group, cols, row, head in PANELS:
        for i, slug in enumerate(SUBS[group]):
            x0, x1 = cols[i % 5]
            y0, y1 = BANDS[row][i // 5]
            cutout(m.crop((x0 + 4, y0, x1 - 4, y1)), TOL.get(slug, 30)).save(OUT / f'{slug}.png', optimize=True); n += 1
        if group in HEAD_FROM:
            Image.open(OUT / f'{HEAD_FROM[group]}.png').save(OUT / f'group-{group}.png', optimize=True)
        else:
            cutout(m.crop(head), 60).save(OUT / f'group-{group}.png', optimize=True)
        n += 1
    print(n, 'icons written to', OUT)


if __name__ == '__main__':
    main()
