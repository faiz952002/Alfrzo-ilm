"""Pictures for /rulings (Farz, Wajib, Sunnat ...): one original flat illustration per act, written as SVG.

People are drawn without faces. Right and left are meant literally: in a front view the person's RIGHT hand is on
the viewer's left. Run:  python3 tools/make_ruling_art.py  ->  public/img/rulings/<id>.svg  (ids: public/js/rulingsdata.js)
"""
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / 'public' / 'img' / 'rulings'
SKIN, SKIN2, HAIR = '#dba57a', '#c98f63', '#3d2c22'
ROBE, FOLD, NAVY, BLUE, GOLD, GOLD2 = '#ffffff', '#d3dff0', '#1e3a8a', '#2f6fd6', '#e0a93b', '#f7d98a'
WOOD, WOOD2, LEAF, WATER = '#a8713f', '#8a5930', '#3f9b62', '#58b4f0'
TONE = {'farz': ('#cfe2ff', '#eff5ff', '#b3cdf5'), 'wajib': ('#e2d6ff', '#f6f1ff', '#cdbcf5'), 'sunnat': ('#c9f0d8', '#effbf3', '#a9dfbf'),
        'mustahab': ('#ffeab8', '#fff9e8', '#f3d68c'), 'makruh': ('#ffdcc2', '#fff3ea', '#f5bf98'), 'haram': ('#ffd0d0', '#fff0f0', '#f2b0b0'),
        'night': ('#16255c', '#34509b', '#22356f')}


def p(d, fill='none', **k): return f'<path d="{d}" fill="{fill}"{at(k)}/>'
def c(x, y, r, fill, **k): return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}"{at(k)}/>'
def e(x, y, rx, ry, fill, **k): return f'<ellipse cx="{x}" cy="{y}" rx="{rx}" ry="{ry}" fill="{fill}"{at(k)}/>'
def r(x, y, w, h, fill, rx=0, **k): return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}"{at(k)}/>'
def at(k): return ''.join(f' {a.replace("_", "-")}="{v}"' for a, v in k.items())
def g(inner, t): return f'<g transform="{t}">{inner}</g>'
def limb(pts, w, col): return f'<polyline points="{" ".join(f"{a},{b}" for a, b in pts)}" fill="none" stroke="{col}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"/>'


# ---------- places ----------
def star(x, y, s=1, col='#fff'): return p(f'M{x},{y-4*s} L{x+s},{y-s} L{x+4*s},{y} L{x+s},{y+s} L{x},{y+4*s} L{x-s},{y+s} L{x-4*s},{y} L{x-s},{y-s}Z', col)
def moon(x, y, s=1, col=GOLD2): return p(f'M{x+8*s},{y-18*s} A{20*s},{20*s} 0 1 0 {x+18*s},{y+10*s} A{16*s},{16*s} 0 1 1 {x+8*s},{y-18*s}Z', col)
def sun(x, y, q=15): return c(x, y, q * 1.7, GOLD2, opacity='.45') + c(x, y, q, '#f6bf45')
def arch(x, y, w, h, fill, frame=None):
    d = f'M{x},{y+h} V{y+w*.55} Q{x},{y+w*.2} {x+w/2},{y} Q{x+w},{y+w*.2} {x+w},{y+w*.55} V{y+h}Z'
    return p(d, fill, **({'stroke': frame, 'stroke-width': 5} if frame else {}))
def lamp(x, y, s=1, lit=True):
    return (c(x, y + 20 * s, 26 * s, '#ffe9a8', opacity='.4') if lit else '') + p(f'M{x},0 V{y}', stroke=GOLD, stroke_width=2) + p(f'M{x-6*s},{y} h{12*s} l{7*s},{12*s} l{-5*s},{18*s} h{-16*s} l{-5*s},{-18*s}Z', GOLD) + p(f'M{x-6*s},{y+8*s} h{12*s} l{2*s},{6*s} l{-3*s},{10*s} h{-10*s} l{-3*s},{-10*s}Z', '#fff3c4')
def room(k, floor=238):
    a, b, s = TONE[k]
    return f'<defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></linearGradient></defs>' + r(0, 0, 400, 300, 'url(#b)') + r(0, floor, 400, 300 - floor, s) + r(0, floor, 400, 3, '#fff', opacity='.5')
def mosque(x, y, s=1, col='#fff', dome=GOLD):
    m = lambda a: r(a, -96, 12, 96, col) + r(a - 3, -72, 18, 5, dome) + p(f'M{a-1},-96 Q{a+6},-116 {a+13},-96Z', dome) + r(a + 5, -120, 2, 9, dome)
    return g(m(-78) + m(66) + r(-56, -46, 112, 46, col) + p('M-34,-46 Q-38,-78 0,-92 Q38,-78 34,-46Z', dome) + r(-1.5, -104, 3, 14, dome) + arch(-11, -32, 22, 32, NAVY) + arch(-42, -26, 14, 20, '#9db8e6') + arch(28, -26, 14, 20, '#9db8e6'), f'translate({x},{y}) scale({s})')
def mat(x, y, w, col='#b4413c'): return p(f'M{x},{y} h{w} l12,14 h{-w-24}Z', col) + p(f'M{x+8},{y+4} h{w-16} l5,6 h{-w+6}Z', stroke=GOLD2, stroke_width=1.5)
def tasbih(x, y, s=1): return ''.join(c(round(x + 14 * s * cx, 1), round(y + 9 * s * cy, 1), 2.4 * s, '#7a4b25') for cx, cy in [(1, 0), (.8, .6), (.3, .95), (-.3, .95), (-.8, .6), (-1, 0), (-.8, -.6), (-.3, -.95), (.3, -.95), (.8, -.6)])
def rehal(x, y, s=1): return g(p('M-26,26 L18,-2 M26,26 L-18,-2', stroke=WOOD, stroke_width=6, stroke_linecap='round') + p('M0,2 Q-16,-12 -34,-6 L-32,-12 Q-14,-18 0,-5 Q14,-18 32,-12 L34,-6 Q16,-12 0,2Z', LEAF) + p('M0,-3 Q-14,-17 -31,-11 Q-14,-22 0,-9 Q14,-22 31,-11 Q14,-17 0,-3Z', '#fffdf2'), f'translate({x},{y}) scale({s})')
def drop(x, y, s=1): return p(f'M{x},{y-7*s} Q{x+6*s},{y+1*s} {x},{y+5*s} Q{x-6*s},{y+1*s} {x},{y-7*s}Z', WATER)
def tap(x, y, flow=70, w=7): return r(x - 30, y - 6, 34, 11, '#8ea3bf', 5) + r(x - 8, y - 2, 12, 16, '#8ea3bf', 3) + r(x - 24, y - 16, 5, 12, '#6f86a5') + r(x - 31, y - 20, 19, 6, '#6f86a5', 3) + r(x - 2 - w / 2, y + 14, w, flow, WATER, 3, opacity='.85')
def table(y, x=40, w=320): return r(x, y, w, 12, WOOD, 5) + r(x + 18, y + 12, 12, 60, WOOD2) + r(x + w - 30, y + 12, 12, 60, WOOD2)
def glass(x, y, s=1, fill=WATER): return g(p('M-11,-30 h22 l-3,30 h-16Z', '#eaf6ff', stroke='#a9c8e6', stroke_width=1.5) + p('M-9.6,-19 h19.2 l-2,18 h-15Z', fill, opacity='.85'), f'translate({x},{y}) scale({s})')
def plate(x, y, w=44, food=''): return e(x, y, w, w * .26, '#fff', stroke='#c5d3e6', stroke_width=2) + e(x, y - 1, w * .7, w * .16, '#eef3fa') + food
def dates(x, y): return ''.join(e(x + a, y + b, 8, 5, '#6b3a1e', transform=f'rotate({t} {x+a} {y+b})') for a, b, t in [(-15, -3, -15), (0, -1, 10), (15, -4, 20), (-8, -9, 15), (8, -10, -12), (0, -15, 0)])
def coin(x, y, q=11): return c(x, y, q, GOLD) + c(x, y, q * .72, GOLD2)
def coins(x, y, n): return ''.join(e(x, y - i * 7, 17, 6, GOLD) + e(x, y - i * 7 - 2, 17, 6, GOLD2) for i in range(n))
def no(x=200, y=140, q=92): return c(x, y, q, 'none', stroke='#dc2626', stroke_width=13) + p(f'M{x-q*.7},{y-q*.7} L{x+q*.7},{y+q*.7}', stroke='#dc2626', stroke_width=13)
def bubble(x, y, w, text, col, on=True, tail=1):
    o = '' if on else ' opacity=".45"'
    return f'<g{o}>' + r(x, y, w, 38, '#fff', 14, stroke=col, stroke_width=3) + p(f'M{x+w/2-tail*14-8},{y+36} l{-tail*8+4},16 l18,-15Z', '#fff', stroke=col, stroke_width=3, stroke_linejoin='round') + r(x + w / 2 - 34, y + 30, 68, 6.5, '#fff') + f'<text x="{x+w/2}" y="{y+26}" text-anchor="middle" font-size="20" font-weight="700" fill="{col}" font-family="Amiri,\'Noto Naskh Arabic\',\'Geeza Pro\',\'Segoe UI\',Tahoma,serif" direction="rtl">{text}</text></g>'


# ---------- people (no faces) ----------
def head(x, y, rot=0, s=1, flip=1, cap=True, beard=True):   # side view, looking to the viewer's right (flip=-1: left)
    return g(e(-3, 13, 8, 9, SKIN2) + c(0, 0, 17, SKIN) + e(16.5, 2, 3.4, 4, SKIN) + p('M-17,1 A17,17 0 0 1 -3,-16 L-3,3 Q-7,12 -13,11Z', HAIR) + (p('M-5,5 Q5,10 17.5,6 Q19,21 7,24 Q-6,22 -7,8Z', HAIR) if beard else '') + c(-7, 4, 3.4, SKIN2)
             + (p('M-18,-3 Q-17,-22 1,-21 Q17,-19 16.5,-6 Q0,-9 -18,-3Z', '#fff', stroke='#c9d6e8', stroke_width=1) if cap else p('M-17,0 Q-17,-19 1,-18 Q15,-17 16,-6 Q2,-12 -17,0Z', HAIR)), f'translate({x},{y}) scale({s*flip},{s}) rotate({rot})')
def face(x, y, s=1, rot=0, cap=True, beard=True):          # front view
    return g(r(-7, 12, 14, 18, SKIN2, 5) + c(-19, 2, 4, SKIN2) + c(19, 2, 4, SKIN2) + e(0, 0, 19, 21, SKIN) + (p('M-19,1 Q-18,27 0,30 Q18,27 19,1 Q12,11 0,10 Q-12,11 -19,1Z', HAIR) if beard else '')
             + (p('M-20,-5 Q-20,-27 0,-27 Q20,-27 20,-5 Q0,-12 -20,-5Z', '#fff', stroke='#c9d6e8', stroke_width=1) if cap else p('M-20,-1 Q-22,-25 0,-24 Q22,-25 20,-1 Q14,-12 0,-12 Q-14,-12 -20,-1Z', HAIR)), f'translate({x},{y}) scale({s}) rotate({rot})')
def back(x, y, s=1, robe=ROBE, h=92, cap=True):                       # seen from behind, feet at y
    return g(r(-14, -8, 11, 8, SKIN2, 3) + r(3, -8, 11, 8, SKIN2, 3) + p(f'M-17,{-h} Q0,{-h-8} 17,{-h} L23,-6 H-23Z', robe) + p(f'M0,{-h+6} V-8' if cap else f'M15,{-h+4} Q0,{-h+34} -19,{-h+44} M-20,-40 Q0,-34 20,-42', stroke=FOLD, stroke_width=2) + limb([(-17, -h + 8), (-21, -h + 42)], 10, robe) + limb([(17, -h + 8), (21, -h + 42)], 10, robe) + r(-5, -h - 9, 10, 10, SKIN2) + c(0, -h - 19, 13, HAIR) + (p(f'M-14,{-h-19} Q-13,{-h-36} 0,{-h-36} Q13,{-h-36} 14,{-h-19} Q0,{-h-15} -14,{-h-19}Z', '#fff', stroke='#c9d6e8', stroke_width=1) if cap else ''), f'translate({x},{y}) scale({s})')
def stand(x, y, robe=ROBE, vest=BLUE, arms='fold', flip=1, turn=1, s=1):     # side view, feet at y
    a = {'fold': limb([(-2, -118), (2, -88), (21, -79)], 13, robe) + e(25, -78, 8, 5.5, SKIN), 'down': limb([(-2, -118), (2, -74)], 13, robe) + c(3, -66, 6, SKIN),
         'greet': limb([(0, -118), (18, -96), (34, -122)], 12, robe) + e(37, -131, 6, 9, SKIN), 'drink': limb([(0, -118), (20, -102), (29, -132)], 12, robe) + c(30, -139, 6, SKIN)}[arms]
    return g(p('M-12,-8 h22 q10,2 12,8 h-34Z', SKIN2) + p('M-19,-124 Q-2,-134 14,-122 Q22,-70 24,-7 H-24 Q-24,-80 -19,-124Z', robe) + p('M-8,-60 Q-10,-30 -12,-8 M8,-60 Q11,-30 12,-8', stroke=FOLD, stroke_width=2) + p('M-19,-124 Q-2,-134 14,-122 Q19,-96 20,-68 H-22 Q-22,-100 -19,-124Z', vest) + a + head(0, -150, flip=turn), f'translate({x},{y}) scale({s*flip},{s})')
def bow(x, y):      # ruku, facing right
    return g(p('M-12,-8 h20 q10,2 12,8 h-32Z', SKIN2) + p('M-20,-92 Q-24,-50 -20,-7 H16 Q18,-50 14,-84Z', ROBE) + p('M-24,-84 Q-22,-112 4,-112 L76,-108 Q88,-98 78,-84 L14,-80 Q-8,-70 -20,-76Z', BLUE) + limb([(68, -94), (38, -66), (14, -48)], 13, ROBE) + e(11, -46, 7, 6, SKIN) + p('M-6,-60 V-10', stroke=FOLD, stroke_width=2) + head(98, -96, rot=62), f'translate({x},{y})')
def prostrate(x, y, vest=BLUE, robe=ROBE):   # sajdah, facing right
    return g(limb([(-62, -8), (-12, -8)], 17, robe) + e(-68, -9, 9, 8, SKIN2) + p('M-44,-22 Q-52,-74 -10,-74 Q8,-70 10,-40 L0,-2 H-22 Q-24,-16 -44,-22Z', robe) + p('M-46,-50 Q-38,-82 -4,-76 Q40,-66 66,-34 Q70,-20 56,-18 Q26,-26 2,-34 Q-22,-34 -46,-50Z', vest) + head(80, -23, rot=78) + limb([(56, -28), (60, -8), (84, -5)], 12, robe) + e(92, -5, 10, 5, SKIN), f'translate({x},{y})')
def kneel(x, y, vest=BLUE, robe=ROBE, finger=False, s=1, flip=1, read=False):   # sitting in prayer, facing right
    hand = (limb([(4, -78), (30, -52), (52, -50)], 12, robe) + e(59, -50, 7, 5.5, SKIN)) if read else (limb([(4, -78), (18, -44), (44, -30)], 12, robe) + e(51, -29, 8, 5.5, SKIN) + (limb([(55, -31), (66, -40)], 4.5, SKIN) if finger else ''))
    return g(limb([(-34, -8), (50, -8)], 16, robe) + e(-42, -9, 9, 7, SKIN2) + p('M-24,-10 Q-30,-40 -16,-54 L14,-46 Q52,-34 62,-20 Q64,-8 50,-6Z', robe) + p('M-22,-34 Q-24,-84 -8,-92 Q10,-94 14,-82 Q20,-58 18,-34 Q0,-28 -22,-34Z', vest) + hand + head(3, -116), f'translate({x},{y}) scale({s*flip},{s})')
def sit(x, y, vest=BLUE, robe=ROBE, left=None, right=None):     # front view, cross-legged. right = the person's right hand (viewer's left)
    arm = lambda m, to: limb([(m * 27, -92), (m * 40, -62), (m * 24, -42)], 14, robe) + e(m * 19, -40, 8, 6, SKIN) if to is None else limb([(m * 27, -92), (m * 47, -66), to], 14, robe) + c(to[0], to[1] - 4, 7.5, SKIN)
    return g(p('M-62,-6 Q-64,-34 -20,-40 H20 Q64,-34 62,-6 Q30,4 0,-8 Q-30,4 -62,-6Z', robe) + p('M-46,-12 Q-20,-20 0,-8 Q20,-20 46,-12', stroke=FOLD, stroke_width=2.5) + p('M-32,-98 Q0,-112 32,-98 L30,-34 Q0,-26 -30,-34Z', vest) + p('M-7,-106 L0,-80 L7,-106Z', robe) + face(0, -132) + arm(-1, right) + arm(1, left), f'translate({x},{y})')


# ---------- the pictures ----------
def qibla_wall(k, night=False):
    return room('night' if night else k) + arch(268, 52, 78, 186, '#0f1c48' if night else '#fff', GOLD) + arch(283, 74, 48, 164, '#22397f' if night else '#dfeaff')
A = {}
def art(kind, name):
    def w(f): A[name] = (kind, f); return f
    return w

@art('farz', 'namaz')
def _(k): return room(k) + mosque(290, 238, 1.05) + ''.join(c(38 + i * 34, [84, 54, 42, 54, 84][i], 10, col) for i, col in enumerate(['#8fb7ff', '#ffd45a', '#f6bf45', '#fb923c', NAVY])) + p('M28,112 Q106,-22 184,112', stroke='#fff', stroke_width=2.5, stroke_dasharray='2 7', stroke_linecap='round') + mat(70, 252, 110) + stand(122, 258)
@art('farz', 'wuzu')
def _(k): return room(k) + r(228, 60, 172, 178, '#fff', opacity='.55') + ''.join(r(232 + i * 34, 64 + j * 34, 30, 30, '#dfeaff', 3) for i in range(5) for j in range(5)) + r(236, 196, 164, 60, '#c3d3ea', 8) + tap(268, 128, 62) + e(266, 206, 26, 6, WATER) + drop(246, 190) + drop(290, 186, .9) + r(88, 214, 66, 14, WOOD, 5) + r(96, 228, 10, 28, WOOD2) + r(136, 228, 10, 28, WOOD2) + p('M96,214 Q92,190 108,184 L190,190 Q204,196 202,212 L196,256 H176 L178,214Z', ROBE) + r(172, 250, 38, 10, SKIN, 5) + p('M92,198 Q88,138 112,126 Q136,124 142,140 L146,196 Q120,206 92,198Z', BLUE) + limb([(134, 142), (178, 164), (230, 168)], 14, ROBE) + limb([(226, 168), (256, 170)], 10, SKIN) + e(264, 171, 10, 6, SKIN) + head(128, 102, rot=12)
@art('farz', 'ruku')
def _(k): return qibla_wall(k) + mat(82, 252, 176) + bow(130, 258) + lamp(60, 40, .9)
@art('farz', 'sajdah')
def _(k): return qibla_wall(k) + mat(56, 252, 200) + prostrate(150, 262) + lamp(150, 40, 1)
@art('farz', 'roza')
def _(k): return room(k, 250) + arch(44, 36, 104, 150, '#2b4391', GOLD) + moon(94, 104, 1.1) + star(68, 90, 1.2) + star(122, 132) + star(74, 144, .9) + lamp(330, 34, 1.2) + table(212) + plate(196, 208, 56, dates(196, 204)) + glass(290, 211, 1.35) + r(92, 172, 44, 40, '#fff', 8, stroke=GOLD, stroke_width=3) + p('M114,182 v12 l8,6', stroke=NAVY, stroke_width=3, stroke_linecap='round')
@art('farz', 'zakat')
def _(k): return room(k, 262) + r(-10, 128, 108, 46, BLUE, 12) + r(88, 132, 16, 38, '#fff', 5) + p('M100,136 Q142,130 176,142 Q190,150 178,158 L150,158 Q176,164 168,172 Q134,180 100,166Z', SKIN) + r(302, 190, 108, 46, LEAF, 12) + r(294, 194, 14, 38, '#fff', 5) + p('M298,198 Q258,190 224,204 Q206,212 214,220 Q250,234 298,228Z', SKIN2) + coin(186, 172, 13) + coin(214, 184, 12) + coin(240, 196, 12) + coin(262, 184, 11) + coin(204, 146, 11) + coins(70, 262, 4) + coins(112, 264, 2) + p('M302,60 q18,-26 36,0 l10,40 q0,18 -28,18 q-28,0 -28,-18Z', GOLD) + r(300, 58, 40, 8, WOOD2, 3) + coin(320, 92, 11)
@art('farz', 'hajj')
def _(k): return room(k, 196) + ''.join(arch(x, 118, 36, 78, '#fff') + arch(x + 7, 132, 22, 64, '#c6d9f8') for x in range(-4, 400, 40)) + r(28, 26, 13, 96, '#fff') + r(24, 58, 21, 5, GOLD) + p('M27,26 Q34,4 42,26Z', GOLD) + r(359, 26, 13, 96, '#fff') + r(355, 58, 21, 5, GOLD) + p('M358,26 Q365,4 373,26Z', GOLD) + p('M136,82 L200,66 L264,82 V210 L200,226 L136,210Z', '#191919') + p('M200,66 L264,82 V210 L200,226Z', '#2a2a2a') + p('M136,104 L200,90 L264,104 V116 L200,103 L136,116Z', GOLD) + p('M216,222 V150 L240,144 V216Z', GOLD) + ''.join(back(x, y, s, '#fff', 80, cap=False) for x, y, s in [(40, 252, .72), (88, 262, .78), (330, 256, .74), (374, 262, .78), (140, 280, .86), (198, 288, .9), (258, 282, .86), (308, 290, .88)])

@art('wajib', 'witr')
def _(k): return qibla_wall(k, True) + moon(86, 66, 1.3) + star(150, 40, 1.4) + star(196, 78) + star(44, 124, 1.1) + star(226, 36, .9) + mat(108, 252, 122, '#7c3aed') + stand(164, 258, vest='#7c3aed') + ''.join(c(28 + i * 20, 178, 7, GOLD2) for i in range(3))
@art('wajib', 'eid')
def _(k): return room(k, 176) + sun(58, 52, 17) + mosque(200, 176, .95) + p('M0,20 Q100,48 200,20 Q300,48 400,20', stroke=GOLD, stroke_width=2) + ''.join(p(f'M{x},{y} l12,0 l-6,15Z', col) for x, y, col in [(38, 30, '#7c3aed'), (84, 33, LEAF), (130, 31, GOLD), (232, 27, '#7c3aed'), (278, 32, LEAF), (324, 31, GOLD)]) + ''.join(back(x, 232, .74, col) for x, col in zip(range(28, 400, 57), ['#fff', '#bcd6fb', '#fff', '#e8dcff', '#fff', '#c9efd5', '#fff'])) + ''.join(back(x, 288, .92, col) for x, col in zip(range(52, 390, 74), ['#e8dcff', '#fff', '#bcd6fb', '#fff', '#fbe6b8']))
@art('wajib', 'qurbani')
def _(k): return room(k, 206) + sun(334, 56, 18) + p('M0,206 Q90,150 190,206Z', '#bcdcb8') + p('M150,206 Q270,140 400,196 V206Z', '#a5cfa4') + r(0, 204, 400, 96, '#8cc48f') + ''.join(r(x, 236, 11, 38, '#4a3b34', 4) for x in (136, 160, 224, 246)) + ''.join(c(x, y, q, '#fff') for x, y, q in [(140, 196, 30), (170, 178, 32), (206, 176, 32), (240, 192, 30), (160, 216, 30), (200, 220, 32), (236, 216, 28), (190, 198, 40)]) + e(282, 170, 21, 27, '#4a3b34', transform='rotate(-24 282 170)') + c(270, 146, 17, '#fff') + p('M262,150 Q236,142 238,168 Q254,172 264,160Z', '#4a3b34') + p('M264,138 q-20,-20 -34,-2 q-6,18 12,18 q-4,-14 14,-10Z', GOLD) + e(118, 200, 10, 7, '#fff') + ''.join(p(f'M{x},{y} q-3,-14 -7,-16 M{x},{y} q1,-16 4,-19 M{x},{y} q5,-10 10,-11', stroke='#4d9455', stroke_width=3, stroke_linecap='round') for x, y in [(46, 262), (90, 286), (300, 280), (352, 256), (196, 290)])
@art('wajib', 'fitra')
def _(k):
    ear = lambda x, y, t: g(p('M0,0 V-58', stroke='#c78f2c', stroke_width=3) + ''.join(e(s * 6, -30 - i * 9, 4.5, 8, GOLD, transform=f'rotate({s*28} {s*6} {-30-i*9})') for i in range(4) for s in (-1, 1)) + e(0, -70, 4.5, 9, GOLD), f'translate({x},{y}) rotate({t})')
    return room(k, 246) + moon(330, 58, 1.1, GOLD) + ear(150, 142, -20) + ear(176, 136, -4) + ear(202, 140, 14) + p('M114,138 Q176,120 240,138 Q262,200 252,262 Q180,280 102,262 Q92,200 114,138Z', '#cfa26b') + p('M114,138 Q176,156 240,138 Q176,120 114,138Z', '#e9c487') + e(177, 139, 50, 8, GOLD) + p('M108,162 Q178,180 246,162', stroke='#a87c48', stroke_width=3) + p('M160,216 a18,18 0 1 1 34,0 M177,190 v34', stroke='#a87c48', stroke_width=3) + plate(312, 252, 48, dates(312, 248)) + coins(66, 266, 3) + e(280, 272, 5, 3, GOLD) + e(262, 276, 5, 3, GOLD) + e(92, 280, 5, 3, GOLD)
def two(k, first): return room(k, 250) + mosque(200, 250, .8) + stand(92, 278, vest=BLUE, arms='greet', s=.96) + stand(308, 278, vest='#0d7358', arms='greet', flip=-1, s=.96) + bubble(26, 38, 142, 'السلام عليكم', '#15803d' if first else '#64748b', first) + bubble(232, 38, 150, 'وعليكم السلام', '#6d28d9' if not first else '#64748b', not first, -1)
@art('wajib', 'salam-jawab')
def _(k): return two(k, False)
@art('wajib', 'sajda-tilawat')
def _(k): return room(k) + arch(30, 44, 84, 150, '#fff', GOLD) + arch(46, 66, 52, 128, '#e4d8ff') + lamp(300, 44, 1.1) + mat(40, 256, 210, '#6d28d9') + prostrate(132, 266, '#6d28d9') + rehal(330, 222, 1.35) + p('M330,196 V176 M306,200 L294,184 M354,200 L366,184', stroke=GOLD, stroke_width=4, stroke_linecap='round')
@art('wajib', 'attahiyyat')
def _(k): return qibla_wall(k) + lamp(70, 44, 1) + mat(76, 256, 170, '#6d28d9') + kneel(150, 266, '#6d28d9', finger=True, s=1.28)

@art('sunnat', 'dahini-karwat')
def _(k):   # head on the viewer's left and turned to the viewer = lying on the RIGHT side
    return room('night', 252) + arch(262, 26, 92, 104, '#0d1840', GOLD) + moon(308, 76, 1.05) + star(284, 66, 1.1) + star(334, 104) + r(24, 96, 16, 172, WOOD2, 6) + r(18, 88, 28, 14, WOOD, 7) + r(364, 158, 16, 110, WOOD2, 6) + r(30, 216, 344, 34, WOOD, 6) + r(38, 190, 330, 32, '#eef4ff', 12) + p('M46,192 Q42,150 76,150 H136 Q160,152 156,192Z', '#a9c4f5', stroke='#8fb0ec', stroke_width=2) \
        + p('M136,192 Q134,150 172,142 Q206,140 224,158 L226,192Z', ROBE) + limb([(150, 182), (120, 186), (104, 181)], 12, ROBE) + e(98, 178, 13, 6, SKIN) + face(112, 158, 1.02, rot=-90, cap=False) + p('M176,194 Q172,136 212,132 Q250,136 268,146 Q318,142 346,162 Q364,174 362,204 Q270,214 176,204Z', '#34a56b') + p('M176,194 Q172,136 212,132 Q222,133 230,136 Q198,146 204,203 Q188,203 176,204Z', '#8fdcb0') + p('M246,142 Q238,170 246,206 M298,146 Q294,176 300,206', stroke='#258553', stroke_width=2.5) + limb([(196, 150), (214, 166), (196, 178)], 12, ROBE) + e(190, 180, 8, 6, SKIN)
@art('sunnat', 'miswak')
def _(k): return room(k, 252) + r(248, 40, 120, 132, '#fff', 14, stroke=GOLD, stroke_width=5) + r(258, 50, 100, 112, '#d7ecff', 8) + p('M272,152 L338,60 M300,154 L350,86', stroke='#fff', stroke_width=7, opacity='.8') + r(214, 214, 186, 46, '#dfe9f5', 10) + glass(272, 214, 1.3) + limb([(312, 208), (378, 192)], 9, '#b98a52') + ''.join(limb([(314, 208), (302 - a, 206 + b)], 2, '#ecd9b5') for a, b in [(0, 0), (1, 4), (0, 8), (2, -3)]) + g(p('M-58,72 Q-60,0 -30,-10 Q0,-22 30,-10 Q60,0 58,72Z', ROBE) + p('M-36,-7 Q0,-20 36,-7 L38,72 H-38Z', LEAF) + p('M-8,-14 L0,14 L8,-14Z', ROBE) + face(0, -54, 1.55) + limb([(-46, 12), (-74, 38), (-46, 2)], 19, ROBE) + limb([(-50, -14), (-6, -31)], 7, '#b98a52') + c(-42, -10, 12, SKIN), 'translate(120,196)')
def meal(k, bad): return room(k, 206) + p('M52,238 H348 L384,288 H16Z', '#fff', stroke=GOLD, stroke_width=3) + p('M70,246 H330 L352,280 H48Z', stroke=GOLD2, stroke_width=2, stroke_dasharray='6 5')
@art('sunnat', 'dahine-haath-khana')
def _(k): return meal(k, 0) + sit(200, 236, LEAF, right=(-20, -108)) + e(184, 116, 7, 5, '#f3d9a4') + plate(200, 256, 60, p('M168,254 Q200,226 232,254Z', '#fff8e4', stroke='#ecd9a5', stroke_width=1.5) + e(188, 246, 7, 4, '#b4552d') + e(206, 242, 7, 4, '#b4552d') + e(218, 249, 6, 4, LEAF)) + glass(318, 266, 1.1) + e(92, 262, 26, 9, '#e9c98f') + e(92, 259, 26, 9, '#f5dfb0') + c(110, 128, 21, '#15803d') + p('M100,128 l7,8 l13,-15', stroke='#fff', stroke_width=5.5, stroke_linecap='round', stroke_linejoin='round')
@art('sunnat', 'baith-kar-peena')
def _(k): return room(k, 216) + arch(296, 40, 72, 110, '#fff', GOLD) + arch(308, 56, 48, 94, '#bfe3ff') + e(200, 262, 128, 22, '#5fb583') + e(200, 262, 108, 16, '#8fd6ab') + sit(200, 262, LEAF, right=(-22, -110)) + glass(186, 158, .95) + g(p('M-20,0 Q-30,-34 -12,-44 V-60 H12 V-44 Q30,-34 20,0Z', '#c8773f') + e(0, -60, 14, 4, '#8a4c22') + p('M20,-36 q18,4 4,24', stroke='#c8773f', stroke_width=5), 'translate(66,266)') + ''.join(drop(76 + i * 30, 92, 1.9) for i in range(3))
@art('sunnat', 'salam-pehle')
def _(k): return two(k, True)
@art('sunnat', 'azan')
def _(k): return room(k, 262) + sun(330, 60, 18) + r(66, 96, 62, 170, '#fff') + r(76, 120, 42, 146, '#edf4ff') + r(50, 172, 94, 12, GOLD, 4) + arch(84, 200, 26, 50, NAVY) + g(p('M-24,0 Q0,-58 24,0Z', GOLD) + r(-1.5, -44, 3, 14, GOLD), 'translate(97,96)') + g(p('M-40,132 L-34,4 Q0,-10 34,4 L40,132Z', ROBE) + p('M-34,4 Q0,-10 34,4 L36,64 H-36Z', LEAF) + p('M-8,-2 L0,24 L8,-2Z', ROBE) + face(0, -32, 1.25) + limb([(-32, 14), (-60, -4), (-34, -30)], 15, ROBE) + limb([(32, 14), (60, -4), (34, -30)], 15, ROBE) + e(-28, -34, 7, 10, SKIN) + e(28, -34, 7, 10, SKIN), 'translate(234,142)') + ''.join(p(f'M{x},{y} q{q},{h} 0,{2*h}', stroke='#15803d', stroke_width=4.5, stroke_linecap='round') for x, y, q, h in [(306, 92, 12, 14), (322, 82, 18, 24), (338, 72, 24, 34)]) + ''.join(p(f'M{x},{y} q{-q},{h} 0,{2*h}', stroke='#15803d', stroke_width=4.5, stroke_linecap='round') for x, y, q, h in [(164, 92, 12, 14), (150, 82, 18, 24)])
@art('sunnat', 'dahina-joota')
def _(k):   # seen by the wearer, from above: the right foot is on the right
    sole = lambda m: g(p('M-34,-62 Q-32,-104 2,-104 Q36,-100 34,-52 Q28,-10 28,26 Q26,66 0,66 Q-28,66 -28,26 Q-28,-14 -34,-62Z', WOOD2) + p('M-26,-60 Q-24,-94 2,-94 Q28,-90 26,-52 Q20,-10 20,26 Q18,56 0,56 Q-20,56 -20,26 Q-20,-14 -26,-60Z', '#d9a066'), f'scale({m},1)')
    strap = p('M-32,-44 Q0,-74 34,-40 L31,-16 Q0,-48 -31,-20Z', '#5b3719')
    foot = p('M-19,-66 Q-20,-92 4,-92 Q24,-88 21,-54 Q15,-12 17,20 L18,112 H-18 L-17,20 Q-15,-14 -19,-66Z', SKIN) + ''.join(e(x, y, q, q + 1.5, SKIN) for x, y, q in [(-11, -91, 8), (1, -94, 5.6), (10, -91, 5), (17, -85, 4.6), (22, -78, 4.2)]) + r(-26, 74, 52, 60, NAVY, 8)
    badge = lambda x, y, d, col: c(x, y, 21, col) + p(d, stroke='#fff', stroke_width=5, stroke_linecap='round', stroke_linejoin='round')
    return room(k, 0) + ''.join(p(f'M0,{y} H400', stroke='#fff', stroke_width=2, opacity='.5') for y in range(40, 300, 52)) + g(sole(-1) + g(strap, 'scale(-1,1)'), 'translate(132,150)') + g(sole(1) + foot + strap, 'translate(262,150)') + badge(338, 66, 'M332,60 l7,-6 v24', '#15803d') + badge(56, 66, 'M48,61 q2,-9 9,-8 q9,2 4,11 l-13,13 h17', '#8aa39a')
@art('sunnat', 'takbeer-haath')
def _(k): return room(k) + arch(128, 18, 144, 224, '#fff', GOLD) + arch(146, 44, 108, 198, '#dff5e8') + lamp(56, 50, 1) + lamp(344, 50, 1) + mat(136, 258, 128) + g(r(-22, -8, 18, 10, SKIN2, 4) + r(4, -8, 18, 10, SKIN2, 4) + p('M-31,-136 Q0,-150 31,-136 L42,-6 H-42Z', ROBE) + p('M-31,-136 Q0,-150 31,-136 L35,-72 H-35Z', LEAF) + p('M-8,-144 L0,-118 L8,-144Z', ROBE) + p('M-12,-66 L-16,-8 M12,-66 L16,-8', stroke=FOLD, stroke_width=2.5) + face(0, -168, 1.12) + limb([(-30, -128), (-54, -138), (-37, -164)], 14, ROBE) + limb([(30, -128), (54, -138), (37, -164)], 14, ROBE) + r(-41, -188, 11, 23, SKIN, 5) + r(30, -188, 11, 23, SKIN, 5), 'translate(200,266)')
@art('sunnat', 'itikaf')
def _(k): return room('night', 244) + ''.join(arch(x, 34, 92, 210, '#2b4390', GOLD) for x in (26, 154, 282)) + moon(326, 98, 1) + star(300, 90, 1.1) + star(352, 134, .9) + star(60, 92, 1.1) + star(86, 128, .9) + p('M20,30 Q44,130 24,244 H0 V30Z', LEAF) + p('M0,30 H28 M8,34 Q22,130 8,244', stroke='#2c7a4a', stroke_width=3) + lamp(200, 58, 1.2) + e(180, 268, 130, 16, '#b4413c') + kneel(136, 270, LEAF, s=1.12, read=True) + rehal(246, 234, 1.15) + r(306, 250, 60, 16, '#8fdcb0', 7) + r(312, 238, 48, 14, '#fff', 7) + tasbih(284, 270, .9)

@art('mustahab', 'tahajjud')
def _(k): return room('night') + arch(258, 34, 104, 142, '#0d1840', GOLD) + moon(306, 96, 1.25) + star(280, 82, 1.2) + star(340, 130) + star(330, 70, .9) + c(66, 70, 30, '#fff', stroke=GOLD, stroke_width=5) + p('M66,70 V50 M66,70 H82', stroke=NAVY, stroke_width=4, stroke_linecap='round') + r(0, 186, 92, 36, '#6d84c4', 8) + r(4, 174, 44, 20, '#fff', 9) + r(0, 218, 98, 16, WOOD, 4) + mat(110, 256, 190, '#c99a2e') + prostrate(200, 266, '#c99a2e')
@art('mustahab', 'chasht')
def _(k):   # a woman at prayer: hands on the chest
    return room(k) + arch(36, 40, 120, 168, '#bfe3ff', '#fff') + sun(96, 104, 22) + p('M38,206 Q70,170 104,206 Q130,180 154,206Z', '#8cc48f') + p('M96,42 V206 M36,124 H156', stroke='#fff', stroke_width=5) + p('M156,60 L286,238 H190 L156,176Z', '#fff', opacity='.35') + lamp(350, 44, .9, False) + mat(196, 256, 116, '#b4413c') + g(e(8, -5, 18, 6, '#8d6b2a') + p('M-26,-4 Q-34,-70 -24,-118 Q-20,-172 4,-174 Q26,-172 25,-144 Q28,-128 24,-112 Q34,-60 32,-4Z', '#d7a73a') + p('M-24,-118 Q-20,-172 4,-174 Q26,-172 25,-144 Q26,-120 30,-96 Q14,-74 -26,-86Z', '#e9c25f') + p('M9,-163 Q24,-160 23,-145 Q22,-132 10,-131 Q3,-146 9,-163Z', SKIN) + limb([(-4, -112), (6, -96), (20, -106)], 12, '#c8962a') + e(23, -107, 8, 5.5, SKIN) + p('M-10,-70 Q-14,-36 -12,-6 M10,-68 Q14,-36 14,-6', stroke='#b98a24', stroke_width=2.5), 'translate(250,264)')
@art('mustahab', 'peer-jumerat')
def _(k):
    d = ''.join(r(108 + i * 27, 126 + j * 27, 21, 21, ('#f6bf45' if i in (1, 4) else '#e8eef8'), 5) + (moon(108 + i * 27 + 9, 126 + j * 27 + 11, .3, '#fff') if i in (1, 4) else '') for i in range(7) for j in range(4))
    return room(k, 252) + r(92, 62, 216, 184, '#fff', 14, stroke='#dbe4f2', stroke_width=2) + p('M92,76 Q92,62 106,62 H294 Q308,62 308,76 V104 H92Z', '#c98f1c') + ''.join(r(x, 50, 9, 26, '#6b7a90', 4) for x in (134, 257)) + ''.join(c(118.5 + i * 27, 115, 3, ('#c98f1c' if i in (1, 4) else '#b9c4d6')) for i in range(7)) + d + plate(52, 262, 40, dates(52, 259)) + glass(350, 268, 1.3) + sun(352, 52, 15)

@art('makruh', 'pani-zaya')
def _(k): return room(k, 252) + ''.join(r(8 + i * 56, 14 + j * 44, 50, 38, '#fff', 4, opacity='.5') for i in range(7) for j in range(3)) + tap(196, 74, 98, 20) + p('M96,164 H296 Q292,226 236,232 H156 Q100,226 96,164Z', '#fff', stroke='#c5d3e6', stroke_width=3) + e(196, 166, 98, 13, WATER) + e(196, 164, 60, 7, '#a9dcff') + p('M96,166 Q82,196 88,258 H106 Q98,204 108,172Z M296,166 Q312,196 306,258 H286 Q296,204 284,172Z', WATER, opacity='.85') + p('M30,272 Q60,246 140,254 Q220,240 290,254 Q360,248 376,272 Q300,294 200,290 Q90,296 30,272Z', WATER, opacity='.8') + p('M96,272 q30,-8 60,0 M220,270 q34,-8 66,2', stroke='#fff', stroke_width=3, stroke_linecap='round') + drop(136, 146, 1.1) + drop(256, 144, 1.2) + drop(74, 214) + drop(328, 206, 1.1) + drop(232, 128, .9)
@art('makruh', 'baayen-haath-khana')
def _(k): return meal(k, 1) + sit(200, 236, '#d9682a', left=(20, -108)) + e(216, 116, 7, 5, '#f3d9a4') + plate(200, 256, 60, p('M168,254 Q200,226 232,254Z', '#fff8e4', stroke='#ecd9a5', stroke_width=1.5) + e(188, 246, 7, 4, '#b4552d') + e(206, 242, 7, 4, '#b4552d') + e(218, 249, 6, 4, LEAF)) + glass(84, 266, 1.1) + c(290, 128, 21, '#ea580c') + p('M282,120 l16,16 M298,120 l-16,16', stroke='#fff', stroke_width=5.5, stroke_linecap='round')
@art('makruh', 'khade-peena')
def _(k): return room(k, 254) + arch(38, 48, 74, 120, '#fff', GOLD) + arch(50, 66, 50, 102, '#cfe6ff') + stand(196, 276, vest='#d9682a', arms='drink', s=1.18) + g(glass(0, 0, .95), 'translate(231,118) rotate(-38)') + r(296, 214, 62, 12, WOOD, 5) + r(302, 226, 9, 46, WOOD2) + r(343, 226, 9, 46, WOOD2) + r(296, 154, 10, 66, WOOD2, 4) + p('M326,142 v36 m-13,-14 l13,15 l13,-15', stroke='#15803d', stroke_width=6, stroke_linecap='round', stroke_linejoin='round')
@art('makruh', 'lehsun-masjid')
def _(k): return room(k, 236) + mosque(270, 236, 1.15) + g(p('M0,-70 Q-6,-44 -34,-30 Q-58,-8 -44,20 Q-24,38 0,34 Q24,38 44,20 Q58,-8 34,-30 Q6,-44 0,-70Z', '#fffaf2', stroke='#d9c3a8', stroke_width=2.5) + p('M-3,-50 Q-22,-14 -16,32 M3,-50 Q22,-14 16,32 M-14,-36 Q-40,-8 -34,24', stroke='#dcbfd4', stroke_width=3), 'translate(88,226) scale(1.1)') + g(p('M0,-54 Q-4,-34 -30,-22 Q-46,-2 -32,18 Q0,36 32,18 Q46,-2 30,-22 Q4,-34 0,-54Z', '#a63d6b') + p('M-2,-38 Q-20,-10 -12,26 M2,-38 Q20,-10 12,26', stroke='#d583a6', stroke_width=2.5) + p('M-8,24 l-4,10 M0,26 v11 M8,24 l4,10', stroke='#d9c3a8', stroke_width=2.5), 'translate(172,252)') + ''.join(p(f'M{x},{y} q9,-10 0,-20 q-9,-10 0,-20', stroke='#7c9a4a', stroke_width=4.5, stroke_linecap='round', opacity='.8') for x, y in [(54, 132), (88, 118), (122, 132)])
@art('makruh', 'idhar-udhar')
def _(k): return qibla_wall(k) + mat(96, 252, 122, '#c2571d') + stand(152, 258, vest='#d9682a', turn=-1) + p('M184,84 Q152,48 114,76', stroke='#ea580c', stroke_width=6, stroke_linecap='round') + p('M112,60 L111,80 L131,80', stroke='#ea580c', stroke_width=6, stroke_linecap='round', stroke_linejoin='round') + p('M86,108 h-34 m10,-9 l-10,9 l10,9', stroke='#ea580c', stroke_width=5, stroke_dasharray='6 7', stroke_linecap='round')

@art('haram', 'sharab')
def _(k): return room(k, 252) + g(p('M-15,-150 H15 V-100 Q34,-84 34,-56 V40 Q34,50 24,50 H-24 Q-34,50 -34,40 V-56 Q-34,-84 -15,-100Z', '#2f6b45') + r(-17, -164, 34, 20, '#7a2230', 4) + r(-34, -40, 68, 58, '#f3e3bd') + r(-24, -28, 48, 6, '#7a2230', 3) + r(-24, -14, 48, 6, '#c9a55c', 3) + r(-24, 0, 32, 6, '#c9a55c', 3) + p('M-24,-52 Q-24,-76 -12,-88', stroke='#8fc3a3', stroke_width=5, stroke_linecap='round'), 'translate(166,212)') + g(p('M-28,-88 H28 Q30,-44 0,-40 Q-30,-44 -28,-88Z', '#f7fbff', stroke='#b9cbe0', stroke_width=2) + p('M-27,-74 H27 Q24,-46 0,-44 Q-24,-46 -27,-74Z', '#8d1f36') + r(-3, -42, 6, 36, '#cddbeb') + e(0, -4, 24, 6, '#cddbeb'), 'translate(256,264)') + no(204, 150, 108)
@art('haram', 'jua')
def _(k):
    die = lambda x, y, t, pips: g(r(-34, -34, 68, 68, '#fff', 13, stroke='#c9d3e0', stroke_width=2) + ''.join(c(a * 18, b * 18, 6.5, NAVY) for a, b in pips), f'translate({x},{y}) rotate({t})')
    chip = lambda x, y, col: c(x, y, 22, col) + c(x, y, 22, 'none', stroke='#fff', stroke_width=5, stroke_dasharray='9 8') + c(x, y, 12, '#fff', opacity='.85')
    return room(k, 252) + g(r(-28, -42, 56, 84, '#fff', 8, stroke='#c9d3e0', stroke_width=2) + p('M0,-18 L15,2 L0,22 L-15,2Z', '#dc2626'), 'translate(126,134) rotate(-16)') + g(r(-28, -42, 56, 84, '#fff', 8, stroke='#c9d3e0', stroke_width=2) + p('M0,-20 Q22,2 16,12 Q8,20 0,10 Q-8,20 -16,12 Q-22,2 0,-20Z M-7,22 L0,8 L7,22Z', '#1f2937'), 'translate(168,122) rotate(6)') + die(178, 208, -10, [(-1, -1), (1, -1), (0, 0), (-1, 1), (1, 1)]) + die(258, 200, 14, [(-1, -1), (0, 0), (1, 1)]) + chip(250, 122, '#2563eb') + chip(286, 140, '#dc2626') + no(204, 160, 110)
@art('haram', 'sood')
def _(k): return room(k, 252) + p('M150,104 Q176,78 170,66 H222 Q216,78 242,104 Q278,150 266,212 Q258,240 196,240 Q134,240 126,212 Q114,150 150,104Z', '#caa05c') + r(160, 94, 72, 11, '#7a5628', 5) + p('M174,206 L222,140', stroke='#fff', stroke_width=11, stroke_linecap='round') + c(176, 150, 13, 'none', stroke='#fff', stroke_width=8) + c(220, 196, 13, 'none', stroke='#fff', stroke_width=8) + coins(94, 244, 3) + coins(296, 246, 3) + coins(334, 246, 7) + p('M282,184 L318,146 L334,158 L368,112 M368,112 l-20,2 M368,112 l1,20', stroke='#b91c1c', stroke_width=6, stroke_linecap='round', stroke_linejoin='round') + no(200, 154, 112)
@art('haram', 'gheebat')
def _(k):
    q = lambda x, y, w, h, tx: p(f'M{x},{y+h/2} Q{x},{y} {x+w/2},{y} Q{x+w},{y} {x+w},{y+h/2} Q{x+w},{y+h} {x+w/2},{y+h} L{tx},{y+h+20} L{x+w/2-16},{y+h-1} Q{x},{y+h} {x},{y+h/2}Z', '#fff', stroke='#dc2626', stroke_width=3) + p(f'M{x+20},{y+h*.38} H{x+w-20} M{x+20},{y+h*.64} H{x+w-36}', stroke='#f2a0a0', stroke_width=5, stroke_linecap='round')
    return room(k, 252) + stand(82, 280, vest='#b4413c', arms='greet', s=.98) + stand(168, 280, vest=NAVY, arms='down', flip=-1, s=.98) + q(70, 22, 116, 58, 104) + stand(332, 280, vest='#64748b', arms='down', s=.98) + p('M256,60 V268', stroke='#e58c8c', stroke_width=4, stroke_dasharray='3 12', stroke_linecap='round') + p('M322,62 q10,-16 20,0 q4,10 -10,16 v6', stroke='#64748b', stroke_width=5, stroke_linecap='round') + c(332, 96, 3.6, '#64748b')


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, (kind, f) in A.items():
        (OUT / f'{name}.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="800" height="600">{f(kind)}</svg>\n', encoding='utf-8')
    print(len(A), 'pictures,', sum(x.stat().st_size for x in OUT.glob('*.svg')) // 1024, 'KB')


if __name__ == '__main__':
    main()
