// 点为透明，k 为墨线。每幅原画自动居中、脚底对齐，外围补一像素轮廓。
const pigment = {
  '.': null, k: '0e0d19', i: '222038', u: '3a314d', v: '685677', V: 'a48aa8',
  b: '263248', c: '3b5166', d: '617d8a', s: '99b5b7', S: 'd1e6d7',
  t: '254346', j: '40716b', J: '78af90', a: '88d6c2', A: 'c4fff3',
  n: '44303a', h: '774536', o: 'b3713c', g: 'd7a655', G: 'ffdb7c', Y: 'fff4b8',
  m: '491b31', r: '85203a', R: 'c13543', f: 'f45c4d', F: 'ff9981',
  l: '946b60', p: 'cfab83', w: 'f4dba8', W: 'fff9dc'
}

// 逆位：冷焰、赤影、倒坠的朱印。保留各牌明暗和轮廓，正逆位始终成对。
const reversed = {
  ...pigment, i: '291126', u: '552135', v: 'a13d4f', V: 'ff807c',
  b: '33203d', c: '672141', d: 'ad3455', s: 'ea5968', S: 'ffb0a4',
  t: '512141', j: '9e264d', J: 'ea5171', a: 'ff9083', A: 'ffebba',
  n: '273145', h: '305568', o: '397f90', g: '5ec7ce', G: 'b3fffa', Y: 'e9fffe',
  m: '291a3f', r: '513766', R: '8464a1', f: 'b997db', F: 'ffddff',
  l: '635583', p: '8a9ad4', w: 'c7e0ff', W: 'ecfbff'
}

export function print(source, width, height, paint = pigment) {
  const rows = source.trim().split(/\s+/)
  const dx = Math.floor((width - Math.max(...rows.map(line => line.length))) / 2)
  const dy = height - rows.length - 1
  if (dx < 0 || dy < 0) throw Error(`超出画框：${rows[0]}`)
  const plate = Array.from({ length: height }, () => Array(width).fill(null))
  for (const [y, line] of rows.entries()) {
    for (const [x, code] of [...line].entries()) {
      if (code === '.') continue
      const px = dx + x, py = dy + y
      plate[py][px] = paint[code]
      for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (plate[py + j] && px + i >= 0 && px + i < width) plate[py + j][px + i] ??= paint.k
      }
    }
  }
  return plate
}

// ---- 大阿卡纳：0–XXI ----
const cards = [
  // 愚者：铃铛、破面具与行囊
  `...RRr..rrr
   ..rfRRrRffRr
   .RriirRRrmmr
   .g..mggGgorG
   ..ooiwppwwl
   .gGgoWkkwkp
   .ogghppkwp
   .hhomrRRfrhho
   ...hmgrrggi
   ..oRRriRrRg
   .G.rrioggrmg
   ...mriimrm
   ....uuk.bu
   ...hgo..hgo`,

  // 魔术师：宽檐礼帽、白手套与浮火
  `...oGGGgo....a
   ...guuuih...aAa
   ...Vvubi....tJa
   ...RRfrRr....J
   .gvuvvvvvigo.h
   .hhhhkkikk...g
   ....vkwkkG..ph
   ....ukkkh..wwh
   ...Rfrpggvvih
   ..VviuWgvi..g
   .Vupiuprui..h
   ..ppvgpruuu.h
   .vuuuvgiivu.h
   vubiuuuik.iig
   ....bu..ibh`,

  // 女祭司：新月与帷幕
  `....G.....G
   ....gJ...Jg
   ....ogGGGgo
   ....dsdadsd
   ...dsbssSbbd
   ...sbcibbcbd
   ..dsciaiaicbd
   ..sdbbiibbbcd
   ..cdgbSSbgcbcd
   .ddbcbssaibccd
   .sbbphAAhpibbs
   .dcbbgaagbcbcs
   sdbccboobccbcds
   c.bscibcibdsb.d
   ...dccbbccb`,

  // 皇后：荆棘王座与开花的裙裾
  `.....G.G.G
   .....ggggg
   ....jwhgwph
   ..RJJwkkkwh.R
   .JfRjwpkwphJfR
   .jJtJlwpphJjJj
   .tjogggRgggojt
   J.JsJtgggtJsJ.J
   .jtjJsJgJsJjtj
   ..JttjaGaJttJ
   ..RrJjgggjJRr
   .fRRjJtRtJjfRR
   jRrJjtfRftjJRrJ
   JtjgjRRrRRjgjtt
   .jjtjgggggjttj`,

  // 皇帝：一顶大得遮住脸的王冠
  `....G...G...G
   ....wg.gGg.gG
   .g..ggooggogg
   gGg.ooYgRgggo
   .g..nooohhoon
   .o..hkkfkkfkh
   .g.oohwpkpwhoo
   .goGgoppwppogGg
   .goooRrppprRgoo
   .pprRgRrprRgrRi
   .goRrogrgrgomRi
   .g.RmooGYGoormi
   .hrRrrihmimrRRr
   .hoRRrmiiimrrRo
   .g.oooghihggoo
   ....ggoh.hogg`,

  // 教皇：三重冠、双横杖、空袍
  `.....G
   ....goG.....g
   ...Gwggg...gGg
   ...oGgGo....g
   ..goRRfgo.ogGgo
   ..wwGgggp...o
   ..ogRRrgo...g
   ...bkkki....h
   ...prffp..p.g
   ..wwgRgbwpwpg
   .gwloGRolwihg
   .ppgoRGogph.h
   .wproGgorrp.g
   .pprrGRorpw.h
   pplrogRgoih.h
   ..goGggGgo..g`,

  // 恋人：两张相对的瓷面，共用一根红线
  `...pp...dd
   ..pwwp.dsSs
   .pwkpp.pskSd
   .ppkwp.psksd
   .rppw...sddc
   .RfrrffrrRri
   .orRuiiibRcc
   ogr.unrRbbcgs
   .wp..rr...ss
   ..ruuRRrcbR
   .rruRr.RrccRr
   ruiR..r.Ricbr
   .uii....b.bi
   .uh.....bb.h`,

  // 战车：有马首的铁车，钉着两只车轮
  `........g..o
   ........gggo
   ......dssgggos
   .RrrRcbbRkccsd
   f..Rdcddcsdgds
   .rrdssdcbboobo
   oodggcbcb..dg
   gYYgoooohggod
   ocgGgfRroogdd
   bgbhgocgovogdb
   gokgggbogoggog
   odgoohk.ohogog
   .gogh...ogggo
   ..hh.....hhh`,

  // 力量：衔断链的狮子
  `..........g..g
   .o.....ofRgGgR
   .go...RoggoohRr
   ..ho.rrgGkkgkho
   .ohooRfRRoGggkG
   .oggggrRRoGkooh
   googgorfRrmwkwg
   gohhoorrRriog.o
   .ohhhhoRrohhg.g
   .goh..hhog.o.gh
   .hgoo..ogoogg
   .opo...gwg.ogo`,

  // 隐者：偏执地背着自己的整间藏室
  `....og
   ...ooggo
   ..oJjthhg
   ..JJjkakg.o
   .glJtkkkh.g
   ghhJtJss.og
   hpphojjjgog
   gohhJgjjpwg
   hhlhjJjit.g
   .hogtjti..h
   .JJtjJbt..o
   Jjtjjtbt..o
   ..jtb.hbo.g`,

  // 命运之轮：环绕轮眼的四把金钥匙
  `.......G
   ......gGg...o
   ....gggooggog
   .o.gohhghhho
   .ggob..g..bog
   .ogiog.k.goig
   .gibkggggkbiog
   GGoogWfkkWgoogg
   .gibkggggkbio
   .ogiog.k.goig
   ..gob..g..bog
   ..ogohhghhho
   .go.oggooggo
   .o....ogo
   .......o`,

  // 正义：蒙眼的判官戴着一架天平
  `.......G
   ......gwg
   ..oGGGggggggo
   ..o..ppwpp..o
   .g.g.pRRRp.g.g
   .o.o.bpwpi.o.o
   GGGgoigpgiggggo
   .ooo.vdSdvooo
   ....VrdScrv
   ...vrrdScrrv
   ..gogrdScogog
   ..vruvdScburu
   ..urumdScuiru
   ..rrub.S.burr
   .oogh..s..hgoo`,

  // 吊人：一条蜡绳牵着倒悬的舞者
  `..hhhhgggohhh
   .....oh.go
   ......gog
   ......hop
   ....pvbu
   ...vvb.vu
   ....uvvib
   .....gggo
   ...VVvRRvvu
   ..pvibubvivp
   ...puprrpuw
   ....ripwpr
   ...rRpkpkwR
   ..rfRpwppRRr
   ..R.rRrRr.rR
   .r..r..r....r`,

  // 死神：弯月镰与黑纱
  `.......gossSs
   ......o.sdSdds
   ...db.o....csd
   ..cbino.....ds
   .cbwppo......s
   .bbpkpoW.....d
   .ipwkko.l
   ..kipoghb
   .cbbiogdb
   .dcipohbbi
   bbipobbbci
   ciboibiidb
   .doibibibdb
   .o.bciikb.b
   o.d..bci...b`,

  // 节制：双耳瓶的水流从一边升起，在另一边落下
  `...G...ggg...G
   ..oggoGGgggggo
   ..g..bpppb..g
   .SJ..jpwpj..JS
   .sJ.jjjgjjj.Js
   .ajJJasgsajJja
   GgggJaogoajgggG
   ogggojigijooggo
   .jga.Jigij.ago
   ..aJ.djgjd.Ja
   ..ad.dgggd.da
   ...jddsgsddj
   ....dJjgjJd
   ......jgj
   .......a`,

  // 恶魔：双角、黑翼与锁链
  `.f...........f
   .fR..r...r..Rf
   .rRo.Rm.mR.oRr
   ..rRoRfrfRoRr
   m..RRmrRrmRR..r
   Rr..rGkkkGr..rR
   RfrmRkkRkkRmrfr
   RmrmmoGkGommrmR
   m.rrmrmGmrmrr.m
   .r.moiroirio.m
   .R.GoRmoimRo.r
   ...o.frrrR.o.r
   ...gRRm.mRRor
   ..oggr...rgo
   ...rm.....mR`,

  // 高塔：被雷火掀掉屋顶的钟楼
  `........G..f
   ...d...Gg.R
   ...cb.YG.Rr
   ....sG.fRRf
   ..dc.gRrR.dc
   ..sd.sdrd.sd
   ..ssddssgcdc
   ..cbogggoodb
   ...dsgkgscb
   ...dsgfgscb
   ...dccrdbbb
   ..csbddcscbb
   ..dssccdcbcb
   ..bdccbbdbbc
   .dscbbRRrcbcbd
   .bbcbiRRricbcb
   ccbddbcibbbbcb`,

  // 星星：长尾星和两颗卫星
  `.......S
   .......A...s
   ...a..aAa
   ....a.SAs.a..a
   ....dsGgGsd.aAa
   ...dAGwkwGad.a
   .SSaAGkkfGAaSs
   ...daGwkwGsd
   .s..dsGgGsd.a
   sAs.d.sAa.d
   .a..s..A..a
   ...a...s
   ..s..aa
   ....ds..a
   ...a...s
   ..s`,

  // 月亮：衔银镜的夜兔
  `.....sSSss
   ...sSSsd...s
   ..sSsd
   .sSsd...d...d
   .sSs...sd..sd
   sSs...sd..sd
   sSd...dVvsd
   sSd..vdvvvs
   sdv..vdvfkds
   .sVv.vddsvdw
   .dsvvvddvip..s
   ..dsvvvuvggsd
   ...dssddvgd
   .....bddd`,

  // 太阳：在鬃毛般的焰轮中睁眼
  `..g....Y....g
   ..go..gGg..og
   ...go.gYo.og
   g..oGgGGGgGo..g
   .oogYYGGGGGgoo
   ..gYGoogoooGg
   .ogGokkkkkogGo
   YGYYgWwRkwWgGGg
   .ogGokrrrkogGo
   ..gGgooooooGg
   .oogfGGoooRgoo
   g..oGgoRoogfo.g
   ...go.rfr.og
   ..go..oRo..og
   ..g....o....g`,

  // 审判：告死号角与裹尸布
  `..W..gggg
   .ppwog..og....G
   .pwp.wwpp.....G
   pwpklgikp...gYG
   wlpwkgikgggGGYg
   pppwpwhogoggggo
   lpwlpwwppph..og
   .plgpwwlpw...ho
   ..lhGoogol
   ...ppwRpppl
   ..glwpRplpw
   ..ohpwrpl.pw
   ...plprlp..p
   ..lp.plwp
   .p..lpw.l
   ....pp`,

  // 世界：黑日、千眼、四翼。占满画框，群星的冠冕是闭合的。
  `..g...o.G.o...g
   ..Go.gGgGgGg.oG
   S..gGogGGGgoGg..S
   ws.gRmgRGRgmRg.sw
   gwsgokkkgkkkogswg
   opGpwwgGgGgwwpGpo
   .opGgomrRrmogGpo
   ggggoRwWGWwRogggg
   RwogGwwRkRwwGgowR
   oggggRwWGWwRggggo
   .opGgomrRrmogGpo
   opGpwwgGgGgwwpGpo
   gwsgohkkRkkhogswg
   ws.go.gRGRg.og.sw
   s..go.ggGgg.og..s
   ...o...oGo...o
   ........g`
]

const reverse = source => {
  const plate = print(source, 18, 18, reversed)
  const seal = ['RffFfR', 'kRffRk', 'kkRRkk', '..kk..']
  for (const [y, row] of seal.entries()) {
    for (const [x, mark] of [...row].entries()) {
      if (mark !== '.') plate[y][x + 12] = pigment[mark]
    }
  }
  return plate
}

export const arcana = [...cards.map(source => print(source, 18, 18)), ...cards.map(reverse)]

// ---- 提灯旅人：白呢斗篷、朱红领巾、铜提灯 ----
const hood = `.....wwWW
              ....wWWWWw
              ...pwWWwppw
              ...pwWwkkkw
              ...lwwkGkkG
              ...lpwkkkkp`
const coat = `..RrRfffRro..g
              Rr.pwRrrrgwwgo
              ...wWWwogil.ogG
              ..pwWwpoob..gYG
              .pwWwwpibb..gWG
              .wwpllhobbb.oGo`
const walk = `RRffRRRffro..g
              ...pwRrrogwwgo
              ..pWWwwogbl.ogg
              .pwWwwpoob..gWG
              wwwwplhoib..gYG
              .pp..lbbibb.ogo`

export const traveler = [
  // 0、1：静立，烛焰明灭，披风轻摆
  `${hood}
   ${coat}
   .pl.lbbk.bo
   ....hgo..hgo`,
  `${hood}
   R.rRRfffRro..g
   .R.pwRrrrgwwgo
   ...pWWwogil.ogg
   ..pwWwpoob..gGg
   ..wWwwpibb..gYG
   .wwpllhobbb.ogo
   lp..lbbk.bo
   ....hgo..hgo`,
  // 2–4：奔跑
  `${hood}
   ${walk}
   ..hogg.k.bbo
   ..ol.....ogo`,
  `${hood}
   ${coat}
   ...hhb.bbo
   .....hgo`,
  `${hood}
   ${walk}
   ...bbi.k.ggo
   ..hgo....ho`,
  // 5、6：挥灯与回身
  `.........YGGgo
   ......wWW....G
   .....wWWWw...Y
   ....pwWwppw..W
   ....pwWkkkw..W
   ..R.lwwkGkG.YWG
   Rr.rlpwkkkk.GWY
   ..RRrRffRrgoogo
   ...wwWwogpwwh
   ..wWWwpoob
   .pwWwpibbb
   wwwpllh.bbb
   ...lbbk..bo
   ...hgo...hgo`,
  `${hood}
   ..RRRfffRro
   Rr.pwRrrrgwwgo
   ...wWWwogil..g
   ..pwWwpoob..ogo
   .pwWwwpibb..gYG
   .wwpllhobbb.gWG
   .pl.lbbk.bo.oGo
   ....hgo..hgo`,
  // 7、8：熄灯
  `${hood}
   ..rrRfffRro
   ...pwRrrogwwg
   ..pWWwpoobb.og
   .wWwwpibbbo.gGg
   wwplllbhhgo.ogo`,
  `......wpwWWp
   .....wwkkkwp
   ..wwlpwkkklp
   pwWWwrRRrmh.ogh
   wppplhllhlh.hoh`
].map(source => print(source, 16, 16))

// ---- 可交互设施 ----
export const sites = [
  // 黄铜柜、三角瓶、蜡烛
  `....gGg...Y
   ....Scs..gYg
   ..a.ScS...w
   ....sSa...p
   ...dsbcs..w
   ..dsAAaas.og
   .ogsaJaJsogoo
   ggppgggggggggo
   hhhohoohhhhohh
   .gogogggogogo
   .olhggnGgnhgo
   .olhhhhohhhho
   .gh........go`,

  // 许愿井的绞盘与水面
  `.....ggo
   ...gopwogg
   ..ohrrRroro
   .hrrRrrRrrrg
   oggggoggoohho
   .ho..pg...oh
   .oh...g...ho
   .go..gpo..go
   .ogssbpbdsgo
   dsdbaaAajbdsd
   scddbaJtjdcbs
   cddsssdsssdcc
   dbcccddbbcdcd
   .bcddbbcddcb`,

  // 电话：弯听筒、盘线和拨号环
  `...RRfffRRrr
   ..RfRRRRrrrRr
   .RfrR.....RfRr
   .rRRr..h..rRRr
   ..k.hkgGgkh
   .h..RrRrRrr
   ..kRfgggggRr
   .h.RfgkkkgRr
   ..kRfgkGkgRr
   .hRfrgkkkgrrr
   ..RRrrgggrRrm
   .krmmmmmmmmmm
   ..kk.......k`,

  // 忏悔镜：碎裂的镜面与双足座
  `.....g
   ...ggGgg
   ..gGosooG
   .goaSSddog
   .gASadVsdg
   gGSsdVsccgg
   gpSspdccbgG
   godssJssbgo
   .gaVdsbbcg
   .goddcbboh
   ..gGggogo
   ..h.gGo.o
   .oh..g..go
   .h..ogo..o
   ghoohhhoohg`,

  // 自动售货机：背光排架、投币口、取物槽
  `.ssdddsddddd
   swwYYYYYYwpgd
   dgggggggggohc
   sbAbbbpgsbbbc
   sbafJbwoJFbbc
   dSSSSSssSogbc
   dbpgbSbbdbooc
   cbwofSJadbbhc
   csssssssdRRhc
   cbbcbcbcbgobc
   cdddddddddddc
   cbkkkkkkkkcbc
   cbkbbbbbbkcbc
   cdbbbbbbbdccb
   .bb.......bb`,

  // 邮筒：拱顶、投信口和白信封
  `....gggo
   ..fRRRRRRr
   .fRffffRRRr
   RfrRrrrrRrrr
   rRkkkkkkkkrm
   .Rggggggggr
   .RfrRRRrrrm
   .RfwpwwpwRm
   .Rrwwppwwrm
   .Rrwwwwwwrm
   .rRrrRRrrrm
   .rrmmmmmmmr
   ...oRrRRm
   ..oRRrrRrr
   ..hmmmmmmh`,

  // 血迹留在地面下半格，避免和悬空的实体争位
  `...r
   ........R..r
   .m..rrRrRrr
   ...rRFfRRRRr
   ..RrfRRrrRRRm
   mrRRRrmrrrRm.r
   .mmrmmmmmrr
   ............r
   .............
   .............`
].map(source => print(source, 16, 16))
