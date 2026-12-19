"""Draw the original 16px inventory icons. Run python3 scripts/art/items.py."""
from pixel import Canvas

sheet = Canvas(256, 512)
ramps = {
    name: ["#" + c for c in colors.split()]
    for name, colors in {
        "gold": "8b402e d97c2c ffc549 fff59a",
        "silver": "414264 687e9c b3cfda f4ffff",
        "copper": "552737 995037 d58a50 ffd487",
        "rose": "6f1847 c52d62 ff6793 ffbccc",
        "red": "751837 be2435 ff4342 ffad76",
        "fire": "972b2d e44a1c ff9226 ffeb79",
        "green": "1a463e 308456 76cd58 dbff94",
        "mint": "135059 1b9b88 5af2ad ccffd6",
        "ice": "294676 3487c5 66deff cbffff",
        "blue": "2b2174 4451c0 689cff b5ebff",
        "violet": "432562 803bb1 c47aff f6ceff",
        "orchid": "682061 ad38a3 ff78e8 ffd3f2",
        "cream": "87423b bd7150 ecb478 fff0bc",
        "steel": "292139 414166 697997 b8bddd",
    }.items()
}


def icon(frame, art, primary="silver", secondary="gold", trim="copper"):
    # Main, secondary, and leather/detail ramps, darkest to lightest.
    palette = dict(zip("1234abcdABCD", ramps[primary] + ramps[secondary] + ramps[trim]))
    palette.update({"*": "#ffffff", "-": "#20172f", "~": "#7897b87e"})
    rows = art.split("/")
    w, h = max(map(len, rows)), len(rows)
    assert w <= 14 and h <= 14, (frame, w, h)
    left = frame % 16 * 16 + (16 - w) // 2
    top = frame // 16 * 16 + (16 - h) // 2
    pixels = {(left+x, top+y): palette[k] for y, row in enumerate(rows)
              for x, k in enumerate(row) if k != "."}
    for x, y in pixels:
        for dx, dy in [(0, 1), (0, -1), (1, 0), (-1, 0)]:
            sheet.dot(x+dx, y+dy, "#171326")
    for (x, y), ink in pixels.items():
        sheet.dot(x, y, ink)


# Bottles: three glass silhouettes with separate liquid and reflected light.
neck = "....DCCB/...3444332/....4~~2/....3~~2/"
flasks = [
    "...4~~~~2/..4~~~~~~2/.4~ddddccb2/.4*cccbbbb2/.44cccbbba2/.3cccbbbaa2/..3bbbbab2/...233332",
    "...4~~~~2/..4~~~~~~2/..4*dddcb2/..44cccbb2/.4dccbbbaa2/3dcccbbbbaa2/3ccbbbbbaab2/.3333333332",
    "..344~~~32/.4~~~~~~~~2/.4*dddcccb2/.44ccbbbba2/.4dcccbbba2/.3ccbbbbaa2/.2cbbbbbab2/..33333332",
]
icon(10, neck + flasks[0].translate(str.maketrans("abcd", "~~~~")))
for i, color in enumerate("rose fire red green ice blue violet gold mint cream".split()):
    icon([352, 353, 354, 355, 356, 357, 358, 359, 362, 363][i], neck + flasks[i % 3], "silver", color)

# Coins, chest, a live fuse, and a carved runestone.
icon(18, "....4443/...433332/..43*22331/..43233231/..43233231/.444332231/433332211.443/3223311.433332/122211.3222231/.44433.122211/43333321.11/32222331/.122211", "gold")
icon(36, "..bccccccccb/.cd43343332bc/bc3433433322cb/bc2322322221cb/ba1111abb111ab/dccccbdccacccc/aabbbadbcabbaa/cb222adacab2cb/cb332abbaa22cb/cb2333113222cb/bb1111111111bb/acccccccccccba", "copper")
icon(80, "...........c/.........c.d.c/..........d*dc/.......CB..d/......CA.Bc.c/....4332/...32221/..4433221/.4*3222211/.442221111/.32221111a/.2211111aa/..211111a/...12221", "steel", "fire")
icon(342, "....4443/...433332/..43ddd322/.43dcccb321/43db33dc3211/43cb3dc33221/33bcbbc32211/233333322211/.2222222111/..1111111", "steel", "violet")

# Weapons.
icon(100, ".........4/.......443/......4332/..c..4332/..bc4332/...bc32/..CBbc/.CB..bc/bB....c/dc")
icon(104, "..........44/........4433/.......44332/......44332/..d..44332/...c44332/...bc332/....bc2/...CBbc/..CB..bc/.CB....c/dc/b")
icon(120, "............4/..........443/.........4432/........4432/.......44b2/......44b2/.d...44b2/.cc.44b2/..cc332/...cdcb/..CB.cc/.CB...cc/dB.....c/b", "silver", "ice")
icon(128, "..........3444/.........34443/........344332/.......3443321/......3443321/..d..344b321/..cc344b321/..bc44b321/..ccdc321/....bcccb/..CB..cccd/.CB...b/dB/b", "silver", "gold", "red")
icon(106, "..........4444/.........43343/........233432/........23432/........2432/.......dc22/......CB.a/.....CB/....CB/...CB/..CB/.CB/DB/b")
icon(105, ".....44/....4332/....43321/.....3bc4/......bc4333/.....CB.33224/....CB..32234/...CB...31234/..CB....2234/.CB.....234/DB......34/b")
icon(121, "...444433/...43332....d/..43332....cb/.4333321..cb/44333221.dc/4332211.dc/3222..bcc311/22...CB.123332/....CB..123334/...CB...223344/..CB....23344/.CB.....3344/dB......344/b.......44", "silver", "fire")
icon(113, ".........4/......3.43.4/......343343/....433433332/.....23332211/.....43322113/......22111/.....dc.21/....CB/...CB/..CB/.CB/dB/b")
icon(129, ".....43/....4332/...433234/..43323432/...32343221/....24322134/.....32213432/.....dc134332/....CB.34332/...CB...332/..CB.....2/.CB/dB/b")


# Torso equipment.
icon(176, "..44....34/.4333aa3322/43333cc33222/4333bccb3322/33233ab33221/12.333333.21/...323232/...323232/...CBBBBB/..33232322/..33232321/..23222221", "cream", "green")
icon(177, "..43.....43/.4331...1322/4433341433322/3323334333221/21.2333c321.1/...433c322/...33c3322/...3c33222/...c332221/..AAAdcbAAA/..32Adaa221/..321..1211", "copper")
icon(178, "..43......32/.4323....232/4432331132322/32323233232321/23232322323212/32132323232.21/21.23232321/...32323232/...23232321/...CBdccBBA/...23ba2321/..3232323211/..2323232121")
icon(179, "..cc......cc/.cdc3....3cbc/dccccb33bccccb/abbb3bccb3bbba/12.443bb344.21/...22344322/...34222342/...22344222/...34222342/...AAdccBAA/..332baa2332/..2234432221/...11222111", "mint")
icon(180, "..444.....433/.43332...43222/4433321.432221/dcccbb3bbcccba/332443c4333221/21.443c4332.11/...333b3322/...122b2211/...332c3221/...223c2211/..dccd4dcccb/..33abdb1221/.3321...12221")

# Wand heads: assemble a distinct shape, gem, and handle for each school.
heads = [
    "...44/..4*33/.43332/..3321/.bc21/cb.c",
    "....3/..3.32/.232332/.334331/.34332/.c441/cb",
    "...4/.3.3.4/..434/.334333/..434/.c.3.3/cb.4",
    "...4444/..4333/.4332/.333332/...332/..32/.32",
    "....33/..3.4/.3.34/.4433/..33.3/.bc..3/cb",
    "..4333/.4*332/..321/...2.3/..32/.c..2/cb",
    ".444444/..3222/...32/...23/..2332/.c44444/cb",
    "...4/..4d3/.4dcb3/4dcba32/.cba32/.bc32/cb.2",
    "..3.4/3.34..3/.34443/..4*43/.34443/.c34.3/cb",
    ".44...3/.433333/.43332/.43332/..332/.c32/cb",
    "....444/..34333/3.34332/33.332/32.3/.c3/cb",
    "...44/..4333/.43..32/.3.4.32/.33.32/.c332/cb",
    "...4/..333/.43332/43-*-32/.33-32/..332/...2",
]
for n, color in enumerate("violet fire ice gold red green blue orchid rose cream mint silver violet".split()):
    head = ["......." + r for r in heads[n].split("/")]
    handle = ["......dc", ".....CB", "....CB", "...cb", "..CB", ".CB", "dB", "b"]
    if len(head) == 7:
        handle[0] = "......dc" + head.pop()[8:]
    icon(208 + n, "/".join(head + handle), color, "gold", ["copper", "steel", "silver"][n % 3])
icon(65, "..........11/.........121/........121/.......11/......21/.....11/....21/...21/..21/.21/11", "steel")

# Rings with faceted stones in three settings.
for n, (frame, color) in enumerate(zip([225, 226, 227, 229, 230, 231, 232, 234, 235],
                                       "red gold mint fire orchid ice violet gold silver".split())):
    jewel = [".....44/....4*33/...433332/..dc3332cb",
             "....4433/...4*3332/...433322/..dc3221cb",
             "..4..4..4/..434*343/...43332/..dc3322cb"][2 if frame == 234 else n % 3]
    icon(frame, jewel + "/.dcba21abcB/dcB......bcB/dc........bB/cc........bB/cb........bc/bcB......bcB/.bcb....bcb/..bcdccccc/...abbbba", color,
         ["gold", "silver", "gold"][2 if frame == 234 else n % 3], "copper")

icon(249, "....dc4443cb/...d4343433cb/..d434234332cb/..dc4323232cb/..3cdcccbbb/.4332baa.....4/.43322......43/.44332.....43/.433321...433/.33333222332/..233333332/...1222221", "cream")
icon(253, "dccccccccccb/dc33333333cb/dc32243222cb/.c32233221b/.cc322221bb/..cc1111bb/...bdcccb/.....dc/....d33c/.....bc/....dccb/..dccccccb/.cbbbbbbbba", "red")

# Ink runes on curled parchment.
for n, rune in enumerate(["..b../.bbb./bbbbb/..b../..b..", "b...b/.b.b./..b../.b.b./b...b",
                          "bbb.b/b.b.b/b.bbb/b...b/b.bbb", "..b../.b.b./b...b/.b.b./..b..",
                          "..bbb/.bb../bbbbb/...b./..b.."]):
    text = ["..34" + r.replace(".", "4") + "32" for r in rune.split("/")]
    icon(304 + n, "/".join([".44444444443", "4433333334332", "2322222223221", "..344444432"] + text +
                           ["..344444432", ".4444444442", "43233333332", "2332222221"]),
         "cream", ["red", "blue", "copper", "violet", "green"][n])


# Sprouting seeds, food and storage.
sprouts = [
    ".......dd/......dcb/.dcc.cc/.bcccbb/...bb",
    ".....d/....dc...d/....cb.dcb/....cbccb/.....bb",
    "..dd..dd/..dcccdb/...bccc/...ccbb/.....b",
]
for n, color in enumerate("rose fire mint gold ice violet green orchid copper mint blue silver".split()):
    seed = ["...44332/..4*33332/.44333222/.33322221/.3222211/..1111",
            "....43/...4332/..4*3322/.44333221/.33332221/..322221/...1111",
            "....4432/...433322/..4433221/..33221.43/.3211..4322/.......221"][n // 3 % 3]
    icon(384 + n, sprouts[n % 3] + "/" + seed, color, ["green", "mint", "gold", "green"][n // 3])

icon(435, "....43333/..44323232/.4332323322/43323233221/43333233221/3333332221/23222211/.1111", "cream")
icon(437, ".......44433/.....44324332/...4433243332/..43324333322/.43324333222/43324333221/4333332221/333332211/3222211/.111", "cream")
icon(439, ".....4443/...4432343/..443232343/.44323232343/4433333333343/4333333333332/3444444444432/.32222222222/..111111111", "cream")
icon(442, ".....c...ddb/..dccbc.dcb/...bcccbcb/.....bb/.433.433.43/4*3324332432/332213321221/.221.221.21/...433.433/..4*3324332/..332213221/...221.221/.....433/.....321", "violet", "green")
icon(482, "..43.4.33/.433333332/..3323232/...dcccbcb/..b3333.cb/.4332332.b/4333232321/44332323221/43333332221/33333322221/2333322221/.22222111/..11111", "orchid")
icon(483, "........dd/.......dc3c/......dc33bc/.....dc33bccb/....dc33bccb/....b33bccb/...433bccb/..433bccb/.dc3bccb/dcbc.bb/bcccb/.bcb/..b", "copper")
icon(484, "..........433/...4....44332/..43...43322/..*d..43322/..3dc43322/..43dc3322/.4334222bd/4333222dbc/3322..2cb/222.CD.2/22..DCC/.....CB", "copper", "ice", "rose")
icon(485, "....4.....dd/...4*3...dcc/...332..dcbb/...ca..dc/.d.b..dc/d*c..dc.4/.c33dc.43/.b43cc332/..4322dc/.432332/.43cd22/.33ba2/.3221/.21", "violet", "gold")

sheet.save("public/assets/sprites/items.png")
