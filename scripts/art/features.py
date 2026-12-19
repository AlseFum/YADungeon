"""Draw original 16px sprites from scratch. Run from the repository root."""
from pixel import Canvas


def stamp(sheet, frame, colors, artwork, bottom=13):
    # Center each sketch; a continuous ink edge keeps thin shapes clear over stone.
    rows = artwork.split("/")
    x0 = (16 - max(map(len, rows))) // 2
    y0 = bottom + 1 - len(rows)
    pixels = {(x0 + x, y0 + y): colors[key]
              for y, row in enumerate(rows)
              for x, key in enumerate(row) if key != "."}
    ox, oy = (frame % 16) * 16, (frame // 16) * 16
    for x, y in pixels:
        assert 1 <= x <= 14 and 1 <= y <= 14, frame
        for dx, dy in [(1, 0), (-1, 0), (0, 1), (0, -1)]:
            sheet.dot(ox + x + dx, oy + y + dy, "#151425")
    for (x, y), color in pixels.items():
        sheet.dot(ox + x, oy + y, color)


def tones(hexes):
    return dict(zip("smbh", ["#" + c for c in hexes.split()], strict=True))


def terrain():
    sheet = Canvas(256, 256)
    # Hinged pressure plates with luminous enamel signs.
    steel = tones("242234 494358 807784 d7b982")
    plate = ("..bbbbbbbbbb/.bmssssssssmb/bhsssssssssshb/bssssssssssssm/"
             "mssssssssssssm/mssssssssssssm/mssssssssssssm/mssssssssssssm/"
             "mhsssssssssshm/.bmmmmmmmmmmb/..mssmbbmssm")
    def trap(frame, colors, sign):
        stamp(sheet, frame, steel, plate)
        stamp(sheet, frame, tones(colors), sign, 11)

    # Bell, embers, discharge, sludge, phase gate, cold wind, mud jaws
    trap(0, "87453a d68334 fbbf51 fff3b1",
         "....h/...bbb/..bhhbm/.bhbbmm/.bbbbmm/.bbbmmsm/hbbbbbbbm/...bm")
    trap(1, "8c2f3b d54431 ff782d ffdf64",
         ".....b/..m.b/...b..m.b/.mbhbm.bm/bhbbbhbbm/mbmhbmmms/.smmsms")
    trap(2, "ae5c2a f29c39 ffdf50 fffff2",
         "...bhhb/..bhhb/.bhhb/hhhhhbbb/...bhbb/..bhb/..hb/.b")
    trap(3, "345347 5b893d accb59 f0fe8b",
         "...b....h/..bhb/...m..bb/.....bhbm/.bbbmbbmm/hbhbbbbmbm/.mmsmmmsm")
    trap(4, "463173 9157db c494ff fff1fe",
         "..bbhhh/.hb...bb/hb..bb.mb/h..bhb..b/b..m..bm/bm..bbm/.mb....mb/..mbbbb")
    trap(6, "265282 448bcd 89e5ff f4ffff",
         ".....hh/....b..h/..hhbbhb/......m/hhhhhbbbbb/.......bm/..bbhbbb/.....m")
    trap(7, "75433d ac6543 eca953 f9e6a8",
         "h.......h/bb.h.h.bb/.bhb.bhb/.mbb.bbm/..mm.mm/b..m.m..b/mbbbbbbbm/.smmmsms")

    # Venom bladder, gas cloud, flame, frost, venom dart, spikes, arrow
    trap(35, "38542b 74a73d b9ed49 f4ffd6",
         "...bh/..hbbm/.hhbbbm/bhbbbmbm/bbbmmmbm/mbbmmms/.mmsms/...b")
    trap(39, "276357 2d9c64 85ee74 e2ffaa",
         "....hhb/..bbhbbm/.hbbmbmbb/hbbmmbbhbm/bmmmsmmbbm/.msmm.mmm/...b...m/..m..h")
    trap(49, "a8243c e73728 ff8a2c ffff88",
         "....b/....bb../..m.bbm/.mbmbhbm.m/.bbbhhbmbm/mbbhhhbbbm/mbhhbhhbm/.mbhbmbm/..mmsms")
    trap(54, "4149a1 617ce2 95ceff ffffff",
         ".b..h..b/..h.b.h/b..hbh..b/.bbhhhbb/..bhhhb/.h..b..h/b...h...b/....b")
    trap(83, "355062 459358 a1d940 fcffc2",
         ".....bhhb/......hhb/.....h.hb/....h...b/b..h/bbh/bhb/h.bbb")
    trap(85, "613148 b54250 f18972 fff0c1",
         "....h/....h/.h.hhb.h/.h.hhb.h/hhbhhbhhb/hbmbbmhbm/bmmbmmbmm/m..m..m")
    trap(87, "754250 b87048 efad6f fff8cb",
         "....hhhhh/.....bhhh/.....h.bh/....h..bh/b..h....h/bbh/bhb/h.bbb")

    def herb(frame, colors, sketch, leaves="1a483b 358456 77bf59 c4f87b"):
        foliage = dict(zip("rvly", tones(leaves).values()))
        stamp(sheet, frame, tones(colors) | foliage, sketch, 14)

    # Emberbud: upright split pod with bright coals
    herb(113, "862535 c53c35 ff742d ffe065",
         ".....b/...m.b..m/...mbhb.m/..mbhhbbm/..mbhbbmm/..sbbmms/...smmms/"
         "l...vrv....y/llv..v...yll/.vlvrv..llv/.rvllvrlvv/..rrvvlvr/...rrrrr")
    # Swiftthistle: windswept quills
    herb(114, "296669 4ebe9f 95f7bf f4ffee",
         ".........h..h/......b.hh.b/.....bhbhbbh/....bhbhbbb/....bbbbmm..b/"
         "...mbmmmbbb/...vmmmms/...rv...ylll/y..lv..llv/.lvrv.lv..yy/"
         "..vlvvvlll/..rvvlvvr/...rrrr")
    # Sungrass: a bright disc on a crooked stalk
    herb(115, "a74c24 de8522 ffd93c fffdb4",
         "......b/...h.bhb.h/...bhbbbbb/..bhbmsmbhb/.hhbmsmsmbbb/..bbbmssbbb/"
         "...hbbbbb/..b..bhb.b/...y.vb...ly/.y.lvv...ylv/.vlvvl..lvl/..vlvvlvv/...rrvvrr/....rrr")
    # Coldmoss: low cushions sprouting icicles
    herb(116, "345597 548dda 85dcf1 f3fffc",
         ".......h/..b...hhb/...h..hbb..h/..hhb.bbm.hb/..hbbmmbmhbm/"
         ".bbmmyyvvbbmy/ylllyllvylllyy/lllvvlvllvvlvl/vvvvrvvvrvvvvv/.rrrvrrrvvrrr",
         "233c61 36668a 61aacc bcf8f5")
    # Stormvine: purple tendril with luminous nodes
    herb(117, "56308d 8856d1 c596ff fff697",
         "....h/....bb...bb/...mb..bhhbm/..bb..bb..bm/..bhb..b..bm/"
         "...mh....bm/....bb.bbm/.yl..mbbm/..lv.bb...ly/..rvbhb.yll/"
         "...mbmvlvv/..bm..vvr/..mbbbvm/...rrrrr",
         "273663 425398 7588c6 b2def0")
    # Sorrowmoss: a pair of weeping bells
    herb(118, "344f32 6d973f a6c65a e8fab0",
         "....ylll/...lv..lv/...v...rv..ll/..bb...rl.lvlv/.hbbm...vlv..b/"
         "hhbbmm..rv.hbm/bm.m.bm.rv.hbm/...h...ylv.b.m/..y..ylvlvl..h/"
         ".yllvlvvlvvly/lvvvlvryvlvvvl/.rrrrrvvrrrr")
    # Mageroyal: crown orchid with swallowtail petals
    herb(119, "772666 b5389b f072d5 fff1b2",
         "......h/..b..bhb..b/..hb.bbb.bh/..mbbmbmbbm/...mbhhhbm/"
         "..bbhhhhhbb/..bmmbbbmmb/.bm..v.v..mb/....lv.vl/...ylv.vly/"
         "..lvvlylvvl/..rvrlvlrvr/...rrrvrrr",
         "393163 675598 9688d1 d1beff")
    # Stoneleaf: fan of faceted blades
    herb(120, "524c55 807875 bdb9aa f5edce",
         "......h/.....hhb/.h...hbb...b/.hhb.hbm..hb/.hbmbbbm.hbb/"
         "..hbmmbmhhbm/..bbmsmmhbm/h..mmssmbm..h/hhbmslsmssbhh/"
         ".bbbmylvmbbm/..mmmlvmmmm/...rrvvrrr",
         "553733 935541 e48b4f ffea83")
    # Dewheart: a droplet caught between curled leaves
    herb(121, "196984 24afbe 66efeb f3fffd",
         "......b/......hb/.....hhbb/....bhhbbm/....bhbbbm/.y..bbbbmm..y/"
         ".ly..mmms..yl/.vlyyyyyyyylv/..vlllvlllv/yl.rvvvvvr.ly/"
         ".lly..lv..ll/.rvllvvlvlvr/...rrvvvrr",
         "124340 218965 5fd89a cfffb5")
    # Blindweed: white starbursts with hovering pollen
    herb(123, "554678 9487b7 d3d6ef ffffff",
         "...b..h....h/....b.h.b/..h.bhhhb..b/...bhhmhhb/..hhhhshhhh/"
         "...bhhmhhb/...mbhhhb..h/.h..m.b.m...b/..y...v..y.ly/..lv..lv.lyl/"
         ".rvll.vllvv/..rrvlvvr/...rrrrr",
         "283658 476484 799cc1 c7f3f4")
    sheet.save("public/assets/environment/terrain_features.png")


def buffs():
    sheet = Canvas(256, 128)
    def effect(frame, colors, icon):
        stamp(sheet, frame, tones(colors), icon)

    # Poison: a luminous skull with nicks along the jaw
    effect(3, "356248 5aa947 a4e65b e8ffc6",
           "....hhhhb/...hbbbbbbb/..hhbbbbbbbm/.hhbbbbbbbbbm/.hbbsbbbbbsbm/"
           ".bb..sbbb..bm/.bb...bb...bm/.mbbmbssbmbmm/..mmmssssmmm/....bbmbmb/....mb.b.m")
    # Paralysis: opposing shocks around an immobilised core
    effect(4, "6d3ba2 a466dd e699ff fff9ba",
           "...b......h/..bb.....hh/.bb...hh.h...b/bb...hh.....bb/hbbb.hhh...bb/"
           "..bhhhhhhh.hhh/..bb...hh..bb/.bb...hh..bb/.b....h..bb/b....h...b")
    # Hunger: hot meal in a glazed bowl
    effect(5, "843f3d ca7144 ffb863 fff0bd",
           "....h...b/...h...h/....b...h/.....b...b/...hhhbhhhb/.hhbhhhbhhbb/"
           "hhhhhhhhhhhhhh/smmmmmmmmmmmms/.bhbbbbbbbbbm/.mbbbbbbbbbms/..smmmmmmmms/....bbbbbb")
    # Slow: a spiral-shelled snail
    effect(7, "314b79 448aa4 76d6da ddfff7",
           "...hhhh...b..b/..hbbbbm..h..h/.hhmmmbbm..bb/hbmbbbmbm..bb/"
           "hbmhhbmbm.bhhb/bbmbmmbbm.bbbm/mbbmbbbmm.bbm/.mmmmmmsmbbm/"
           "..bhhhhhhhbm/hbbbbbbbbbmm/.mmmmmmmmms")
    # Blind: a slash passing through an open eye
    effect(16, "625b8f 8b91bd c4c8e5 fffbff",
           "...........hh/..........hh/....bbbb.hhm/..bhhbb.hhm.b/"
           ".hb.mh.hhm.mbb/hb.mh.hhm.m.bb/bb.m.hhm.hm.bb/.bb.hhm.bm.bb/"
           "..bhhm...bbb/..hhm.bbbb/.hhm/hh")
    # Armor: reinforced kite shield with gold boss
    effect(20, "384667 657ca1 e7b358 fff3bd",
           ".....hh/...hhbbhh/hhhbbbbbbhhh/hbmmmhhmmmbb/hbmsmhbmsmbb/hbmmhbbbmmbb/"
           "hbmhbbbbbmmb/.bmmhbbbmmb/.bmsmhbmsmb/..bmshbmsb/...bmbbmb/....bbbb/.....bb")
    # Daze: double star orbit
    effect(70, "87416b d86385 ffb049 fff7aa",
           "...h/..hhh/hhhbhhh..bbb/.bhhhb.bb..mb/.b...bb.....bm/"
           "...bb.......bm/..b.......bb/.bm....h.bb/bm....hhh/mb..bhhhhhb/"
           ".bb..bhhhb/..bbb.b.b")
    sheet.save("public/assets/interfaces/large_buffs.png")


if __name__ == "__main__":
    terrain()
    buffs()
