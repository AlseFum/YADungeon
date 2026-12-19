"""Original cut-stone tiles and seamless pools. Run with python3 scripts/art/terrain.py."""
from math import sin, tau
from pathlib import Path
from random import Random

from pixel import Canvas

OUT = Path("public/assets/environment")
INK = "100f1b"
BRASS = "de923e"
LIGHT = "ffe89b"
WOOD = ["291822", "54282a", "88402a", "b66432", "e49a49"]
LEAF = ["152931", "244338", "356443", "579044", "90bd53", "d4df70"]

# Mortar, paving ramp, wall face ramp, cutaway and coping.
SEWER = "2a353b 384348 414d4e 465254 515f5b 5c6b62 1b242c 303b40 405057 546569 728683 151b25 202934 384651 7a9787".split()
PRISON = "332c40 433b4f 51465a 574c60 65576a 746476 211c31 383049 4b4059 69566c 937884 191627 29223a 453951 b78870".split()


def paving(c, p, frame):
    r = Random(frame + 19)
    c.rect(0, 0, 16, 16, p[0])
    # Stones are battered on two edges; a half-joint breaks up the grid.
    slabs = [(0, 0, 15, 15)]
    if frame == 6:
        slabs = [(0, 0, 15, 8), (0, 9, 15, 6)]
    elif frame == 12:
        slabs = [(0, 0, 7, 15), (8, 0, 7, 15)]
    for x, y, w, h in slabs:
        c.rect(x, y, w, h, p[1])
        c.rect(x, y, w-1, h-1, p[2])
        c.rect(x+1, y, w-3, 1, p[4])
        c.rect(x, y+1, 1, h-3, p[3])
        c.rect(x+2, y+1, w-5, 2, p[3])
        c.rect(x+1, y+3, w//3, 1, p[3])
        c.dot(x, y, p[0])
        c.dot(x+w-1, y+h-1, p[0])
        for _ in range(w*h//24):
            c.rect(r.randrange(x+1, x+w-2), r.randrange(y+1, y+h-1), r.randint(1, 2), 1, p[r.choice((1, 3, 3, 4))])
    if frame == 12:
        for x, y in [(8, 8), (9, 8), (10, 7), (10, 6), (11, 5), (12, 5), (13, 4), (14, 4)]:
            c.dot(x, y+1, p[4])
            c.dot(x, y, p[0])
    if frame == 1:
        for x in range(2, 13):
            for y in range(2, 13):
                d = abs(x-7)+abs(y-7)
                if d in (1, 4, 5):
                    c.dot(x, y, p[5 if d == 4 else 0])


def garden(c, tall):
    r = Random(708)
    if not tall:
        c.rect(0, 0, 16, 16, LEAF[1])
        for _ in range(26):
            c.ellipse(r.randrange(16), r.randrange(16), r.randrange(1, 4), 1, r.choice(LEAF[:3]))
    else:
        c.ellipse(8, 12, 8, 3, LEAF[0])
    for y in range(9 if tall else 4, 17, 3):
        for x in range(r.randrange(3), 17, 3):
            for dx in (-3, 2, 0):
                h = r.randint(5, 9) if tall else r.randint(2, 4)
                shade = r.randint(2, 3)
                c.line(x+1, y, x+dx+1, y-h+1, LEAF[0])
                c.line(x, y, x+dx, y-h, LEAF[shade])
                c.line(x, y, x+dx/2, y-h/2, LEAF[1])
                c.dot(x+dx, y-h, LEAF[shade+1])
    if tall:
        for x, y in [(3, 4), (10, 2), (13, 6)]:
            c.rect(x, y, 1, 2, "ed9848")
            c.dot(x, y-1, LIGHT)


def stairs(c, p, down):
    paving(c, p, 0)
    c.rect(1, 1, 14, 14, INK)
    for i in range(4):
        k = 3-i if down else i
        y = 2+3*i
        c.rect(2, y, 12, 2, p[7+k])
        c.rect(2, y, 12, 1, p[8+k] if k < 3 else p[14])
    for x in (1, 13):
        c.rect(x, 2, 2, 12, p[13])
        for y in (2, 6, 10):
            c.rect(x, y, 2, 3, p[9])
            c.rect(x, y, 2, 1, p[14])
    # Lit direction glyphs remain legible when a character stands here.
    color = "ffaf45" if down else "5aebc3"
    for i in range(4):
        y = 12-i if down else 3+i
        for x in (7-i, 8+i):
            c.rect(x, y-1, 1, 4, INK)
            c.rect(x, y, 1, 2, color)
            c.dot(x, y, LIGHT)


def rubble(c, p):
    paving(c, p, 12)
    for x, y, r in [(4, 4, 2), (11, 6, 3), (2, 11, 1), (7, 12, 3), (13, 14, 1), (9, 2, 1)]:
        c.ellipse(x, y, r+1, 1, p[6])
        c.rect(x-r, y-r, 2*r+1, r, p[7])
        c.rect(x-r, y-r, r, r, p[9])
        c.rect(x-r+1, y-r-1, 2*r-1, 1, p[10])


def alchemy(c):
    c.ellipse(8, 14, 8, 1, "13101bc0")
    for x in (2, 11):
        c.rect(x, 9, 3, 6, WOOD[0])
        c.rect(x, 11, 2, 3, WOOD[2])
        c.rect(x, 13, 2, 1, BRASS)
    c.rect(0, 7, 16, 4, INK)
    c.rect(1, 7, 14, 3, WOOD[2])
    c.rect(1, 7, 14, 1, WOOD[4])
    c.rect(2, 8, 11, 1, WOOD[3])
    c.rect(2, 3, 3, 5, "3f3165")
    c.rect(2, 4, 3, 3, "c662dc")
    c.dot(3, 4, "ffd3ff")
    c.dot(3, 2, BRASS)
    c.ellipse(10, 6, 4, 3, INK)
    c.rect(8, 1, 5, 5, INK)
    c.rect(9, 1, 3, 5, "367c89")
    c.rect(8, 1, 5, 1, "bbffe8")
    c.ellipse(10, 6, 3, 2, "1c7e77")
    c.ellipse(10, 6, 3, 1, "3be3b8")
    c.rect(8, 5, 2, 1, "e7ffdd")
    c.dot(10, 3, "bcfff3")


def fence(c):
    for y in (5, 11):
        c.rect(0, y, 16, 3, WOOD[0])
        c.rect(0, y, 16, 1, WOOD[3])
        c.rect(0, y+1, 16, 1, WOOD[2])
    for x in (1, 6, 11):
        c.rect(x, 3, 4, 13, WOOD[0])
        c.rect(x+1, 2, 2, 13, WOOD[3])
        c.rect(x, 3, 1, 11, WOOD[4])
        c.rect(x+2, 4, 1, 11, WOOD[2])
        c.rect(x+1, 1, 2, 1, WOOD[4])
        for y in (5, 11):
            c.dot(x+1, y, LIGHT)
            c.dot(x+1, y+1, INK)


def coping(c, p, mask, y, h):
    """Horizontal cross section; east and west are independently exposed."""
    c.rect(0, y, 16, h, p[11])
    for bit, x, d in ((1, 15, -1), (2, 0, 1)):
        if mask & bit:
            for i, k in enumerate((6, 14, 9, 12)):
                c.rect(x+i*d, y, 1, h, p[k])


def lintel(c, p, mask):
    c.rect(0, 10, 16, 1, "0b0c1766")
    coping(c, p, mask, 11, 5)
    left = 1 if mask & 2 else 0
    right = 15 if mask & 1 else 16
    c.rect(left, 11, right-left, 1, p[6])
    c.rect(left, 12, right-left, 1, p[14])
    c.rect(left+1, 13, right-left-2, 1, p[9])
    c.rect(left+3, 14, right-left-6, 1, p[12])
    c.rect(6, 12, 2, 1, p[9])
    c.dot(8, 13, p[8])


def facade(c, p, mask, door, alt):
    coping(c, p, mask, 0, 3)
    c.rect(0, 3, 16, 13, INK)
    for row, offset in enumerate((0, -6, 0)):
        y = 4+row*4
        for x in range(offset, 16, 12 if alt else 8):
            w = 11 if alt else 7
            shade = 8-row//2
            c.rect(x, y, w, 3, p[shade])
            c.rect(x+1, y, w-2, 1, p[shade+1])
            c.rect(x+w-2, y+1, 2, 2, p[shade-1])
            c.dot(x+1, y+2, p[shade-1])
    c.rect(0, 2, 16, 1, p[13])
    c.rect(0, 3, 16, 1, p[10])
    c.rect(0, 4, 16, 1, p[8])
    c.rect(5, 3, 1, 2, p[7])
    c.rect(1, 3, 3, 1, p[14])
    for bit, x in ((1, 12), (2, 0)):
        if mask & bit:
            c.rect(x, 2, 4, 14, p[6])
            for y in (3, 7, 11):
                c.rect(x, y, 4, 3, p[8])
                c.rect(x, y, 4, 1, p[10])
                c.rect(x, y+1, 1, 2, p[9])
            c.rect(x, 14, 4, 1, p[9])
    if door:
        c.rect(5, 5, 6, 11, INK)
        c.rect(6, 5, 4, 11, WOOD[2])
        c.rect(6, 5, 1, 11, WOOD[4])
        for y in (6, 12):
            c.rect(5, y, 6, 2, p[13])
            c.dot(7, y, BRASS)
    elif p is SEWER and not mask & 2:
        for x, h in ((0, 2), (1, 4), (2, 3), (3, 1), (5, 2)):
            c.rect(x, 4, 1, h, LEAF[1])
            c.dot(x, 4, LEAF[3])
            c.dot(x, 3, LEAF[2])
    elif p is PRISON and not mask:
        c.rect(4, 6, 8, 6, INK)
        for x in (5, 7, 9):
            c.rect(x, 6, 1, 6, p[9])
            c.dot(x, 6, p[10])
        c.rect(4, 12, 8, 1, p[10])


def gate(c, p, opened):
    paving(c, p, 0)
    c.rect(0, 0, 16, 4, INK)
    c.rect(3, 4, 10, 5, p[6])
    for x in (0, 12):
        c.rect(x, 0, 4, 16, INK)
        c.rect(x+1, 0, 2, 14, WOOD[2])
        c.rect(x+1, 0, 1, 14, WOOD[4])
        for y in (1, 11):
            c.rect(x, y, 4, 3, p[8])
            c.rect(x, y, 4, 1, p[10])
            c.dot(x+1, y+1, BRASS)
    if opened:
        c.rect(3, 0, 2, 11, WOOD[1])
        c.rect(4, 0, 1, 10, WOOD[3])
        c.dot(5, 6, LIGHT)
        return
    c.rect(3, 0, 10, 15, INK)
    for x in (3, 6, 9):
        c.rect(x, 0, 3, 14, WOOD[1])
        c.rect(x, 0, 2, 13, WOOD[3])
        c.rect(x, 1, 1, 11, WOOD[2])
    for y in (2, 10):
        c.rect(3, y, 10, 3, INK)
        c.rect(3, y, 10, 1, p[9])
        c.rect(3, y+1, 10, 1, p[13])
        for x in (4, 11):
            c.dot(x, y+1, BRASS)
    c.ellipse(10, 7, 2, 2, WOOD[0])
    c.ellipse(10, 7, 1, 1, BRASS)
    c.dot(10, 6, LIGHT)


def side_panel(c, p, start, end):
    c.rect(5, start, 6, end-start, INK)
    c.rect(6, start, 4, end-start, WOOD[2])
    c.rect(7, start, 2, end-start, WOOD[4])
    for y in range(start+1, end-1, 6):
        c.rect(5, y, 6, 2, p[13])
        c.rect(7, y, 2, 1, BRASS)
        c.dot(7, y, LIGHT)


def structure(c, p, f):
    if f in (56, 57, 112, 113):
        gate(c, p, bool(f%2))
    elif f == 116:
        paving(c, p, 6)
        c.rect(4, 0, 8, 2, INK)
        c.rect(5, 0, 6, 1, WOOD[3])
    elif f == 227:
        side_panel(c, p, 8, 16)
    elif 80 <= f <= 99:
        facade(c, p, f%4, 88 <= f < 92, f >= 96)
    elif 144 <= f < 160:
        m = f-144
        coping(c, p, (m & 1)|((m & 8) >> 2), 0, 11)
        coping(c, p, (m & 6) >> 1, 11, 5)
        # Only turn the rim where a corridor ends. Straight vertical
        # sections must match at both ends, even for one-cell pillars.
        for here, below, x in ((1, 2, 12), (8, 4, 0)):
            if m & here and not m & below:
                c.rect(x, 11, 4, 1, p[6])
                c.rect(x, 12, 4, 1, p[14])
                c.rect(x, 13, 4, 1, p[9])
    elif f in (224, 225):
        c.rect(0, 11, 16, 5, INK)
        c.rect(0, 12, 16, 3, WOOD[2])
        c.rect(1, 12, 14, 1, WOOD[4])
        for x in (1, 11):
            c.rect(x, 12, 4, 4, p[13])
            c.rect(x, 12, 4, 1, p[10])
            c.dot(x+1, 14, BRASS)
        if f == 224:
            c.rect(6, 13, 4, 3, WOOD[1])
    else:
        lintel(c, p, f%4)
        if f >= 212:
            side_panel(c, p, 0, 13)
        if f >= 208:
            c.rect(4, 10, 8, 5, INK)
            c.rect(5, 11, 6, 3, WOOD[2])
            c.rect(5, 11, 6, 1, WOOD[4])
            c.rect(7, 12, 2, 1, BRASS)


def shore(c, p, mask):
    for x in range(16):
        for y in range(16):
            distances = [(y, x), (15-x, y), (15-y, x), (x, y)]
            edges = [(d, t, i) for i, (d, t) in enumerate(distances) if mask & (1 << i)]
            if not edges:
                return
            d, t, i = min(edges)
            d -= int(t in (3, 4, 5, 11, 12))
            if d <= 0:
                c.dot(x, y, p[4 if t not in (2, 10) else 1])
            elif d == 1:
                c.dot(x, y, p[6])
            elif d == 2 and i == 0:
                c.dot(x, y, "1019329d")
            elif d == 2 and t in (0, 1, 4, 5, 6, 9, 10, 13, 15):
                c.dot(x, y, "aff7ebb0")
            elif d == 3 and t in (3, 11, 12):
                c.dot(x, y, "77e4e986")


def pool(index, colors):
    c = Canvas(32, 32)
    palette = colors.split()
    a = tau/32
    for y in range(32):
        for x in range(32):
            h = sin(a*(3*y+x)+sin(a*x*2)) + 0.65*sin(a*(6*y-x)+sin(a*x*3))
            c.dot(x, y, palette[0 if h < -.8 else 1 if h < .3 else 2])
    r = Random(24+index)
    for _ in range(24):
        x, y = r.randrange(32), r.randrange(32)
        n = r.randint(2, 6)
        for i in range(n):
            c.dot((x+i)%32, (y+(i == 0))%32, palette[3])
        if n > 4:
            c.dot((x+2)%32, y, palette[4])
            c.dot((x+n+2)%32, (y-1)%32, palette[3])
    c.save(OUT/f"water{index}.png")


def sheet(name, p):
    atlas = Canvas(256, 256)
    ids = [0, 1, 2, 6, 12, 16, 17, 56, 57, 64, 66, 70, 112, 113, 116, 121, 224, 225, 227]
    for start, count in ((32, 16), (80, 4), (88, 4), (96, 4), (144, 16), (192, 4), (208, 8)):
        ids.extend(range(start, start+count))
    for f in ids:
        c = Canvas(16, 16)
        if f in (0, 1, 6, 12):
            paving(c, p, f)
        elif f in (2, 66):
            garden(c, f == 66)
        elif f in (16, 17):
            stairs(c, p, f == 17)
        elif f == 64:
            alchemy(c)
        elif f == 70:
            rubble(c, p)
        elif f == 121:
            fence(c)
        elif 32 <= f < 48:
            shore(c, p, f-32)
        else:
            structure(c, p, f)
        alpha = c.data[3::4]
        if f == 32:
            assert not any(alpha)
        elif 32 < f < 48 or f in (64, 66, 121) or f >= 192:
            assert min(alpha) == 0 and max(alpha) == 255, f
        else:
            assert min(alpha) == 255, f
        for y in range(16):
            pos = ((f//16*16+y)*256+f%16*16)*4
            atlas.data[pos:pos+64] = c.data[y*64:y*64+64]
    atlas.save(OUT/f"tiles_{name}.png")


if __name__ == "__main__":
    sheet("sewers", SEWER)
    sheet("prison", PRISON)
    pool(0, "103446 164657 205965 367c81 74cac1")
    pool(1, "182343 213456 2b446b 436391 85b4d2")
    pool(2, "183239 1e4549 285a57 487c6e 88b998")
    pool(4, "332343 43305a 543973 815892 c797cb")
