// 十层地牢的商人：第 6 层商店房的店主，靠近后弹出货单，金币足够时买入。
import { arctsOf, removeFromBag } from '../../engine/api/content.js'
import { give, removeItem } from '../../engine/arct/index.js'

const POTIONS = [
  'item.potion', 'item.antidote', 'item.ward-draught', 'item.strength-potion',
  'item.experience-potion', 'item.purity-potion', 'item.frost-potion', 'item.liquid-flame',
  'item.toxic-gas', 'item.paralytic-gas'
]
const SCROLLS = [
  'item.scroll-upgrade', 'item.scroll-remove-curse', 'item.scroll-mapping',
  'item.scroll-teleport', 'item.scroll-recharge'
]
const FOODS = ['item.ration', 'item.small-ration', 'item.pasty', 'item.berries']
const GEAR = [
  'item.dagger', 'item.spear', 'item.handaxe', 'item.mace', 'item.longsword', 'item.battleaxe',
  'item.warhammer', 'item.greatsword', 'item.sword', 'item.armor',
  'item.cloth-armor', 'item.leather-armor', 'item.mail-armor', 'item.scale-armor', 'item.plate-armor'
]
const WANDS = [
  'item.magic-missile-wand', 'item.slowness-wand', 'item.fireblast-wand',
  'item.frost-wand', 'item.lightning-wand', 'item.warding-wand',
  'item.disintegration-wand', 'item.corrosion-wand', 'item.prismatic-wand',
  'item.blast-wave-wand', 'item.regrowth-wand'
]
const RINGS = [
  'item.ring-might', 'item.ring-accuracy', 'item.ring-evasion', 'item.ring-tenacity',
  'item.ring-elements', 'item.ring-energy', 'item.ring-force', 'item.ring-wealth', 'item.ring-arcana'
]
const BAGS = [
  'item.velvet-pouch', 'item.scroll-holder', 'item.potion-bandolier', 'item.magical-holster'
]

const candidates = (depth) => {
  const list = [...FOODS, ...POTIONS, ...SCROLLS]
  list.push(...GEAR.slice(0, depth >= 8 ? GEAR.length : Math.min(GEAR.length, 8)))
  if (depth >= 6) list.push(...WANDS, ...RINGS, ...BAGS)
  return list
}

const priceOf = (arct, depth) => Math.max(8, Math.round((arct.value ?? 10) * (1.4 + depth * 0.08)))

// rng 采用生成期 ctx.stream，同一层同一随机序列下货单可复现。
export function makeShopGoods(arcts, depth, rng) {
  const pool = candidates(depth).filter(kind => arcts?.[kind])
  const goods = []
  const count = Math.min(8, pool.length)
  const shuffled = [...pool]
  rng.shuffle(shuffled)
  for (const kind of shuffled.slice(0, count)) {
    const arct = arcts[kind]
    goods.push({ kind, price: priceOf(arct, depth), sold: false })
  }
  // 商店至少展示一个专用背包，不然玩家很难在十层里凑齐这套容器。
  // 放在基础补给之前补，避免货单已经凑满 10 件时挤掉背包。
  if (!goods.some(row => BAGS.includes(row.kind))) {
    const available = BAGS.filter(kind => arcts?.[kind])
    if (available.length) {
      const kind = rng.oneOf(available)
      goods.push({ kind, price: priceOf(arcts[kind], depth), sold: false })
    }
  }
  // 药水、口粮和炸弹是基础补给，尽量占据货单。
  for (const kind of ['item.potion', 'item.ration', 'item.bomb']) {
    if (!arcts?.[kind] || goods.length >= 10) continue
    if (!goods.some(row => row.kind === kind)) goods.push({ kind, price: priceOf(arcts[kind], depth), sold: false })
  }
  return goods
}

export const shopkeeper = {
  maxHp: 1, min: 0, max: 0, attackSkill: 0, defenseSkill: 1000, damageReduction: 0, xp: 0,
  hostile: false, traits: ['npc', 'immovable'], display: { texture: 'original.shopkeeper', name: '店主', glyph: '@', color: '#e8c84a' },
  may_act: () => false,
  chooseAction: () => null,
  performAction: () => false,
  async on_bump(shop, world, { actor }) {
    const runtime = world.runtime
    const hero = actor
    if (!runtime?.ui?.modal) return
    const goods = shop.goods ?? []
    const view = goods.length ? 'original.shop' : null
    if (!view) {
      runtime.log?.('店主摊了摊手：今天没有货。')
      return
    }
    const sell = (hero?.belongings?.backpack ?? [])
      .map(id => world.items?.[id])
      // 有东西的背包不能直接卖掉，否则里面的物品会一起变成孤儿；先取空。
      .filter(item => item && item.pickable !== false && (item.value ?? 0) > 0 && !item.contents?.length)
      .map(item => ({ id: item.id, name: item.display?.name ?? item.kind, price: (item.value ?? 0) * (item.quantity ?? 1) }))
    const answer = await runtime.ui.modal({
      view,
      props: {
        shopName: shop.display?.name ?? '店主',
        goods: goods.map(row => {
          const arct = arctsOf(world)?.[row.kind]
          return { ...row, name: arct?.display?.name ?? row.kind, desc: arct?.desc ?? '' }
        }),
        sell,
        gold: world.gold ?? 0
      }
    })
    if (!answer?.ok) {
      runtime.log?.('你离开了货摊。')
      return
    }
    if (typeof answer.value === 'string' && answer.value.startsWith('sell:')) {
      const id = Number(answer.value.slice(5))
      const item = world.items?.[id]
      if (!item || !(hero?.belongings?.backpack ?? []).includes(id)) {
        runtime.log?.('那件物品已经不在背包里了。')
        return
      }
      const price = (item.value ?? 0) * (item.quantity ?? 1)
      if (price <= 0) return
      removeFromBag(world, hero, item)
      removeItem(world, item)
      world.gold = (world.gold ?? 0) + price
      runtime.log?.(`你卖出了${item.display?.name ?? item.kind}，得到 ${price} 枚金币。`)
      return
    }
    const row = goods[answer.value]
    if (!row || row.sold) {
      runtime.log?.('这件商品已经卖掉了。')
      return
    }
    if ((world.gold ?? 0) < row.price) {
      runtime.log?.('金币不够。')
      return
    }
    const arct = arctsOf(world)?.[row.kind]
    if (!arct) {
      runtime.log?.('这件商品已经不在供货表里了。')
      return
    }
    world.gold -= row.price
    if (!give(world, hero, arct)) {
      world.gold += row.price
      runtime.log?.('背包放不下了。')
      return
    }
    row.sold = true
    runtime.log?.(`你花了 ${row.price} 枚金币买下${arct.display?.name ?? row.kind}。`)
  }
}

export const shopViews = {
  shop: {
    title: '商店',
    render: ({ props }) => {
      const goods = props.goods ?? []
      const gold = props.gold ?? 0
      return [
        { type: 'text', text: `${props.shopName ?? '店主'}的货摊 · 你有 ${gold} 枚金币` },
        {
          type: 'list',
          items: goods,
          renderItem: (row, index) => ({
            type: 'button',
            text: row.sold ? `${row.name} · 已售出` : `${row.name} · ${row.price} 金币`,
            disabled: row.sold || row.price > gold,
            submit: index
          })
        },
        { type: 'text', text: '背包里可以卖出的东西：' },
        {
          type: 'list',
          items: props.sell ?? [],
          renderItem: row => ({
            type: 'button',
            text: `卖出 ${row.name} · ${row.price} 金币`,
            submit: `sell:${row.id}`
          })
        },
        !(props.sell ?? []).length ? { type: 'text', text: '背包里没有可以卖出的东西。' } : null,
        { type: 'button', text: '离开货摊', cancel: true }
      ]
    }
  }
}
