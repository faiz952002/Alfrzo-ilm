"""Cut the category pictures out of the fourth mockup (design/home-mockup-v4.png, 1024 x 1536).

Only the picture on the left of each "Popular Categories" card is used (the printed English label is left out).
Its pale sky / mist / grass background is made transparent, so the app can show it on a coloured tile like
mockup v3; the app draws the label itself (Hindi / English).
Run:  python3 tools/extract_home_v4_cats.py   ->  writes public/img/home4/cat-*.png
"""
from pathlib import Path
from collections import deque
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC, OUT = ROOT / 'design' / 'home-mockup-v4.png', ROOT / 'public' / 'img' / 'home4'

TILES = ['family', 'health', 'finance', 'career', 'goals', 'addiction', 'marriage', 'dua', 'education']
COLS = [(25, 190), (357, 165), (682, 165)]      # card left edge, width of its picture
ROWS = [(544, 630), (648, 731), (747, 829)]     # card top, bottom


def cutout(im, n):
    """Flood-fill the background from the edges, then drop leftover patches; returns RGBA."""
    W, H = im.size; px = im.load()
    def bg(x,y):
        r,g,b=px[x,y]; mn,mx=min(r,g,b),max(r,g,b)
        light = mn>185 and mx-mn<50 and b>=r
        grass = g>r+25 and g>b+5
        return light or grass
    seen=[[False]*H for _ in range(W)]; q=deque()
    for x in range(W):
        for y in (0,H-1): q.append((x,y))
    for y in range(H):
        for x in (0,W-1): q.append((x,y))
    while q:
        x,y=q.popleft()
        if seen[x][y] or not bg(x,y): continue
        seen[x][y]=True
        for dx,dy in ((1,0),(-1,0),(0,1),(0,-1)):
            a,b=x+dx,y+dy
            if 0<=a<W and 0<=b<H and not seen[a][b]: q.append((a,b))
    # second pass: cool white mist next to the background (not warm whites such as pages or skin)
    def mist(x,y):
        r,g,b=px[x,y]
        if n=='marriage' and min(r,g,b)>200 and max(r,g,b)-min(r,g,b)<70: return True
        if g>b+15 and g>=r-5 and min(r,g,b)>90: return True          # pale green / yellow-green grass and mist
        return min(r,g,b)>165 and max(r,g,b)-min(r,g,b)<75 and b>=r-2
    q=deque((x,y) for x in range(W) for y in range(H) if seen[x][y])
    while q:
        x,y=q.popleft()
        for dx,dy in ((1,0),(-1,0),(0,1),(0,-1)):
            a,b=x+dx,y+dy
            if 0<=a<W and 0<=b<H and not seen[a][b] and mist(a,b): seen[a][b]=True; q.append((a,b))
    # keep only the big pieces of the picture (drop leftover patches of cloud / mist)
    lab=[[0]*H for _ in range(W)]; comps=[]
    for sx in range(W):
        for sy in range(H):
            if seen[sx][sy] or lab[sx][sy]: continue
            k=len(comps)+1; st=[(sx,sy)]; lab[sx][sy]=k; pts=[]
            while st:
                x,y=st.pop(); pts.append((x,y))
                for dx,dy in ((1,0),(-1,0),(0,1),(0,-1)):
                    a,b=x+dx,y+dy
                    if 0<=a<W and 0<=b<H and not seen[a][b] and not lab[a][b]: lab[a][b]=k; st.append((a,b))
            comps.append(pts)
    big=max(len(p) for p in comps)
    for pts in comps:
        r=[px[x,y] for x,y in pts]; whitish=sum(1 for c in r if min(c)>175)/len(r)
        if len(pts)<0.12*big or (whitish>0.6 and len(pts)<0.5*big):
            for x,y in pts: seen[x][y]=True
    m=Image.new('L',(W,H),255); mp=m.load()
    for x in range(W):
        for y in range(H):
            if seen[x][y]: mp[x,y]=0
    m=m.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1))
    o = im.convert('RGBA'); o.putalpha(m)
    return o


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    m = Image.open(SRC).convert('RGB')
    assert m.size == (1024, 1536), m.size
    for i, name in enumerate(TILES):
        x0, w = COLS[i % 3]
        y0, y1 = ROWS[i // 3]
        p = m.crop((x0 + 12, y0 + 5, x0 + w, y1 - 5))
        cutout(p, name).save(OUT / f'cat-{name}.png', optimize=True)
        print(f'cat-{name}.png {p.size[0]}x{p.size[1]}')


if __name__ == '__main__':
    main()
