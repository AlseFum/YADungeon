import { cards, lastDepth, markEffects } from './cards.js'
import { autoButton, autoView } from './auto.js'
import { facilities, omens } from './dungeon.js'
import { foeLore } from './foes.js'
import { stages } from './vitality.js'

const gold = '#ffda87', pale = '#b6ebd6', warning = '#ffad95'
const text = (text, color) => ({ type: 'text', text, color })
const stat = (label, value) => ({ type: 'stat', label, value })
const group = (title, children) => ({ type: 'group', title, children })
const row = (...children) => ({ type: 'row', children })
const picture = (texture, alt, size = 32) => ({ type: 'image', texture, alt, width: size, height: size })
const button = (text, props) => ({ type: 'button', text, ...props })
const open = (text, id, props) => button(text, { open: `vanitas.${id}`, props })
const choice = (text, setState, selected) => button(text, { selected, setState })
const vp = hero => `${Math.ceil(hero.vp)} / ${hero.vt}`
const condition = (hero, canRecover) => hero.vp <= 0 ? '失血' : hero.vp >= 0.8 * hero.vt ? '快速回血' : hero.vp >= 0.5 * hero.vt || canRecover ? '回血' : '未饱'

const meters = ({ queries }) => {
  const { hero } = queries.vanitas.status()
  return [
    { type: 'progress', label: `V Stage ${hero.vStage} · VP`, value: hero.vp, max: hero.vt,
      compact: true, color: hero.vp <= hero.vt / 5 ? warning : pale },
    text(`V${hero.vStage} · VP ${vp(hero)}`, hero.vp <= hero.vt / 5 ? warning : pale)
  ]
}

const stats = ({ queries }) => {
  const { hero, level, details, cost, speed, armor, depth, canRecover } = queries.vanitas.status()
  const stage = stages[hero.vStage]
  return [
    text(`${level?.name ?? '旅途中'} · ${omens[level?.omen]?.[0] ?? '无征兆'}`, gold),
    stat('HP / HT', `${hero.hp} / ${hero.maxHp}`), stat(`VP / VT · ${condition(hero, canRecover)}`, vp(hero)),
    stat(`V Stage ${hero.vStage} · ${hero.marks[hero.vStage] ?? '无刻印'}`, `攻击 ×${stage.attack}`),
    stat('物理减伤 / 攻击耗时', `${armor} / ${speed}`), stat('等待时每单位时间消耗', `${Number(cost.toFixed(2))} VP`),
    details.length ? text(details.join(' · '), warning) : null,
    text(depth < lastDepth ? `前往第 ${lastDepth} 层，击败「世界」。` : level?.unlocked ? '从出口登上末班车。' : '击败「世界」打开车门。'),
    row(open('旅途手记', 'guide'), open('炼金谱', 'workshop'), open('塔罗牌谱', 'deck'))
  ]
}

const journal = ({ queries }) => {
  const { hero, level } = queries.vanitas.status()
  return [
    group(`征兆 · ${omens[level?.omen]?.[0] ?? '无'}`, [text(omens[level?.omen]?.[1] ?? '一切如常。')]),
    hero.calls.length ? stat('接听电话', `${hero.calls.length} 次`) : null,
    stat('采血 / 炼金', `${hero.samples} / ${hero.brews}`),
    hero.wishes.length ? group('许过的愿', hero.wishes.map(w => text(w))) : null,
    open('本局成就', 'achievements')
  ]
}

const engravings = ({ queries }) => {
  const { hero } = queries.vanitas.status()
  return [
    text('VP 到九成后再进食会升一阶，最多 V6。满溢出来的部分才把刻印写进新的一阶。'),
    text('想给某一阶留印，就在九成以下吃。换阶后旧印休眠，回到该阶即生效。'),
    ...stages.map((s, i) => {
      const mark = hero.marks[i]
      return group(`${i === hero.vStage ? '当前 · ' : ''}V${i}　${mark ?? '空'}`, [
        text(`攻击 ×${s.attack}　速度 ×${s.speed}　消耗 ${s.cost} VP / 时`, i === hero.vStage ? pale : undefined),
        mark && text(markEffects[mark], gold)
      ])
    })
  ]
}

const guide = () => [
  row(picture('vanitas.traveler', '旅人', 52), text('Vanitas  /  末班车\n十一层，二十二张牌。没有经验等级。', gold)),
  group('去终点站', [
    text('点击地面行走，走向近邻的敌人即攻击。读战斗记录，留心敌人的蓄招提示。击败十一层的「世界」，再从出口登车。'),
    row(picture('vanitas.vestibule#entrance', '入口'), text('上一层'), picture('vanitas.vestibule#exit', '出口'), text('下一层'))
  ]),
  group('第一顿饭', [
    text('背包里有一枚无花果。九成以下吃，满溢的 VP 把「节食」刻在 V1；九成以上再吃，会升到下一阶。'),
    text('行动越快，经过的时间越短。高阶攻击更强，消耗也更大。VP 过半时自然回血，八成时加快。降至一成会尝试降一阶，返还两成 VT；耗尽则持续失血。')
  ]),
  group('地上有两样东西', [
    text('走到掉落物上拾取。血迹另算：站在血上或旁边点「采血」，需要一只空瓶。血和信物自动收进炼金匣。'),
    text('第一层只需找到下楼的路。第二层起才有炼金台。靠近设施会出现操作按钮，采血、炼金和使用设施都要花时间。')
  ]),
  row(picture('vanitas.sites#bench', '炼金台'), text('炼金台 · 把骨片和血做成武器与药')),
  text('敌人极少留下遗物。装备在神器栏才生效。')
]

const deck = ({ queries, state }) => {
  const { hero, visible } = queries.vanitas.status()
  const i = state.card ?? visible[0]?.arcana ?? 0
  const card = cards[i], lore = foeLore[i]
  return [
    stat('已击败的牌面', `${Object.keys(hero.defeated).length} / ${cards.length}`),
    visible.length ? row(...visible.map(e => choice(`${e.display.name} ${e.hp}/${e.maxHp}${e.cast ? ` · ${e.cast.name}` : ''}`, { card: e.arcana }, e.arcana === i))) : null,
    { type: 'optionPicker', bind: 'card', label: '牌面', value: i, steps: true,
      options: cards.map((c, value) => ({ value, label: `${c.numeral}　${c.name}` })) },
    group(`${card.numeral} · ${card.name}　击败 ${hero.defeated[i] ?? 0} 次`, [
      row(picture(`vanitas.arcana#${i}`, '正位', 44), text('正位', pale)), text(lore.upright),
      row(picture(`vanitas.arcana#${i + 22}`, '逆位', 44), text('逆位', warning)), text(lore.reversed)
    ]),
    row(picture(`vanitas.things#token${i}`, card.token), text(`信物 · ${card.token}`)),
    text(`肉块 +${card.vp} VP。刻印「${card.mark}」：${card.effect}`),
    text(`遗物「${card.relic}」：${card.rule}`, gold)
  ]
}

const workshop = ({ queries, state }) => {
  const { atBench, rows, known } = queries.vAlchemy
  const near = atBench(), list = rows(state.source), category = state.category ?? 'ready'
  const matches = {
    ready: r => r.ready, gear: r => r.output.occupies, supplies: r => !r.output.occupies
  }
  const subset = list.filter(matches[category])
  const entry = subset.find(r => r.id === state.recipe) ?? subset[0]
  const input = entry?.inputs.find(i => i.options.length > 0)
  const pick = (id, label) => choice(label, { category: id, recipe: null, source: null }, category === id)
  return [
    row(picture('vanitas.sites#bench', '炼金台', 42), text(near ? '每次合成消耗一次行动。血用完返还原容器。' : '仅供查阅。站到炼金台旁才能合成。', near ? pale : warning)),
    row(pick('ready', `可炼 ${list.filter(r => r.ready).length}`), pick('supplies', '补给'), pick('gear', '装备')),
    entry ? [
      { type: 'select', label: '配方', value: entry.id, onChange: id => Object.assign(state, { recipe: id, source: null }),
        options: subset.map(r => ({ id: r.id, label: `${r.ready ? '可炼 · ' : ''}${r.name}` })) },
      group(`${entry.name} ×${entry.amount}`, [
        row(picture(entry.output.display.texture, entry.name, 44), text(known().includes(entry.id) ? '本局已炼成' : '尚未炼成', gold)),
        text(entry.output.desc), entry.fate ? fateText(entry.fate) : null,
        ...entry.inputs.map(i => row(picture(i.ref.display.texture, i.name), text(`${i.name}　持有 ${i.have} / 需 ${i.quantity}`, i.have >= i.quantity ? pale : warning))),
        input ? { type: 'select', label: '使用', value: input.pick.id, options: input.options, onChange: value => { state.source = value } } : null,
        button(near ? `炼制${entry.name}` : '不在炼金台旁', { disabled: !entry.ready || !near, primary: true,
          command: { type: 'vBrew', recipeId: entry.id, choice: entry.pick?.id } })
      ])
    ] : text('暂时没有备齐素材的配方。切换到其他分类查看所需材料。'),
    stat('已炼成的配方', `${known().length} / ${list.length}`)
  ]
}

const fateText = fate => fate === 'curse'
  ? text('咒缚 · 攻击或护甲 +3，装备后不能卸下，需用白蜡烛解咒。', warning)
  : text('祝福 · 攻击或护甲 +1。', pale)

const detail = ({ props: { item }, queries }) => {
  if (item.vp) {
    const { hero } = queries.vanitas.status()
    const { amount, imprint, rising } = queries.vanitas.food(item)
    const stage = rising ? hero.vStage + 1 : hero.vStage
    const old = hero.marks[stage]
    return [text(`食用：+${amount} VP，至多 ${hero.vt}。`),
      rising ? text(`VP 已过九成，吃下后升到 V${stage}。`, gold) : null,
      imprint
      ? text(`将刻入 V${stage} · ${imprint}${old ? `，覆盖「${old}」` : ''}。`, old && old !== imprint ? warning : pale)
      : text(hero.frugal ? '你的愿望阻止了新刻印。' : '本次不会改变刻印。')]
  }
  if (item.cursed || item.blessed) return fateText(item.cursed ? 'curse' : 'bless')
  if (item.ingredient || item.blood != null) return open('查阅炼金谱', 'workshop')
  if (item.relic != null) return text('占用神器栏。只有装备中的遗物生效。', gold)
  return null
}

const siteView = ({ queries, props, state }) => {
  const site = props.site, data = queries.vSites.describe(site)
  if (!data) return text('已离开设施。')
  const current = data.offers.find(o => o.id === state.confirm)
  const action = offer => ({ command: { type: 'vVisit', site, offer } })
  return [
    row(picture(`vanitas.sites#${site}`, facilities[site], 44), text(facilities[site], gold)), text(data.intro),
    current ? group('此选择不能撤回', [text(current.text, warning), row(button('确认', action(current.id)), button('我再想想', { setState: { confirm: null } }))])
      : data.offers.map(o => [button(o.text, { disabled: !!o.reason, ...(site === 'well' ? { setState: { confirm: o.id } } : action(o.id)) }), o.reason && text(o.reason)]),
    button('离开', { close: true })
  ]
}

const collect = ({ queries, state }) => {
  const { stains, vessels } = queries.vBlood
  const containers = vessels(), samples = stains()
  const vessel = containers.find(item => item.id === state.vessel) ?? containers[0]
  if (!samples.length) return [text('这里的血迹已被收集。'), button('离开', { close: true })]
  return [
    text('每个容器贮存一份血，用于炼金。未采的血会留在地上。'),
    vessel ? { type: 'select', label: '空容器', value: vessel.id, options: containers.map(v => ({ id: v.id, label: `${v.display.name} ×${v.quantity ?? 1}` })), onChange: v => { state.vessel = v } }
      : text('没有空瓶。空瓶只能在地牢里捡到。', warning),
    ...samples.map(({ arcana, pos }) => button(`采集${cards[arcana].name}之血`, {
      disabled: !vessel, command: { type: 'vCollect', pos, arcana, vesselId: vessel?.id }
    }))
  ]
}

const achievements = ({ achievements }) => achievements.map(row => stat(row.name, row.unlocked ? '已达成' : `${row.progress} / ${row.target}`))

export const ui = {
  views: {
    auto: autoView,
    guide: { title: '旅途手记', render: guide }, deck: { title: '塔罗牌谱', render: deck },
    workshop: { title: '炼金谱', render: workshop }, collect: { title: '采血', render: collect },
    site: { title: '旧设施', render: siteView }, achievements: { title: '本局成就', render: achievements }
  },
  slots: {
    'title.menu': [{ id: 'manual', render: () => open('Vanitas · 旅途手记', 'guide') }],
    'pause.menu': [{ id: 'book', render: () => row(open('旅途手记', 'guide'), open('本局成就', 'achievements')) }],
    'hud.meters': [{ id: 'vp', render: meters }],
    'hero.stats': [{ id: 'status', render: stats }],
    'hero.tabs': [
      { id: 'marks', title: '刻印', render: engravings }, { id: 'journal', title: '旅途', render: journal },
      { id: 'cards', title: '牌谱', render: deck }
    ],
    'item.detail': [{ id: 'notes', render: detail }],
    'play.actions': [
      { id: 'assist', render: autoButton },
      { id: 'sites', render: ({ queries }) => queries.vSites.nearby().map(({ type, name }) =>
        type === 'bench' ? open(name, 'workshop') : open(name, 'site', { site: type })) },
      { id: 'sample', visible: ({ queries }) => !!queries.vBlood.stains().length, render: () => open('采血', 'collect') },
      { id: 'foe', visible: ({ queries }) => !!queries.vanitas.status().visible.length, render: ({ queries }) => {
        const foes = queries.vanitas.status().visible
        const cast = foes.find(e => e.cast)
        return open(cast ? `蓄势 · ${cast.cast.name}` : `牌谱 · ${foes[0].display.name}`, 'deck')
      } }
    ]
  }
}
