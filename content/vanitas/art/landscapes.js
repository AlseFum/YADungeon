// 16 × 16；图块沿用宿主墙体、门、墙檐和岸线的拼接帧号。
// 0–3 墙顶，4–7 立面，8–9 收边；a–e 石板，草木与水另有色阶。
const common = {
  k: '0d0f19', n: '3c272c', o: '714233', h: '995935', g: 'b68449', G: 'e7b865', W: 'ffe3a0',
  r: '622339', R: '972d41', f: 'c74b46', F: 'ff9c68', w: 'e9debc', b: '27334b', s: '819eb0',
  S: 'adcdce', A: 'e1f9eb', v: '63436a', V: '9d5573', l: 'b68872', p: 'ca997e'
}

const inks = {
  vestibule: {
    stone: '12151e 1a2028 2a2b32 373840 231d26 352831 4c3437 644440 966550 c18c62',
    floor: '282c34 34383f 3f4349 494d51 52555a',
    tuft: '293932 384b3e 4f6750 748356 b59959',
    pool: '15252f 1c3843 234754 316170 457780 7ea4a1',
    // 关门的商铺、车站钟和售票窗
    reliefs: [
      `6666666666666666
       7nonnnhnnnonhhh6
       GgfwwRrwwRrwwRrG
       gRwwrRwwrRwwrRRg
       5RWwRfWwRfwWRfr5
       4nkknkkknkkknkk4
       44n7n777n777nk44
       44nnnnnnnnnnnk44
       44n6666n6666nk44
       44nnnnnnnnnnnk44
       44n6555n6555nk44
       54nnnnnnnnnnnk45`,
      `.......gg.......
       .....ohGGho.....
       ....hggggggh....
       ...ogSnwwnSgo...
       ...gSnwkkwnSg...
       ...gwwwkkwwwg...
       ...goowkkkooG...
       ...gswwwwkwsG...
       ...ogsnwwnsgo...
       ....ogsooogo....
       .....ooohoo.....
       .......nn.......`,
      `5n666666666666n5
       n7hhhhhhhhhhhh7n
       4owWggggggggWwo4
       4gGgGGWWGGGGGgo4
       4hnnnnnnnnnnnno4
       5o6kk6kk6kk6k6n5
       6o6bk6bb6kk6k6n5
       6o6kk6bb6kk6k6n5
       6o6kk6kk6kk6k6n6
       6oggggggggggghn6
       5oohhhhhhhhhhhn6
       6n45555n555554n6`
    ]
  },
  vespers: {
    stone: '15121e 211a2b 322537 423244 241c29 392435 523448 684055 925660 b97a65',
    floor: '312430 41303c 493742 50404d 5c4a54',
    tuft: '273636 344b43 49705f 659972 cf6871',
    pool: '182537 1e3845 264c54 376267 4e8382 82aa95',
    // 彩窗、藤蔓掩住的壁龛、长明灯
    reliefs: [
      `.......88.......
       ......8gg8......
       .....7gWWg8.....
       ....7gkFFkg8....
       ...6ghRkkRhg7...
       ...7ovgFFgvo7...
       ...7ovFRRFVo7...
       ...7oRkGGkRo7...
       ...7ogwwwwgo7...
       ...7ovkSSkVo7...
       ...7obvssvbo7...
       ...7okbbbbko7...
       ..6ggg8888ggg7..`,
      `KUK66778877664KU
       5JJ6688gg88765J5
       5UJ68on44no865K5
       JJ68o44gg44o865J
       UK7o444gg444o8JU
       6J7o4gGWWGg4o7J5
       6K7o44hGGh44o7K6
       J67o444gg444o7J6
       667o444gg444o765
       657o444oo444o765
       657o44444444o765
       5577888888887755`,
      `..7..6....6..7..
       ..7..6....6..7..
       ..7..6.G..6..7..
       ..7..6GWF.6..7..
       ..7.G.WWG.6..7..
       ..7GWGoGo.FG.7..
       ..7hGoww.GWG.7..
       ..7.wpwpwhGo.7..
       ..7.wplpplw..7..
       ..gggggggggggo..
       ..oohhgGGghhoo..
       ......hogh......
       .......oh.......`
    ]
  },
  midnight: {
    stone: '101521 161e31 1e2a42 293853 172134 21314a 2c4565 405a78 587790 7798a5',
    floor: '1a2539 24334c 2e405a 354964 40556c',
    tuft: '1f3545 324b57 446a72 688d8d a0bdd4',
    pool: '111b32 172842 1c3655 26466b 376184 6896b4',
    // 星图、摆轮与窥见长夜的拱窗
    reliefs: [
      `76hhhgggggghhh67
       65h4444G44444h56
       5g44s4ghg44s44g5
       5o444go4og4444o5
       5h44oh4G4ho444h5
       5h44g4hWh4g44sh5
       5G4ghGWWWGhg44G5
       5h44g4hWh4g444h5
       5hs4oh4G4ho444h5
       5o444go4og4444o5
       5g44s4ghg44s44g5
       65h4444G44444h56
       76hhhgggggghhh67`,
      `.....g....h.....
       .....g....h.....
       .....g..ggggo...
       ...hGGhohkkgoh..
       ..Gggoggohhhgo..
       .hgoobbohhohhgo.
       .ggbobbgohoghoo.
       .GgbbGGbbgoh....
       .ghobggbohgo....
       .hghobbobggh....
       ..oggohogho.....
       ...oohggho......
       .....ho.........`,
      `.....688886.....
       ....88hhhh88....
       ...87okkkko78...
       ..68ok8kk8ko86..
       ..7okAkkbkkko7..
       ..7okkk4kkSko7..
       ..7ohhhghhhho7..
       ..7obkkok8bko7..
       ..7ok4ko9kbko7..
       ..7okkbokkAbo7..
       ..7oskkokkbko7..
       ..7okbkobbkko7..
       ..hggggggggggh..`
    ]
  }
}

function landscape(id, { stone, floor, tuft, pool, reliefs }) {
  const palette = { ...common }
  const labels = '0123456789abcdePKJUExyzquD'
  const colors = [stone, floor, tuft, pool].join(' ').split(' ')
  for (const [i, key] of [...labels].entries()) palette[key] = colors[i]
  const tiles = Array.from({ length: 240 }, () => Array.from({ length: 16 }, () => Array(16).fill(null)))
  const box = (f, x, y, w, h, ink) => {
    if (!palette[ink] || x < 0 || y < 0 || x + w > 16 || y + h > 16) throw Error(`${id} ${f}: ${ink} (${x},${y},${w},${h})`)
    for (let j = y; j < y + h; j++) tiles[f][j].fill(palette[ink], x, x + w)
  }
  const dot = (f, x, y, ink) => box(f, x, y, 1, 1, ink)
  const stamp = (f, x, y, art) => {
    art.trim().split(/\s+/).forEach((row, j) => [...row].forEach((ink, i) => {
      if (ink !== '.') dot(f, x + i, y + j, ink)
    }))
  }

  // ---- 地面 ----
  const paving = f => {
    box(f, 0, 0, 16, 16, 'c')
    if (id === 'vestibule') {
      for (const [x, y] of [[0, 0], [8, 8]]) {
        box(f, 0, y, 16, 1, 'b')
        box(f, x, y, 1, 8, 'b')
        box(f, x + 1, y + 1, 6, 1, 'd')
        dot(f, x + 1, y + 2, 'd')
        dot(f, (x + 15) % 16, y + 7, 'b')
      }
    } else {
      box(f, 0, 0, 16, 1, 'b')
      box(f, 0, 0, 1, 16, 'b')
      box(f, 1, 1, 13, 1, 'd')
      box(f, 1, 2, 1, 7, 'd')
      for (const n of [0, 1, 2, 3]) {
        const x = n < 2 ? 1 : 15, y = n % 2 ? 1 : 15
        const dx = x === 1 ? 1 : -1, dy = y === 1 ? 1 : -1
        const cut = id === 'midnight' ? 2 : 4
        for (let i = 0; i < cut; i++) {
          for (let j = 0; j < cut - i; j++) dot(f, x + dx * i, y + dy * j, 'b')
          dot(f, x + dx * i, y + dy * (cut - i), 'd')
        }
        dot(f, x, y, id === 'midnight' ? 'e' : 'c')
      }
    }
  }
  for (const f of [0, 1, 2, 3, 4, 6, 12, 16, 17, 70, 112, 113, 116, 117]) paving(f)
  stamp(0, 4, 6, 'cccd ....d')
  stamp(1, 1, 1, 'aa..e .ba ..babb ...a ..ab. ..a .b')
  stamp(6, 3, 10, '..dd....b .d..cee .bb..d.d')
  if (id === 'vestibule') {
    stamp(12, 3, 2, '...ddddddd ...dddddd ...bbbbbd .ddddd .ddd ......dd ....ddddd')
  } else if (id === 'vespers') {
    stamp(12, 5, 5, '...e .edece. .ddbdd edbcbde .ddbdd .ecede ...e')
  } else {
    stamp(12, 4, 4, '....e ..c.d ...ded ..dbead eddebeddc ..daebd ...ded ....d ....e')
  }
  for (const f of [2, 3, 4]) {
    stamp(f, 0, 2, '..PPP....PP ..KKK...PKKK. KPPJJ..PJJKKPP ..KKKKKKKKKKK ...KPKK.PPP..KK')
    stamp(f, 1, 9, '.PPPKK...K..... PPKKK.PJKKK.PP. .KK...KKPK...K. .....PKK..PPP..')
  }
  stamp(2, 1, 1, '..U...UJ.....U ...J..JJ.E..J. U...J.J..U.J.J .J.UJUJ.JJUJU. ..J.JJ.J.KJ.J. ...JKK.KK.K...')
  stamp(2, 3, 8, '.U.E..U.... .J.U.J.U.U. ..JJ.JJJJ.. ...KK.KK...')
  stamp(3, 0, 3, '....E..U..E..U. .U..J.U...J.J.. ..JJJ.J.U.JJ.U. ....KK...JKKJ..')
  stamp(3, 1, 9, 'U..U...J.J.U.. .J.J.U.J.JJ... ..JJJ.JJ..JKJ.')
  stamp(4, 1, 5, 'UUJJ...UJJ...... ..JJKK...JJKK ...KK..U ......UUJJJK .........KKK ..UJJJ')
  stamp(70, 1, 2, `....de.....b..
                   ...ecdb.......
                   ...ccbb..dd...
                   ...ba...edcba.
                   ........dcbb..
                   .de......ba...
                   .cba......e...
                   ......eeee....
                   ...d.ecdddb...
                   ..dc.cbbbbba..
                   ..ba..aaaa....`)

  // 石阶、方向及灯色同时提示上下行。箭头避开脚下的墙檐。
  for (const [f, bright, light, dim] of [[16, 'A', 'S', 's'], [17, 'W', 'G', 'g']]) {
    box(f, 1, 1, 14, 13, 'k')
    for (let y = 2; y <= 12; y += 2) {
      const pad = f === 16 ? 4 - Math.floor(y / 6) : 2 + Math.floor(y / 6)
      box(f, pad, y, 16 - 2 * pad, 1, f === 16 ? '7' : '6')
      for (const x of [pad - 1, 16 - pad]) dot(f, x, y, dim)
    }
    for (const x of [1, 14]) {
      box(f, x, 2, 1, 10, dim)
      dot(f, x, 1, bright)
      dot(f, x, 12, light)
    }
    for (let i = 0; i < 4; i++) {
      const y = f === 16 ? 3 + i : 10 - i
      box(f, 6 - i, y + 1, 4 + i * 2, 1, 'k')
      box(f, 6 - i, y, 4 + i * 2, 1, 'k')
      box(f, 7 - i, y, 2 + i * 2, 1, bright)
    }
    box(f, 6, f === 16 ? 7 : 3, 4, 4, 'k')
    box(f, 7, f === 16 ? 7 : 3, 2, 4, light)
  }

  // ---- 水域：14、15、30、31 合成 32 × 32 的循环水纹 ----
  for (let i = 0; i < 4; i++) {
    const f = [14, 15, 30, 31][i]
    box(f, 0, 0, 16, 16, 'z')
    stamp(f, 2 + i, 2 + 2 * i, '.qq....qq. ..quuuq ....z..yyy')
    stamp(f, 3 - i, 10 - 3 * i, 'yyyyyyyy... ...yyyy..zz')
    box(f, i * 3, 14 - i, i + 3, 1, 'q')
    dot(f, i * 4, 4 + 2 * i, i === 2 ? 'D' : 'u')
  }
  for (let i = 0; i < 16; i++) {
    const f = 32 + i
    if (i & 1) {
      box(f, 0, 0, 16, 2, 'x')
      box(f, 0, 2, 16, 1, 'y')
      box(f, 3, 3, 4, 1, 'u')
    }
    if (i & 2) {
      box(f, 15, 0, 1, 16, 'x')
      box(f, 14, 0, 1, 16, 'y')
      box(f, 13, 5, 1, 5, 'q')
    }
    if (i & 4) {
      box(f, 0, 15, 16, 1, 'x')
      box(f, 0, 14, 16, 1, 'q')
      box(f, 8, 13, 5, 1, 'u')
    }
    if (i & 8) {
      box(f, 0, 0, 1, 16, 'x')
      box(f, 1, 0, 1, 16, 'y')
      box(f, 2, 7, 1, 3, 'u')
    }
  }

  // ---- 墙体 ----
  for (const f of [80, 84, 88, 96, 100]) {
    for (let i = 0; i < 4; i++) {
      const t = f + i
      box(t, 0, 0, 16, 16, '4')
      for (let y = 0; y < 12; y += 4) {
        box(t, 0, y + 1, 16, 3, '5')
        box(t, 0, y + 1, 16, 1, '6')
        box(t, y, y + 1, 1, 3, '4')
        box(t, (y + 8) % 16, y + 1, 1, 3, '4')
      }
      box(t, 0, 13, 16, 1, '7')
      box(t, 0, 14, 16, 1, '5')
      const ornament = reliefs[[84, 96, 100].indexOf(f)]
      if (ornament) stamp(t, 0, 0, ornament)
      if (f === 88) stamp(t, 3, 1, '....gg ....GG ...gWWg ...gWWg ....Go ....ho')
      if (i & 1) {
        box(t, 14, 0, 2, 15, '4')
        box(t, 14, 0, 1, 13, '6')
      }
      if (i & 2) {
        box(t, 0, 0, 2, 15, '6')
        box(t, 0, 0, 1, 13, '7')
      }
    }
  }
  // 侧墙采用纵向错缝，朝室内一侧镶亮边。下墙压低到半格，避免遮挡脚下物件。
  for (let i = 0; i < 32; i++) {
    const f = 144 + i
    box(f, 0, 0, 16, 16, '0')
    for (const [x, edge, wedge] of [[0, 8, 4], [9, 1, 2]]) {
      if (i & edge) {
        const lip = x === 0 ? 0 : 14
        box(f, x, 0, 7, 16, '4')
        for (const y of [0, 8]) {
          box(f, x + 1, y + 1, 5, 7, '5')
          box(f, x + 1, y + 1, 5, 1, '7')
          box(f, x + (x ? 5 : 1), y + 2, 1, 5, '6')
        }
        box(f, lip, 0, 2, 16, '7')
        box(f, x ? 15 : 0, 0, 1, 16, '8')
        for (const y of [3, 11]) box(f, lip, y, 2, 1, '4')
        box(f, x + 1, 7, 5, 2, '3')
        dot(f, x + 3, 7, '9')
      } else if (i & wedge) {
        box(f, x, 10, 7, 6, '5')
        box(f, x, 10, 7, 1, '7')
        box(f, x ? 15 : 0, 11, 1, 5, '8')
      }
    }
    if (i & 16) {
      box(f, 0, 0, 16, 9, '4')
      for (const x of [0, 8]) {
        box(f, x, 0, 7, 4, '6')
        box(f, x, 0, 7, 1, '8')
        box(f, x, 1, 1, 2, '7')
      }
      box(f, 0, 5, 16, 3, '5')
      box(f, 0, 5, 16, 1, '7')
      for (const x of [3, 11]) box(f, x, 5, 1, 3, '4')
      for (const [x, edge] of [[0, 8], [10, 1]]) if (i & edge) {
        box(f, x, 0, 6, 7, '4')
        box(f, x, 0, 6, 5, '7')
        box(f, x, 0, 6, 1, '9')
        box(f, x + 1, 1, 4, 3, '6')
        box(f, x + 2, 2, 2, 1, 'g')
      }
    }
  }

  // ---- 门、门楣与墙檐 ----
  box(112, 1, 0, 14, 13, 'k')
  stamp(112, 2, 0, `gggggggggggg
                    hohoohhohoho
                    hohoohhohoho
                    hnooonnooonh
                    wggggggggggg
                    hnoGoohooonh
                    hnowonnoWonh
                    hnoGoonoGonh
                    hnooonnooonh
                    gggggggggggo
                    hnononononnh
                    oooooooooooo`)
  stamp(113, 1, 0, `gg..........gg
                    hgo........ogh
                    ogo........ogo
                    ooG........Goo
                    oho........oho
                    ogo........ogo
                    oho........oho
                    ooo........ooo
                    oho........oho
                    gh..........hg
                    oo..........oo`)
  for (const f of [116, 117]) {
    for (const y of [0, 10]) {
      box(f, 5, y, 6, 3, 'k')
      box(f, 6, y, 4, 2, 'o')
      box(f, 6, y, 3, 1, 'g')
    }
  }
  box(116, 6, 1, 4, 11, 'n')
  box(116, 7, 1, 2, 11, 'h')
  stamp(116, 5, 3, 'oggggo ..go.. .WGGW. .GooG. ..ho.. oggggo')
  stamp(117, 2, 0, 'gggo hhoo')
  for (const first of [192, 208, 212]) {
    for (let i = 0; i < 4; i++) {
      const f = first + i
      const x = i & 2 ? 2 : 0, width = 16 - x - (i & 1 ? 2 : 0)
      box(f, 0, 14, 16, 2, '0')
      box(f, x, 12, width, 1, '7')
      box(f, x, 13, width, 1, '5')
      dot(f, 7, 12, '4')
      if (i & 1) box(f, 14, 13, 2, 3, '2')
      if (i & 2) box(f, 0, 13, 2, 3, '2')
      if (first !== 192) stamp(f, 5, 11, first === 212 ? 'nohhon oggggo' : '.o..o. hh..hh')
    }
  }
  stamp(224, 1, 13, '.ohhhgggghhho. ggggGGWWGGgggg ohooonnnnoooho')
  stamp(225, 1, 13, '.oh........ho. ggg........ggg oho........oho')
  stamp(227, 5, 9, '.onnno .ogogo .oWoGo .oGoGo .ohhho .ohhho .onnno')
  return tiles
}

export const landscapes = Object.fromEntries(Object.entries(inks).map(([id, ink]) => [id, landscape(id, ink)]))
