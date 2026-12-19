"""Draw the lantern expedition and its bestiary. Run from the repository root."""
import json
from pathlib import Path
from pixel import Canvas

ROOT = Path("public/assets/sprites")
CELLS = {
    "hero": (12, 15), "rat": (16, 15), "undead": (12, 16),
    "slime": (14, 12), "snake": (12, 11), "wraith": (14, 15),
    "brute": (12, 16), "shaman": (12, 15),
}
ART = {}


def draw(name, palette, rows):
    # Each scanline is centered within the widest line, unless padded with dots.
    ART[name] = (palette, rows.split())


TEAL = "18516a 178f96 52ded0 f39534"
BONE = "575368 a99d94 f6e8c2 e9425f"
EMBER = "822942 e5533d ffa552 ffd851"
MOSS = "2d5760 66914b b4de5a ff9846"
VIOLET = "4a346f 8751ae e597f6 56f6e7"
STEEL = "374060 63749b b1d6df ff6841"
HIDE = "694054 b6694e e9ac68 f9d344"

# d = shadow, m = base, h = light; a = accent, w = white, k = ink.
draw("hero", TEAL, """
    ..aa.... .aww... .ah..
    hhhhm hhmmmmd hmmddddm hmkkkakk mdkwkkwk ddkakka
    ..aaaaa. aaahhddma. a.dmamd.. .hmdmmm.. .ddakaa.. .dd..dd..
""")
draw("rat", "573852 946679 d9a4a0 f98289", """
    ....hh...hh.. ....haa.mad.. ....hammmd...
    ...hhmmmhhm.. h..hmmmdmkwm. a.hmmmdmmkka. .ammdmdmhhhww
    ..dmdddhhhd.. ..aa....aa...
""")
draw("slime", MOSS, """
    ..h....a.. ...m..h... hhhhmm hwwhmmmm hmmmdmmdm mmmkwmmkwm
    dmmkkmmkkm dmmmhhaammmd dddddmmdddd
""")
draw("snake", "326454 58b64e d3ef74 ff5749", """
    ..hhhhh ..hmmdmm .hmmkwmw .dmmmkkk ...mhh.a h..dha..
    m.hhhmm. dhmmddmh. dddmmddd
""")
draw("wraith", "343273 6650cf a88cff 63ffed", """
    .a....... ...h..h.. ..hmmmm.. .hmmdddm. .hmdkkkkm .mdkakakd .mdkwkwkd
    hddkkkkdd hmadkakdam .dmmddmd. ..dmmmd.. ..md..m.. .a...a...
""")
draw("brute", HIDE, """
    h.....h hhmmmh hmamamd mmdmmdm mkkmkkm maamwaa mwddkwd
    hhmamamhh hmmddkdmhm mddhmhmddm hhdmmmdmhh ddkkaakkdd mmmddmm dd...dd
""")
draw("undead", BONE, """
    hm..h. hhmmhm hmhhmmd hkkhmkk mkaamk dmhkhm mhahm
    mmdmdmdm hmmdddmh hkhhkhkh m.dmd.m h.aaa.h md..md h...h
""")
def mage(name, palette, crest):
    draw(name, palette, crest + """
      .hhmmm.... .hmdkkk.a. .mdkwkw.w. .dmkaka.a. .ddhhmd.m.
      .hmmamd.m. hmmhammmh. mdmmamddm. .mmdhmd.m. dmdmhmmdm.
    """)


mage("shaman", MOSS, "h......h.. .m....m... .hhahh....")
mage("shaman-red", EMBER, "...h...... .hhh...... hhhmhh....")
mage("shaman-blue", TEAL, "...w...... ...a...... .hhahh....")
mage("shaman-purple", VIOLET, "..h.h..... .hmamh.... .hmmmh....")
mage("warlock", "432e5f 753477 ce4b80 a1eb5b", "h.....h... hm...mh... .hhamh....")
mage("necromancer", "35314f 6f689a c0bdcf 9ae959", "...hhm.... ..hkkm.... ..hhhm....")

draw("gnoll", HIDE, """
    .h.....h.. .hmmmhmh.. .dammmmd.. .hmmdmmhk. .mmkwmhhkk .dmmddhhw. .dddmmd...
    .hhaaam... .mhmmdm..h .mdhmdmmhh .hdhhdd.a. ..dmdmm.m. ..md.dd... ..dd..dd..
""")
draw("guard", STEEL, """
    .aaa.... ..da.... hhhhhh hmmammm hmhahmdm mddddddd dkkwkkwk mmdhdhmd
    .aaaamm.. hhhmddmhm hmamhmmmd hmamhddhh .hmm.aa.. .dhm.mm.. .dd..ddd.
""")
draw("skeleton", BONE, """
    hhhhm hhhmhhm hwmmhhm hkkkhkk hkkahka mhhkkhm .mhmhm.
    .aaam....h hhmmhm...w m.hhmhh..h h.mhhm..hm m.mhmhmm.a h..mdm...d ..m..m.... ..hh.hh...
""")
draw("thief", "343450 645479 afa2dc ec4772", """
    hhmmm hhmhmmd hmdhhmmd mdkkkkkk ddkawkwk .aaaaad.
    aaaadmmm... .mhmmdmd..w .ddhmmdm.wh .amdadmmha. ..dmmdd..d. .mm..md.... .dd...dd...
""")
draw("shopkeeper", HIDE, """
    .....a.... ..aaaaa... .hhhhaam.. aaahhhhhaa .hhmhhmm.. .mkkmkkm.. .hkwhkwm.. .hhaahhm..
    .mmhhmd... .hhmmmh... hmmhaahmm. hmhaaaahm. .maaaaaa.. .mm...mm..
""")
draw("monk", "984331 d98946 ffc883 ffec84", """
    hhhh hhhhmm hwhhhmm hhmhhmm mkkhmkk mhmmmmd .dmhhm.
    .aaahmm.. .ahaaam.h haamdaahm maahhmmdd .aaammd.. ..mmdmm.. .dd...dd.
""")
draw("tengu", "48265d 873b81 db6187 ffb829", """
    a..a..a .aa.aa. .hmmmh. .mddddm. .dwhwwhw .dkkwkkm .dhaahah ..dddaaak
    aaamhhdm... .amdmhdm..w ..hdmhhm.wh ..mdmddmha. ..dmaaam... ..md..md... .dd...ddd..
""")
draw("ghoul", "4e4568 807486 bdc894 ff725c", """
    ..mh.h. hmmmhhm hhmhmmm mmkkmkk mdkakda mmhhkkm dmhaha
    hhmmdmmmh mmmmhmdmm hmddamdmh mhmdmmdmm hm.aaa.hm .ddd.ddd. .hm..hm..
""")
draw("succubus", "71265d c34175 ff9291 ffb438", """
    ...h....h... ...mhhhhm... ...hmmmma... ..hmmhhhm... h.mhkkhkk..h hmmdhahhm.hm hdmmdmmdmmdh
    mddmahamdddm m.dmhmhmd..m ..hahmhmh... .d.mama.m... ..dm...m.... .d.md.dm.... .ah.........
""")
draw("golem", "454b61 776c70 d5a678 75f1d2", """
    hhmmm hhhdmmmd hmdkkkkd dmkkaakk dddmmmmmd hhhhddkddhhhh hmmmhhamhhmmm mdddmhawahdddm
    mhhmdmhamdmhhm hmmmdhmdmdmmmd mdddkddddkdddm dmmmd....dmmmd ..mmmd..mmd... .hhmmd..hhmmd.
""")
draw("dm100", STEEL, """
    ..a..... ..d..... ..hhhhhh. .hmmmmmmh. hmmkkkkkmh mmdkaawakm dmdkaaaakm .dmhhhhhd.
    hmdddmddhm dm.mamm.md hh.dada.hh .dd....dd.
""")
draw("dm200", "494159 967257 f3be62 ff4c4c", """
    .h........h. .m..hhhh..m. .d.hmmmmh.d. hhhmdkkdmhhh hmmhkawakhmm mmmhkkaakhmm dmdmhhhhmddd
    hhhhddddhhhh hhmmdamammhh mddmdamamddm hhmmdamammmh mmdmdhhhmdmm .dddddddddd. .hmhmdhmhmd.
""")
draw("swarm", HIDE, """
    ...w..w..... ...haad..w.w ..aakaw..ham ....d....aka w.w...w.w... mam...hah... aka...ama... .....aka..w.h ..w.w.....mam ..hah.....aka ..aka........
""")
draw("crab", EMBER, """
    .h..h....h..h. hh..h....h..hh hmhmh....hmhmh mmmm.h..h.mmmm .dd..kw.kw.dd. ..mhhaaaahhm.. .hhmmmmmmmmhh.
    .hmmdwaawdmmh. hmddhhmmhhddmh m.hmddddddmh.m .m.m......m.m.
""")
draw("bat", VIOLET, """
    ..h........h.. .hm........mh. hmm..h..h..mmh hmmd.hmmh.dmmh hmdmdhmmhdmdmh mddmdkaakdmddm d..mdkwwkdm..d ...d.mddm.d... .....a..a.....
""")
draw("spinner", VIOLET, """
    .h...hhh...h. ..m.hmmm..m.. h.mdmahmm.dm.h .mdmmmahmdmd. ..dmmdddmmd.. hmdmkaaaakmdh m.dmkwaawkm.m .h.dmhmmh.dh. m..ham..mah.m ...m......m..
""")
draw("scorpio", "453651 6d5588 c1a4e9 8ffd75", """
    .hhh.......... hmmmh......... hm..a......... md..a......... hm.........h.h .m...hhhm..hmh .hmhhmmmdm.mmm ..mmmkaakwmd.. .dmmdkwwkkmhh. mh.mdmmmmmdhmh m.hm.d..d..h.h ...h..h..h....
""")
draw("piranha", TEAL, """
    .....h.h.... .....hmh.... h...hhmmh... hm.haammmhh. hmmmaammkkhm mmdmaammkawm dmdmaahmhhh. md.dmhwkwwww h...dmkkkkk. .....dhwwwhm ......mdm...
""")
draw("eye", "59305f a53a77 f86288 92ffce", """
    .a....a....a. .m....h....m. ..hmhhhhhmh.. ..hmwwwwwmh.. .hmwwaaawwmh. .hmwaakwawmh. .mmaakkkaamm. .dmwaakkawmh. ..dmwwwwwmd.. ..mdmmmmmdm.. .h..mdmdm..h. ....a.m.a....
""")
draw("goo", "1a4051 236972 50b8b7 ffc536", """
    ..a.......a... ...h.....m.... ...hh..hhm.... ...hmmmhmh.... ..hmmmmmhmh... ..hmmdmmddm... .hmmdkadkam... .mmdmkadkammd. hmmmdmdmdmmdm. hmmmdaaaaamdmh mmmmdwkkkwdddm dmmmdhaahhdmmm .ddmdddddmddd.
""")
for kind, palette in [("fire", EMBER), ("shock", "9b5a44 e9ad3d fff699 89fbff"),
                      ("frost", "315a99 488dda 94fafa ffffff"), ("chaos", VIOLET)]:
    draw(kind + "-elemental", palette, """
        .....h.... ...h.m..h. .m.hhm..m. .mmhahhm.. ..hmahmh.m .hmhahmmhm .mmdmdddm.
        hmdkwkkwk. h.mdhaahd.h m.hmmaamm.m ..dmhahmd. ...mmhmd.. ...h..m...
    """)


def animation(fps, frames, loop=False):
    return dict(fps=fps, frames=frames, loop=loop)


def film(name):
    moves = dict(idle=animation(4, [0, 0, 1, 1, 0, 2], True),
                 run=animation(13, [3, 4, 5, 6], True),
                 attack=animation(18, [7, 8, 9, 10, 0]),
                 die=animation(12, [11, 12, 13, 14, 15]))
    if name == "goo":
        moves["pump"] = animation(8, [0, 1, 7, 1], True)
    if name in ("shaman", "hero"):
        moves["zap"] = animation(14, [7, 9, 9, 10, 0])
    if name == "hero":
        moves.update(operate=animation(10, [16, 17, 16, 17, 0]),
                     fly=animation(6, [18, 4, 18, 6], True),
                     read=animation(9, [19, 20, 20, 20, 19, 0]))
    return dict(cell=CELLS.get(name, (16, 16)), anims=moves)


CLOAKS = [TEAL, EMBER, STEEL, VIOLET, MOSS, HIDE, BONE, "76427b cb579c ffafbc ffd063"]


def pose(name, i, variant=0):
    palette, rows = ART[name]
    if name == "hero":
        palette = CLOAKS[variant]
    colors = dict(zip("dmha", palette.split()), k="171324", w="fff9d7")
    width, height = CELLS.get(name, (16, 16))
    span = max(map(len, rows))
    pixels = {}
    for j, row in enumerate(rows):
        above = len(rows) - j - 1
        for column, ink in enumerate(row):
            if ink == ".":
                continue
            x = (width - span)//2 + (span - len(row))//2 + column
            y = height - 2 - above
            if i in (1, 7, 11, 16, 17) and above >= 2:
                y += 1
            if i == 2 and ink == "w":
                ink = "k"
            if i in (3, 5) and above < 2:
                step = (1 if x < width//2 else -1) * (1 if i == 3 else -1)
                x += step
                y -= int(step < 0)
            if i in (4, 6, 18):
                y -= 1
            if i == 7:
                x -= int(above > 3)
            if i in (8, 9, 10):
                x += int(above > 1)
                y -= int(i == 8)
                if i == 9 and ink == "h":
                    ink = "w"
            if i in (12, 13, 14, 15):
                y = height - 2 - int(above * (15-i)/5)
                if i >= 14 and (column + j) % 3 == 0:
                    continue
                if i == 15:
                    if column % 2:
                        continue
                    ink = "d"
            pixels[x, y] = colors[ink]
    for (x, y) in list(pixels):
        for point in ((x-1,y), (x+1,y), (x,y-1), (x,y+1)):
            pixels.setdefault(point, colors["k"])
    tile = Canvas(width, height)
    for (x, y), color in pixels.items():
        tile.dot(x, y, color)
    if i in (8, 9):
        tile.line(width-4, 3 if i == 8 else height-4, width-1, height//2, colors["w"])
    elif i in (16, 17):
        tile.rect(8, 9+i%2, 3, 2, colors["a"])
    elif i in (19, 20):
        tile.rect(5, 7, 7, 5, colors["k"])
        tile.rect(6, 8, 5, 3, colors["w"])
        tile.line(8, 8, 8+i%2, 10, colors["a"])
    return tile


def stamp(sheet, tile, left, top, scale=1):
    for y in range(tile.h):
        for x in range(tile.w):
            pos = (y*tile.w+x)*4
            color = tile.data[pos:pos+4]
            if color[3]:
                sheet.rect(left+x*scale, top+y*scale, scale, scale, tuple(color))


def generate():
    avatars = Canvas(256, 32)
    for name in ART:
        hero = name == "hero"
        table = film(name)
        w, h = table["cell"]
        sheet = Canvas(256, 128) if hero else Canvas(16*w, h)
        for variant in range(len(CLOAKS) if hero else 1):
            for i in range(21 if hero else 16):
                frame = pose(name, i, variant)
                stamp(sheet, frame, i*w, variant*h)
                if hero and i == 0:
                    stamp(avatars, frame, variant*32+4, 1, 2)
        stem = name if name in CELLS else "foe-" + name
        sheet.save(ROOT / (("rogue" if hero else stem) + ".png"))
        (ROOT / (stem + ".json")).write_text(json.dumps(table, indent=2) + chr(10))
    avatars.save(ROOT / "avatars.png")


if __name__ == "__main__":
    generate()
