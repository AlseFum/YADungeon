import { equip, give } from '../../engine/api/content.js'
import { cards, markEffects } from './cards.js'
import { kind, setFate, spec, worn } from './inventory.js'
import { eat, heal } from './vitality.js'

// 同一种食物的说明、背包预览和实际效果均取自同一张表。
const food = (vp, mark = null, meat = false) => ({
  vp, mark, meat, traits: ['food'], action: 'eat', on_eat: eat, stackable: 30,
  desc: `恢复 ${vp} VP。` + (mark ? `超过 VT 时刻下「${mark}」：${markEffects[mark]}` : '不会覆盖刻印。')
})
const gear = (slot, desc, fields) => ({ occupies: [slot], desc, ...fields })
const weapon = (min, max, desc) => gear('weapon', desc, { min, max })
const usable = (desc, apply, check = () => null) => ({
  desc, usage: ['use'], action: 'use', stackable: 20,
  canUse: (item, world, { char }) => check(world, char),
  on_use(item, world, { char }) {
    if (check(world, char)) return false
    apply(world, char)
    return true
  }
})

export const supplies = ['apple', 'bread', 'fig', 'salve', 'bottle', 'bone']
export const equipment = ['hollow', 'bloodBlade', 'silver', 'coat', 'mail', 'signet', 'ring', 'lamp']

export const declareItems = arcts => {
  arcts.declare('heap', 'heap', {})
  const add = (key, name, icon, fields) => {
    const category = fields.relic != null ? '遗物'
      : fields.vessel ? '容器' : fields.blood != null ? '血液' : fields.ingredient ? '素材' : null
    arcts.declare('item', kind(key), {
      key, display: { name, category, texture: `vanitas.things#${icon}`, glyph: '*', unicode: '◆', color: '#ebc88d' }, ...fields
    })
  }
  const material = (key, name, icon, desc) => add(key, name, icon, { desc, ingredient: true, stackable: 60 })
  material('bone', '骨片', 'bone', '边缘光滑，像旧琴的白键。可以制成武器、护具或磨成粉。')
  add('bottle', '空瓶', 'bottle', { vessel: true, stackable: 20, desc: '血迹旁选择「采血」。一瓶一份，炼金后返还原瓶。' })
  add('case', '炼金匣', 'case', { desc: '收纳素材、容器与血液。炼金时直接取用。', bag: {
    capacity: 48, accepts: item => !!(item.ingredient || item.vessel || item.blood != null)
  } })
  add('apple', '苹果', 'apple', food(14))
  add('bread', '硬面包', 'bread', food(18))
  add('fig', '无花果', 'fig', food(21, '节食'))
  add('salve', '回复药', 'salve', usable('恢复 16 HP。', (world, hero) => {
    heal(hero, 16)
    world.runtime.log('伤口合拢了。')
  }, (_, hero) => hero.hp >= hero.maxHp ? 'HP 已满' : null))
  add('oil', '灯油', 'oil', usable('驱散失明与迟缓。接下来 10 单位时间内，行动耗时减少四分之一。', (world, hero) => {
    hero.blindUntil = hero.slowUntil = 0
    hero.swiftUntil = world.now + 10
    world.runtime.log('灯芯又亮了起来。')
  }))
  add('wine', '苦酒', 'wine', usable('接下来 12 单位时间内攻击 +4。', (world, hero) => {
    hero.furyUntil = world.now + 12
    world.runtime.log('酒比记忆里更苦。')
  }))
  add('candle', '骨灰蜡烛', 'candle', usable('点燃时洗去所有已装备物品的咒缚。', world => {
    for (const item of bound(world)) setFate(item, null)
    world.runtime.log('火光中，手指终于松开。')
  }, world => !bound(world).length ? '身上没有咒缚的装备' : null))
  add('sold', '售罄', 'ticket', usable('一块沾着灰的木牌。背面写着「凭此兑付一次明天」。永久增加 5 VT。', (world, hero) => {
    hero.vt += 5
    world.runtime.log('明天如期到来。VT +5。')
  }))

  add('rust', '一把旧剑', 'rust', weapon(5, 8, '剑脊刻过名字。也许「死神」还记得。'))
  add('boneSword', '骨剑', 'boneSword', weapon(7, 11, '三块琴键，正好拼成一把剑。'))
  add('hollow', '缺口的圣剑', 'hollow', weapon(7, 10, '在 V0 / V1 / V2 时，攻击分别 +5 / +3 / +1。'))
  add('bloodBlade', '血刃', 'bloodBlade', weapon(8, 12, '每次命中恢复 1 HP。'))
  add('silver', '白银长枪', 'silver', weapon(10, 15, '对逆位的敌人攻击 +6。'))
  add('coat', '旅人的外套', 'coat', gear('body', '口袋里剩下半张旧车票。', { armor: 1 }))
  add('mail', '夜班人的锁甲', 'mail', gear('body', '许多把没人来领的钥匙，熔铸成环。', { armor: 3 }))
  add('lamp', '旧提灯', 'lamp', gear('misc', '视野扩大 2 格。', { light: 2 }))
  add('ring', '素戒', 'ring', gear('ring', 'VP 自然消耗减少两成。', { frugal: true }))
  add('signet', '印戒', 'signet', gear('ring', '攻击 +2。'))

  for (const [i, c] of cards.entries()) {
    add(`meat.${i}`, `${c.name}的肉`, 'meat', food(c.vp, c.mark, true))
    add(`blood.${i}`, `${c.name}之血`, 'blood', {
      stackable: 20, blood: i, returns: 'bottle', desc: '炼金素材。用于合成回复药、苦酒、血刃或白银长枪。'
    })
    add(`token.${i}`, c.token, `token${i}`, { token: i, ingredient: true, stackable: 30, desc: `${c.numeral} · ${c.name}的信物。可用于炼金。` })
    add(`relic.${i}`, c.relic, 'relic', gear('artifact', `遗物 · ${c.name}。${c.rule}`, { relic: i }))
  }
}

export const bound = world => ['weapon', 'body'].map(slot => worn(world, slot)).filter(item => item?.cursed)

export const startBag = (world, hero) => {
  const put = (key, quantity = 1) => give(world, hero, spec(world, key), { quantity })
  put('case')
  equip(world, hero, put('rust'))
  for (const key of ['bottle', 'salve', 'bread', 'fig', 'bone', 'bone', 'meat.0']) put(key)
  const keepsake = world.options['vanitas.keepsake']
  if (keepsake === 'coat') equip(world, hero, put('coat'))
  else if (keepsake === 'lamp') equip(world, hero, put('lamp'))
  else {
    put('bottle')
    put('bone')
    put('meat.1')
  }
}
