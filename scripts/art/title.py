"""The drowned abbey: title layers and 24-frame flame loops. Run from repo root."""
from math import sin, cos, atan2, hypot, pi, tau, sqrt
from random import Random
from pixel import Canvas


TITLE = "public/assets/splashes/title/"
INK = "#0b1020"
rng = Random(18063)
rand = rng.randrange


def motes(name, w, h, count, scale):
    c = Canvas(w, h)
    for _ in range(count):
        x, y = rand(8, w-8), rand(8, h-8)
        color = rng.choice(["#d5aa6377", "#62968e87", "#ad856654", "#ebb971ac"])
        c.rect(x, y, scale, scale, color)
        if rand(9) == 0:
            c.rect(x, y-scale, scale, scale, "#ffbb7240")
            c.rect(x, y+scale, scale, scale, "#ffbb7240")
            c.dot(x+scale+1, y-3, color)
    c.save(TITLE + name + ".png")


def fire(c, x, y, size, phase):
    # Three tongues with different wavelengths, anchored at the same coal bed.
    for width, height, color in [(1, 1, "#de4922"), (.86, .89, "#ff8827"),
                                 (.67, .71, "#ffd052"), (.41, .45, "#fff7ac")]:
        for j, side in enumerate([-1, 1, 0]):
            p = phase + 2*j
            h = round(size * height * (.88 - .36*abs(side) + .09*sin(2*p)))
            for i in range(h):
                t = i/h
                bend = t * (.09*sin(8*t-2*p) + .055*cos(p-4*t))
                cx = x + size * (side*(.145+.06*t)*width + bend)
                r = round(size * (.175-.08*abs(side)) * width * (1-t)**.75 *
                          (.95 + .21*sin(t*11-3*p)))
                c.rect(round(cx)-r, y-i, 2*r+1, 1, color)
    for j in range(6):
        t = (phase/tau + j/6) % 1
        dx = (-1)**j * (.22+.08*sin(j+t*5))
        c.rect(x+dx*size, y-size*(.2+.82*t), 1, 1+(t < .6),
               "#ffce58" if t < .52 else "#fa8227b0")


def sheet(name, cell, h):
    c = Canvas(256, h)
    for i in range(24):
        row, col = divmod(i, 256//cell)
        x = col*cell + cell//2
        y = row*cell + round(.84*cell)
        phase = i*tau/24
        for radius in range(cell//2-1, 0, -1):
            alpha = round(95*(1-2*radius/cell)**2)
            c.ellipse(x, row*cell+cell//2, radius, radius, (255, 93, 23, alpha))
        size = round(cell*(.75 if name == "tall" else .64))
        c.ellipse(x, y-1, round(.19*size), 3, "#ff8120")
        c.ellipse(x, y-1, round(.15*size), 2, "#ffda66")
        fire(c, x, y, size, phase)
    c.save("public/assets/effects/fireball-" + name + ".png")


def horizon(c):
    # Overlapping aqueducts and distant spires in the blue haze.
    for y in range(205):
        a = min(255, y*4)
        light = max(0, 1-abs(167-y)/120)
        c.rect(0, y, c.w, 1, (20+int(37*light), 31+int(69*light), 49+int(62*light), a))
    for level in range(2):
        shade = ["#294453", "#1d3041"][level]
        for x in range(0, 1024, 16):
            y = rand(71, 147)+level*28
            w = rand(5, 12)
            c.rect(x, y, w, 204-y, shade)
            for i in range(w*3):
                half = i//6
                c.rect(x+w//2-half, y-w*3+i, half*2+1, 1, shade)
            for wy in range(y+5, 175, 11):
                if not rand(4):
                    c.rect(x+2, wy, 1, 3, "#ae9964")
                    c.rect(x+4, wy, 1, 3, "#937a57")
        # A few wisps pool around the foot of each tower.
        for y in range(98+level*47, 204):
            density = min(.78, (y-98-level*47)/85)
            for x in range(1024):
                k = 4*(y*1024+x)
                f = round(density*(.87+.12*sin(x/27+y/4))*12)/12
                c.dot(x, y, tuple(round(a+(b-a)*f) for a,b in
                                  zip(c.data[k:k+3], (57, 99, 109))))
        for _ in range(42):
            x, y = rand(1024), rand(107+level*42, 199)
            c.rect(x, y, rand(6, 41), 1, "#304f5a")
    for x in range(0, 1024, 64):
        c.rect(x, 141, 64, 7, "#152535")
        c.rect(x, 140, 64, 1, "#507075")
        for i in range(64):
            d = abs(i-32)
            end = 210 if d >= 26 else 176-round(sqrt(26**2-d**2))
            c.rect(x+i, 148, 1, end-148, "#152535")
        c.rect(x+3, 170, 5, 41, "#1b3444")
        c.rect(x, 134, 4, 6, "#152535")
        c.rect(x+31, 134, 3, 6, "#152535")


def vault(c, cx):
    # Hand-cut voussoirs, radial seams and multiple bands of raised trim.
    stone = ["#243040", "#1e2536", "#273344", "#192333", "#303948"]
    for x in range(-128, 128):
        top = 16+rand(-1, 3)+round(3*sin(x*.12)+4*sin(x*.32))
        for y in range(top, 134):
            r = hypot(x, 134-y)
            if r < 101:
                break
            angle = (atan2(x, 134-y)/pi + .5)*23
            joint = (angle % 1)*15
            if r > 132:
                k = (x+16*(y//13%2))%32
                color = INK if y%13 == 0 or k == 0 else stone[(x//32+y//13)%4]
            elif r > 129 or r < 103 or 110 < r < 112 or joint < 1:
                color = INK
            elif r > 128 or 112 <= r < 113 or 105 <= r < 106:
                color = "#54606a"
            elif r < 105 or 113 <= r < 116:
                color = "#141e31"
            elif joint < 2:
                color = "#424959"
            else:
                color = stone[(int(angle)*7+cx//128)%5]
            if rand(59) == 0:
                color = "#1b2231"
            c.dot(cx+x, y, color)
    # Broken cornice and tiny ivy curtains.
    for x in range(cx-128, cx+128, 8):
        y = rand(15, 21)
        c.rect(x, y, 8, 11, "#141b29")
        c.rect(x+1, y, 7, 1, "#46505a")
        if rand(5) == 0:
            for i in range(rand(5, 30)):
                u = x+round(2*sin(i/4))
                c.dot(u, y+i, "#10212b")
                if i%3 == 0:
                    c.rect(u-2*(i%2), y+i, 3, 2, rng.choice(["#244241", "#345150"]))
    for side in (-1, 1):
        # Heavy drooping chains and forked wine-red pennants.
        for i in range(72):
            x, y = cx+side*(46+i), round(39+24*sin(i/31)+i*.35)
            c.rect(x, y, 1, 3, INK)
            if i%4 == 0:
                c.dot(x, y, "#767270")
        for i in range(18):
            x = cx+side*(74+i)
            end = 103+abs(9-i)+rand(3)
            c.rect(x, 71, 1, end-71, ["#491f32", "#6a2b38", "#553043"][i//6])
            if i in (1, 16):
                c.rect(x, 73, 1, end-76, "#af7546")
            c.dot(x, end-3, "#ce9457")
        x = cx+side*83
        c.rect(x-11, 69, 23, 2, "#916449")
        for k in (-1, 1):
            c.line(x, 78, x+k*5, 87, "#be8957")
            c.line(x, 96, x+k*5, 87, "#be8957")
        c.rect(x-1, 84, 3, 7, "#e5b361")


def pier(c, x):
    for y, w, h in [(118, 34, 6), (124, 31, 5), (129, 27, 6), (135, 24, 57),
                    (192, 27, 6), (198, 32, 6), (204, 37, 7)]:
        c.rect(x-w, y, w*2, h, INK)
        for d in range(-w+2, w-1):
            color = ["#222d40", "#374051", "#283344", "#141a2a"][abs(d)//5%4]
            c.rect(x+d, y+1, 1, h-3, color)
            c.dot(x+d, y+1, "#5b6069")
        for i in range(w//2):
            c.rect(x+rand(-w, w), y+rand(h), rand(1, 5), 1, "#191e2a")
    c.rect(x-10, 134, 21, 55, INK)
    c.rect(x-8, 135, 17, 52, "#241d2a")
    for side in (-1, 1):
        c.line(x+7*side, 167, x, 185, "#92644a")
    # Local firelight washes the existing stone and the water line.
    for j in range(81, 248):
        for i in range(-63, 64):
            r = hypot(i, (j-149)*.96)
            f = max(0, 1-r/63)**3
            if j > 209:
                f = max(0, 1-abs(i+rand(-7, 8))/24)**2 * rng.random()*.6
            if not f:
                continue
            k = 4*(j*c.w+x+i)
            red, green, blue = c.data[k:k+3]
            c.dot(x+i, j, (min(255, red+int(224*f)), green+int(84*f), blue+int(11*f)))
    for i in range(13):
        w = 13-i//2
        c.rect(x-w, 155+i, w*2+1, 1, "#141421")
        c.dot(x-w+1, 155+i, "#b56436")
        c.dot(x+w-1, 155+i, "#8f4932")
    c.rect(x-14, 155, 29, 2, "#f59445")
    c.rect(x-10, 160, 21, 1, "#8d513a")
    c.rect(x-7, 165, 15, 1, "#643b31")
    fire(c, x, 154, 30, rng.random()*tau)


def abbey():
    c = Canvas(1024, 256)
    horizon(c)
    for cx in range(0, 1025, 256):
        vault(c, cx)
    c.rect(0, 201, 1024, 55, INK)
    for y in range(201, 256):
        for i in range(62):
            c.rect(rand(1024), y, rand(2, 29), 1,
                   rng.choice(["#1e3040", "#182235", "#12192a", "#253a47"]))
    for cx in range(0, 1025, 256):
        for i in range(7):
            w = 48+i*9
            y = 193+i*6
            c.rect(cx-w, y, w*2, 6, "#111928")
            c.rect(cx-w, y, w*2, 2, "#344450")
            for j in range(14):
                c.rect(cx+rand(-w, w), y, rand(2, 9), 1, "#202738")
    for x in range(128, 1024, 256):
        pier(c, x)
    c.save(TITLE + "archs.png")


if __name__ == "__main__":
    abbey()
    motes("back_clusters", 512, 512, 455, 1)
    motes("mid_mixed", 2048, 1024, 960, 2)
    motes("front_small", 1024, 512, 104, 3)
    sheet("short", 47, 256)
    sheet("tall", 61, 512)
