import { print } from './figures.js'
import { icons } from '../icons.js'

// 小物件：以点为透明，空格换行。共用模具的药瓶和武器只更换高光、主色与阴影。
const glaze = (pattern, shades) => pattern.replace(/[123]/g, n => shades[n - 1])
const tube = shades => glaze('sWSss .k.k .WdS .SdS .WdS .W23 .W23 .123 .123 .123 .223 ..3', shades)
const flask = shades => glaze('...ooo ...hgh ..sWWss ...W.d ...S.d ..Sd.ds .WSd..cd WS111223c SW122233s SW222233c d1222233c .s22333d ..dsSsd', shades)
const sword = shades => glaze('...........1 ..........12 .........123 ........123 ........23 ......123 .g...123 ..G.123 ...G23 ...oG ...h.G ..h...g .g Go', shades)
const armor = shades => glaze('..g.....g .12b...b21 1222bbb2223 12322121233 33.21g123.3 ...232323 ...21g123 ...232323 ...goGogg ...232323 ..12323233 ..33333333', shades)
const ring = shades => glaze('...ooo ..g121o .G12223g G..333..o Y.......g G.......g .g.....o ..o...o ...ooo', shades)
const patterns = {
  coin: '..ggg .gGYGg gYgoGGo gYgoggo gGgoogo .goooo ..hhh',
  bone: '........pp .......pWWp .......pWWwp ......pWwpwp .....pWwp.p ....pWwp ...pWwp .ppWwp pWWwp pWwpp .ppWp ..pp',
  lymph: '.....Y .....G ....wGg ....GGg ...wGGgo ..wGGggoo .YGggggoo .wGggggoo .gGgggooh ..gooooh ...hhhh',
  salt: '....s ..w.SW ..pSWWs .sWWsSs sWWSWssds dssdssdcd',
  iron: '....sddd ...sSssd ..sSssdcd .sSssdccc sSssdccc cssdcccb .ddcccb ..bbbb',
  wax: '......gg ....gGwGg ..gGwGGggo .GwGGgggoo gGGgggooh .ggoohh ..hhh',
  glass: '.......A ......Aa .....Aa.j .....a.j ....Aa.j ...Aa.j ..Aa.j ..a.j .Aa.j aj',
  ash: '...V ......v ..v..u ...Vuv .uvuivVv uuiviuiuvi ....v...i',
  stone: '...RR ..RffR .RFFfrr RFFFFRrr RffRRrrm .rRRRrm ..rrrm ...mm',
  tube: tube('Sdc'), bottle: flask('sdc'), blood: tube('fRr'), flask: flask('fRr'),
  case: '....gggg ...o....o .ogggggggggo oooohooohoooo ghhhgoooghhhg ghhhgGgGghhhg gggggGYGggggg onnhgGGGghnno onnhgnhnghnno ogggggggggggo',
  book: '.oggggggggg ogwwwwwwwwp ggggggggggo ghooooooooh ghoggYgggoh ghogoGogooh ghogYYYgogh ghogoGogooh ghoggggggoh ghooooooooh ggggggggggo owwwwwwwwwo',
  photo: 'wwwwwww wcccccb wssddbw wsddcc wddccbw wcccbbw wbbbbw wwwwwww',
  letter: 'wwwwwwwwwww pwpppppppwp p.wpppppw.p wppwpppwppw wpppRrrpppw wpplrRrlppw wplppppplpw ppppppppppp',
  shoe: 'GGggg RffRr RfGRr RffRrrr RfGfRRrrr RffRRRRrrn hhhhhhhhhh',
  watch: '...ggg ....g ..ggYgg .gwwwwwo gwwwkwwwo Gwwwkwwwo Gwppkknpo gpppppppo .opppppo ..oogoo',
  sign: '.....g ....h.h ...h...h ..h.....h ooooooooooo gwGoggwGwgo goooooooooh gGogGogoGoh ghohohohohh ooooooooooh',
  ticket: '..ggggggggg .opwwlppppo owwplpplpo .wpploogo pwpppppo gggooggo',
  apple: '......h.jJ .....hJJj ..rr.h.rr .RffRRRfRr RFffRRRRRr RffRRRRRrr RRfRRRRrrr .RRRRRrrr .rRRRrrrm ..rrmmrr',
  bread: '......oo ....ogGGgo ...gGogGGgo ..gGGGogGgo .gGogGGGgooh gGGGogGgoooh ggggggooooh .gooooooh ..hhhhh',
  fig: '....j ...jj ...vVv ..vVVvu .vVvVvvu .vVpppvu vVpwRRpuu vvpRRrpuu .upRRpuu ..uuuuu',
  jerky: '......oh ....ohroo ...oRlrohh ..oRrrorh .Rrroorh .rroorh oorrrh hhhoh',
  feast: '.....w.w .....w.ww ....w ..gggggggg .gffRppRrgo gggggGGggggo dssssSSssssd .bdsdssdscb ...cccccc',
  fruit: '...R.R.R ....RrR ...rrrrr .RffRRRrr RFffRwwRrr RffRwfRwrr RRRRwRfrwr rRRRwRffwr .rRRRwwwr ..rrmmmm',
  salve: flask('AJj'), tonic: flask('YGg'), quiet: flask('Vvu'), oil: flask('woh'), wine: flask('FRm'),
  candle: '....Y ...YG ...Ggo ....o ..wwwwp ..wwwwp ..wppwp ..wwpwp ..wwwwp ..wwwpp ggwwwwwgg .gooooog ...gog ..ggggg',
  rust: sword('poh'), boneSword: sword('Wwp'), glassKnife: '.........A ........Aa .......AaJ ......AaJ .....AaJ ....AaJ .G.AaJ ..GJ ..hG .h..G g',
  hollow: sword('wsc'), bloodBlade: sword('fRr'), yesterday: sword('Vvu'),
  bell: '..ggg .ggoggg gGggoogo Gggoggooo oggggggooo .oooggooo ....oh.o ...oh ..oh .oh go',
  silver: '...........WW ..........WSd ........WSsd ........dsd ........gd .......gp ......po .....po ....po ...po ..po .po go',
  coat: armor('phn'), mail: armor('sdc'), ring: ring('Wsd'), signet: ring('fRr'),
  lamp: '...ggg ..g...g ..ogggg .gGGGGGo ...ogo .o.....o .g..Y..g .g.YYG.g .g.GGg.g .g.ggo.g .ogggggo gGGGGGGGo',
  meat: '.......pp ..rrr.pwwp .RFFfrpwpwp RfwwwRrp.p FfwRRwRr RfwRRwRr RRfwwRrr .rRRRrr ..rrmm',
  relic: '.....Y ....gGg ..gg.Y.gg .g...o...g g..ogggo..g Y.ogYYGgo.Y G..ogggo..G .g...o...g ..gg.Y.gg ....gGg .....G',
  moth: 'Ww..s...s..wW wSSw.s.s.wSSw .wSsSwgwSsSw ..wSSpgpSSw ....wsgsw ..wws.o.sww .www..h..www .wp.......pw',
  leech: '.....RR ....Rfrr ...RfRr ...RRr ...Rrr R..Rrr rRRRRr .rrrm',
  worm: '.....goo ....gYggo .gg.gkooo goo.oggo gggggoh .ooooh',
  shell: '...sss ..sWWws .sWwpps sWwggpps sWg.sgoos sWpgggoos .swoooos ..sssss',
  shadow: '...uuuu ..uivviu .uiiiiiiu .uiGiiGiu ..uiiiiu ...uiiu ..uiiiiu .uiiiiiiu uu......uu',
  seed: '....JJ ...aJJ ...jj .j..j JJJ.j .jjjj ...jj ..ogo .oGGoh .ggoh ..hh',
  magpie: '...cc ..cWbbgg .cbWbbbo .sdbbb sWwsbb .Sdcb .b.b b.b',
  feather: '..........g .......gGYg ......gYGg .....gYYggo ....gYggg ...gYg.g ..gYggo ..ggo .pg p'
}

// 牌的信物。每行对应一张大阿卡纳，按牌号排列。
const tokens = [
  'wwwwwwww wppppppw wppppppw wppppppw wppppppw wppppppw wppppppw wppppppw wppppppw wwwwwwww',
  '...S ..sS ..SWs .sWssd sWSssdd sssdddc .dcdcc',
  '..gGg .g...g g.....g .G...o ..ggg ...o ...g ...gooo ...g ...goo',
  '.o.o ..ohoh .oohhh ...h .o.h ..oh ...h ...h',
  '..gGGg .gYYGGg .oGGGgo ...go ...go ..oggo ogGGGGgo oooooooo',
  '..g.g .o...o g.....g .o...o ..g.g ...o ..gGg ...g ...o',
  '.rRRr.R .R..R.r ..rRRrr Rr.R..R R..rrrR rRRr..r',
  '.sSss .sc.ds dc..dc dc..dc dc..dc .dddc',
  '....w ..wwp.w .wWpww wpWpw .wpw .ppp',
  '...g ...o ..ph ...h ..oh ..hh ..o ..h',
  '...ggg ..gSGGo .gSsogoo .gSsoggo .oSdogoo ..osooo ...ooo',
  '...sss ...scs ...dcd ..sSSsd .sSSssdc sSSssddcc dddcccccc',
  'wwwwwww wwppppw wpphhpw wpppppw whhphpw wpppppw wphhhpw ppppppp',
  '......u .....uvv ....iivu ...iivv ..uivv .uivv ..uu .u u',
  'WSsssssS sSSsssdc .sSssdc ..ssdc ...sc ...dc ..dssc .sdssdc',
  '.....o .....go ....oggo ...oogo ..ohgo .hhoo .hh',
  '...gY ..gYG .gYG ..gYYG ...YG ..YG .G',
  '.....Y ..g..g ...Y...G .G.g.Y... .ggYYggG oGGgggggo',
  '.....sS ...sSAa ..sSAaA .sSAaAj .sAaAj ..aj',
  '....g ..G..Y ....Gg ..Gggggo .gYYgGgo gggGGGGgo',
  'oooogoooo opppppppo opghhhppo opppppppo ophhhhhpo opppppppo ophhhpppo opppppppo ooooooooo',
  '..ggggg .gGYwGGo gGwwwwwGo Gpwwwwwpo Gowwwwwgo gpwwwwwpo ogpppppgo .ogGpGo ..ooooo'
]

export const things = icons.map(name => print(patterns[name] ?? tokens[Number(name.slice(5))], 16, 16))
