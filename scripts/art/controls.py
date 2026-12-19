"""Original pixel controls. Run from the repository root with Python 3."""
from pathlib import Path

from pixel import Canvas

ROOT = Path("public/assets/interfaces")
DERIVED = ROOT / "derived"
INK = "#12121a"
PALETTE = {
    "#": INK, "W": "#fff9df", "a": "#bdc8bb", "S": "#48505a", "s": "#708398",
    "Y": "#ffe07a", "G": "#e6a342", "y": "#ffbf4d", "o": "#844528",
    "R": "#ff8058", "r": "#ba4439", "T": "#6af6d2", "t": "#328886",
    "L": "#dbf980", "l": "#88cb59", "g": "#46984b",
}

# Atlas frames used by GameIcon, in web/render/art.js order.
GLYPHS = {
    # enter
    (0, 0, 16, 16): (
        "..........#####.",
        ".........#WWWa#.",
        "........#WWWas#.",
        ".......#WWWas#..",
        "......#WWWas#...",
        "..##.#WWWas#....",
        "..#Y#WWWas#.....",
        "..#YGWWas#......",
        "...#YGss#.......",
        "...#rYG#........",
        "..#or#YG#.......",
        ".#or#.#GG#......",
        "#GG#...##.......",
        "#YG#............",
        ".##.............",
    ),
    # gold
    (17, 0, 17, 16): (
        "...#######.......",
        "..#WYYYYYY#......",
        ".#WYYYYYYYG#.....",
        ".#GGGGGGGGG#.....",
        ".#oGooGooGo#.....",
        "..#YYYYYY#####...",
        ".#GGGGGGoYYYYYo..",
        ".#oGooGoYWYYYyGo.",
        "..#YYYoYWYYGyGGo.",
        ".#GGGGoYYYGoGyGGo",
        ".#oGoooYYGoGoGGGo",
        "..#YYYoYYyGoGyGGo",
        ".#GGGGoGYYyGyGGoo",
        ".#oGooooGGGGGGo#.",
        "..######oooooo#..",
    ),
    # journal
    (136, 0, 17, 15): (
        "...############..",
        "..#WYYYYYYYYYYG#.",
        ".#WoRRRRrrrrrrG#.",
        ".#YoRrrrYYrrroG#.",
        ".#YoRrrYWWYrroG#.",
        ".#YoRrrrYYrrroG#.",
        ".#YoRrrrrrrrroG#.",
        ".#YoRrrrrrrrroG#.",
        ".#YoRYYYGGGGGoG#.",
        ".#GoooooooooooG#.",
        ".#o#############.",
        ".#WYYYYrrYYYYYG#.",
        ".#YYYYYrrGGGGGo#.",
        "..#####rR######..",
        ".......r.........",
    ),
    # prefs
    (102, 0, 14, 14): (
        ".....####.....",
        "..##.#WW#.##..",
        ".#WW#aWWa#Wa#.",
        ".#aWWWWWWWaa#.",
        "..#aWaSSaWa#..",
        "##aWa####aaa##",
        "#WWWS#YY#SaaS#",
        "#aWaS#GG#SaaS#",
        "##aaa####aaS##",
        "..#aaaSSaaS#..",
        ".#WaSaaaaSSS#.",
        ".#aS#SaaS#SS#.",
        "..##.#SS#.##..",
        ".....####.....",
    ),
    # exit
    (0, 16, 15, 11): (
        ".#######..##...",
        ".#YYYYY#..#Y#..",
        ".#GG####..#YY#.",
        ".#GG#.#####YYY#",
        ".#GG#.#WWYYYYYG",
        ".#GG#.#YYYYYYYG",
        ".#GG#.#####YYG#",
        ".#GG#.....#YG#.",
        ".#GG####..#G#..",
        ".#GGGGG#..##...",
        ".#######.......",
    ),
    # stats
    (128, 16, 16, 13): (
        "............###.",
        "...........#WTt#",
        "...........#TTt#",
        ".......###.#TTt#",
        "......#WYY##TTt#",
        "......#YYG##TTt#",
        "..###.#YYG##TTt#",
        ".#WRR##YYG##TTt#",
        ".#RRr##YYG##TTt#",
        ".#RRr##YYG##TTt#",
        ".#rrr##GGG##ttt#",
        "################",
        "#aaaaaaaaaaaaaa#",
    ),
    # seed
    (176, 16, 15, 10): (
        ".........#####.",
        "........#LLLl#.",
        ".####..#LLll#..",
        ".#LLL#.#llg#...",
        "..#lllgLg##....",
        "...###gl#......",
        "....#YGGG#.....",
        "...#WYGGGo#....",
        "...#YGGGoo#....",
        "....######.....",
    ),
    # shuffle
    (240, 32, 15, 12): (
        "...........#...",
        "...........#Y#.",
        "####....###YYY#",
        "#WWY#..#WYYYYYG",
        "###WY##WY##YYG#",
        "...#WYWY#..#G#.",
        "...#YWY#...#G#.",
        "###YW##Y###YYG#",
        "#YYW#..#YYYYYYG",
        "####....###YYY#",
        "...........#Y#.",
        "...........#...",
    ),
    # chevron
    (240, 16, 13, 10): (
        "...###.......",
        "...#WY#......",
        "....#WY#.....",
        ".....#WY#....",
        "......#WY#...",
        "......#YG#...",
        ".....#YG#....",
        "....#YG#.....",
        "...#YG#......",
        "...###.......",
    ),
    # target
    (0, 32, 16, 16): (
        ".......##.......",
        ".....##YY##.....",
        "...#RR#YY#RR#...",
        "..#RRr#GG#rRR#..",
        "..#Rr.####.rR#..",
        ".#Rr........rR#.",
        ".#R#..####..#R##",
        "#YYG#.#WW#.#GYY#",
        "#YYG#.#YY#.#GYY#",
        "##R#..####..#R#.",
        ".#Rr........rR#.",
        "..#Rr.####.rR#..",
        "..#RRr#GG#rRR#..",
        "...#RR#YY#RR#...",
        ".....##YY##.....",
        ".......##.......",
    ),
    # info
    (16, 32, 14, 14): (
        "....######....",
        "..##WTTTTT##..",
        ".#WTTTTTTTtt#.",
        ".#TTTT##TTtt#.",
        "#WTTTT##TTTtt#",
        "#TTTTTTTTTTtt#",
        "#TTTT###TTTtt#",
        "#TTTTT##TTTtt#",
        "#TTTTT##TTTtt#",
        "#TTTTT##TTttt#",
        ".#TTT####ttt#.",
        ".#tTTTTTtttt#.",
        "..##tttttt##..",
        "....######....",
    ),
    # warning
    (32, 32, 14, 14): (
        "......##......",
        ".....#WY#.....",
        ".....#WY#.....",
        "....#WYYY#....",
        "....#Y##Y#....",
        "...#WY##YY#...",
        "...#YY##YY#...",
        "..#WYY##YYY#..",
        "..#YYY##YYY#..",
        ".#WYYYYYYYYY#.",
        ".#YYYY##YYYY#.",
        "#WYYYY##YYYYG#",
        "#GGGGGGGGGGGG#",
        "##############",
    ),
    # unchecked
    (48, 32, 12, 12): (
        ".##########.",
        "#aaaaaaaaaa#",
        "#aSSSSSSSSS#",
        "#aSSSSSSSSS#",
        "#aSSSSSSSSS#",
        "#aSSSSSSSSS#",
        "#aSSSSSSSSS#",
        "#aSSSSSSSSS#",
        "#aSSSSSSSSS#",
        "#aSSSSSSSSS#",
        "#aaaaaaaaaa#",
        ".##########.",
    ),
    # checked
    (64, 32, 12, 12): (
        ".##########.",
        "#aaaaaaaaaa#",
        "#aSSSSSSSWS#",
        "#aSSSSSSWTt#",
        "#aSSSSSWTtS#",
        "#aSWSSWTtSS#",
        "#aSWTWTtSSS#",
        "#aSSTTtSSSS#",
        "#aSSStSSSSS#",
        "#aSSSSSSSSS#",
        "#aaaaaaaaaa#",
        ".##########.",
    ),
    # close
    (80, 32, 11, 11): (
        ".##.....##.",
        "#WW#...#WW#",
        "#WWW#.#WWa#",
        ".#WWW#WWa#.",
        "..#WWWWa#..",
        "...#WWa#...",
        "..#WWWWa#..",
        ".#WWa#WWa#.",
        "#WWa#.#WWa#",
        "#aa#...#aa#",
        ".##.....##.",
    ),
    # backpack
    (0, 48, 16, 16): (
        ".....######.....",
        "....#YGGGGo#....",
        "...##o####o##...",
        "..#YRRRRRRRro#..",
        "..#GRrrrrrrro#..",
        "..#Grrrrrrrro#..",
        ".##oooooooooo##.",
        "#GoGGG#YY#GGGor#",
        "#Roorr#YG#rroor#",
        "#Rorrr####rrror#",
        "#ro##########oo#",
        "#ro#YGGGGGGG#oo#",
        "#ro#Grrrrrro#oo#",
        "#oo#orrrrrro#oo#",
        ".##oooooooooo##.",
        "...##########...",
    ),
    # wait: brass hourglass with a falling grain
    (16, 48, 16, 16): (
        "..############..",
        ".#WYYYYyyyyyGG#.",
        ".#Gooooooooooo#.",
        "..#WaaaaaaaaS#..",
        "..#aTSSSSSStS#..",
        "...#aYyyyyGS#...",
        "....#aYyGGS#....",
        ".....#aYGS#.....",
        "......#yS#......",
        ".....#aSyS#.....",
        "....#aSSSSt#....",
        "...#aTSSySSt#...",
        "..#aSSYyyyGGS#..",
        "..#WYYYYyyGGS#..",
        ".#YyyyyyyyyyGG#.",
        "..############..",
    ),
    # magnify
    (32, 48, 14, 14): (
        "...#####......",
        "..#WYYYY#.....",
        ".#WYttttG#....",
        "#WYtWTtttG#...",
        "#YYtTttStG#...",
        "#YGtttSStG#...",
        "#YGttSSStG#...",
        "#YGttttttG#...",
        ".#GGGGGGGo#...",
        "..#ooooooYG#..",
        "...######GYG#.",
        ".........#GrR#",
        "..........#Rro",
        "...........#oo",
    ),
    # buffs
    (64, 48, 16, 15): (
        "......####......",
        "......#WT#......",
        ".....#WTTt#.....",
        "....#WTTTtt#....",
        "...#WWTTTttt#...",
        "..#WWTTTTtttt#..",
        ".#####TTTt#####.",
        ".....#TTTt#.....",
        "..##.#TTTt#.##..",
        ".#YY##TTTt##YY#.",
        "..##.#TTTt#.##..",
        ".....#TTTt#.....",
        ".....#tttt#.....",
        "......####......",
    ),
    # stairs
    (0, 64, 15, 16): (
        ".##............",
        ".#Y#...........",
        ".#YY#..........",
        ".#YYY#.........",
        ".#YYYY#...####.",
        ".#YYY#...#WaaS#",
        ".#YY#....#aSSS#",
        ".#Y#..####SSSS#",
        ".##..#WaaaSSSS#",
        ".....#aSSSSSSS#",
        "..####SSSSSSSS#",
        ".#WaaaSSSSSSSS#",
        ".#aSSSSSSSSSSS#",
        ".#SSSSSSSSSSSS#",
        ".##############",
    ),
    # skull
    (0, 80, 8, 8): (
        "..####..",
        ".#WWWW#.",
        "#WWWWWW#",
        "#W##W###",
        "#a##a##a",
        ".#aa#aa#",
        "..#aaa#.",
        "..#S#S#.",
    ),
    # alert
    (16, 80, 8, 8): (
        "...##...",
        "..#YY#..",
        "..#YY#..",
        ".#Y##Y#.",
        ".#Y##Y#.",
        "#YYGGYY#",
        "#GG##GG#",
        "########",
    ),
    # depth
    (32, 80, 6, 7): (
        "YYYYYY",
        "GYYYYG",
        "..YY..",
        "YYYYYY",
        ".GYYG.",
        "..GG..",
        "..oo..",
    ),
    # coin
    (168, 80, 7, 7): (
        "..ooo..",
        ".oYYYo.",
        "oYWYyGo",
        "oYYGyGo",
        "oYyGyGo",
        ".oGGGo.",
        "..ooo..",
    ),
    # energy
    (168, 88, 8, 7): (
        "...YYYY#",
        "..#WYG#.",
        ".#WYGGG#",
        "#YYYYYG#",
        "###GYG#.",
        "..#GG#..",
        "..#G#...",
    ),
}


def atlas():
    c = Canvas(256, 128)
    for (x, y, w, h), rows in GLYPHS.items():
        assert len(rows) <= h and all(len(row) == w for row in rows)
        for dy, row in enumerate(rows, (h - len(rows)) // 2):
            for dx, mark in enumerate(row):
                if mark != ".":
                    c.dot(x + dx, y + dy, PALETTE[mark])
    c.save(ROOT / "icons.png")


def bevel(c, inset, light, shadow, fill):
    w, h = c.w - 2 * inset, c.h - 2 * inset
    c.rect(inset, inset, w, h, shadow)
    c.rect(inset, inset, w - 1, h - 1, light)
    c.rect(inset + 1, inset + 1, w - 2, h - 2, fill)


def rivets(c, inset):
    for x in (inset, c.w - 2 - inset):
        for y in (inset, c.h - 2 - inset):
            c.rect(x, y, 2, 2, "#b88146")
            c.dot(x, y, "#ffeb9f")
            c.dot(x + 1, y + 1, "#634235")


def panel(name, size):
    c = Canvas(size, size)
    bevel(c, 0, INK, INK, INK)
    bevel(c, 1, "#ac9c78", "#635947", "#655e50")
    bevel(c, 2, "#645c50", "#413933", "#292c29")
    bevel(c, 3, "#181a1a", "#77715a", "#292c29")
    if size == 20:
        bevel(c, 4, "#212220", "#383a32", "#292c29")
        for x in (1, size - 5):
            for y in (1, size - 5):
                bevel_corner(c, x, y)
        rivets(c, 2)
    c.save(DERIVED / (name + ".png"))


def bevel_corner(c, x, y):
    c.rect(x, y, 4, 4, "#43352b")
    c.rect(x, y, 3, 3, "#8f7453")


def button(name, light, shadow, face):
    c = Canvas(6, 6)
    bevel(c, 0, INK, INK, INK)
    bevel(c, 1, light, shadow, face)
    c.dot(1, 1, "#d9c39d")
    c.save(DERIVED / ("button-" + name + ".png"))


def toolbar():
    for name, width in (("first", 20), ("mid", 18), ("last", 19)):
        c = Canvas(width, 24)
        bevel(c, 0, INK, INK, INK)
        bevel(c, 1, "#7b7664", "#514e45", "#242529")
        bevel(c, 2, "#191a1e", "#383936", "#242529")
        c.rect(1, 2, width - 2, 1, "#4d4f47")
        c.rect(1, 21, width - 2, 1, "#8d836c")
        if name != "mid":
            x = 1 if name == "first" else width - 3
            for y in (1, 20):
                c.rect(x, y, 2, 3, "#996a3f")
                c.rect(x, y, 2, 1, "#ecbb73")
        c.save(DERIVED / ("toolbar-slot-" + name + ".png"))
    c = Canvas(24, 26)
    bevel(c, 0, INK, INK, INK)
    bevel(c, 1, "#b7af93", "#464039", "#6c685a")
    bevel(c, 3, "#282725", "#96917a", "#41443d")
    rivets(c, 2)
    c.save(DERIVED / "toolbar-tool.png")


if __name__ == "__main__":
    atlas()
    button("grey", "#999881", "#33342e", "#515449")
    button("red", "#ea8460", "#592122", "#9a392f")
    panel("toast", 9)
    panel("window", 20)
    toolbar()
