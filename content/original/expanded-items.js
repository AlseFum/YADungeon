// 十层扩展物品：武器、护甲、戒指、药剂、卷轴、食物和两根法杖。
// 只声明物品与选择弹窗；戒指效果、属性重算和掉落接线由 original 入口与 survival 负责。
import {
  $id, TYPE, neighbours, placeEntity, applyDamage, T, walkable, passable
} from '../../engine/api/content.js'
import { ray } from '../../engine/world/map/index.js'
import {
  burnTerrain, cellTarget, clearStatus, extinguishFire, ignite, raiseStatus, seedGas
} from './actions.js'
import { label } from '../../engine/arct/display.js'
import { isBagItem } from '../../engine/arct/index.js'
import { generalRng } from '../../engine/runtime/rng.js'
import { ensureHero, gainExperience, xpForLevel } from './survival.js'

export const UPGRADE_PICKER_VIEW = 'original.upgradePicker'

const SATIETY_MAX = 300
const SATIETY_START = 240
const CHARGE_RESET = 4
const NEGATIVE_STATUSES = ['status.poison', 'status.slow', 'status.stun', 'status.blind', 'status.terror']

// ---------------------------------------------------------------- 辅助

// 选中格及其 3×3 邻域里的活物。skipId 用来排除施法者自己。
const charsAround = (world, pos, skipId = null) => {
  const map = world.curLevel
  return [pos, ...neighbours(map, pos, true)]
    .map(cell => $id(world, map.entities[cell]))
    .filter(char => char?.category === 'char' && char.hp > 0 && char.id !== skipId)
}

// 背包与已装备槽里的所有物品 id，背包项在前。
const holdingsOf = (hero, world) => {
  const belongings = hero?.belongings
  if (!belongings) return []
  const ids = [...(belongings.backpack ?? [])]
  for (const id of [...ids]) {
    const container = world?.items?.[id]
    if (!isBagItem(container)) continue
    for (const inner of container.contents ?? []) {
      if (!ids.includes(inner)) ids.push(inner)
    }
  }
  for (const [slot, id] of Object.entries(belongings)) {
    if (slot === 'backpack' || !Number.isInteger(id) || ids.includes(id)) continue
    ids.push(id)
  }
  return ids
}

const isRing = item => item?.fits?.includes('ring') || item?.kind?.startsWith('item.ring-')

const restoreFood = (world, char, satiety, hp) => {
  world.satiety = Math.min(SATIETY_MAX, (world.satiety ?? SATIETY_START) + satiety)
  if (char && Number.isFinite(char.hp)) char.hp = Math.min(char.maxHp ?? char.hp, char.hp + hp)
}

// 装备（武器 / 护甲 / 戒指）都能被升级卷轴强化；戒指额外显式标记 upgradeable。
export const isUpgradableItem = item => {
  if (!item) return false
  if (item.upgradeable === true) return true
  if (item.upgradeable === false) return false
  return !!(item.occupies?.length || item.fits?.length)
}

const upgradeHeldItem = (world, char, item) => {
  item.level = (item.level ?? 0) + 1
  world.runtime?.log?.(`${label(item)} 被强化到了 +${item.level}。`)
  if (isRing(item)) ensureHero(world, char)
  return true
}

// 无 UI 宿主（app.modal 缺失）时直接挑第一件，保证无头局也能用。
const askUpgradeTarget = async (world, choices) => {
  if (!choices.length) return null
  const runtime = world.runtime
  if (typeof runtime?.app?.modal !== 'function') return choices[0].id
  const request = { view: UPGRADE_PICKER_VIEW, props: { items: choices } }
  const answer = typeof runtime?.ui?.modal === 'function'
    ? await runtime.ui.modal(request)
    : await runtime.app.modal(request)
  if (!answer?.ok) return null
  return choices.some(choice => choice.id === answer.value) ? answer.value : null
}

// ---------------------------------------------------------------- 工厂

function weapon(name, min, max, str, value, desc, glyph, unicode, color, texture) {
  return {
    min, max, str, value, occupies: ['weapon'], upgradeable: true, stackable: false,
    display: { texture, name, glyph, unicode, color },
    desc
  }
}

function armor(name, armor, str, value, desc, unicode, color, texture) {
  return {
    armor, str, value, occupies: ['body'], upgradeable: true, stackable: false,
    display: { texture, name, glyph: '[', unicode, color },
    desc
  }
}

function ring(name, field, amount, desc, color, texture) {
  return {
    [field]: amount, value: 60, fits: ['ring'], upgradeable: true, stackable: false,
    display: { texture, name, glyph: '=', unicode: '💍', color },
    desc
  }
}

const BAG_POTION_KINDS = new Set([
  'item.potion', 'item.antidote', 'item.ward-draught', 'item.fire-dew', 'item.cold-dew', 'item.purge-dew',
  'item.strength-potion', 'item.experience-potion', 'item.purity-potion', 'item.frost-potion',
  'item.liquid-flame', 'item.toxic-gas', 'item.paralytic-gas'
])
const bagWand = item => item?.kind === 'item.stun-staff' || item?.kind?.endsWith('-wand')

function bagItem(name, texture, accepts, desc, color) {
  return {
    value: 45, stackable: false,
    bag: { capacity: 19, accepts },
    display: { texture, name, glyph: ')', unicode: '👝', color },
    desc
  }
}

function potion(name, value, desc, color, texture, stackable = 3) {
  return {
    usage: ['use'], action: 'use', consumable: true, stackable, value,
    display: { texture, name, glyph: '!', unicode: '🧪', color },
    desc
  }
}

function scroll(name, value, stackable, desc, texture, color = '#e8d8a8') {
  return {
    usage: ['use'], action: 'use', consumable: true, stackable, value,
    display: { texture, name, glyph: '?', unicode: '📜', color },
    desc
  }
}

function food(name, satiety, hp, value, stackable, display, desc) {
  return {
    usage: ['eat'], action: 'eat', consumable: true, stackable, value,
    traits: ['flammable', 'food'],
    display: { ...display, name },
    desc,
    on_eat(item, world, { char }) {
      restoreFood(world, char, satiety, hp)
      world.runtime?.log?.(`吃下了${name}。`)
      return true
    }
  }
}

function wand(name, frame, color, desc, effect) {
  return {
    usage: ['use'], action: 'use', consumable: false, charges: 3, maxCharges: 3, value: 45,
    display: {
      name, glyph: '|', unicode: '🪄', color,
      texture: ({ item }) => item?.charges === 0 ? 'original.items#spent' : `original.wands#${frame}`
    },
    projectile: { color },
    desc: item => `${desc} 剩余 ${item.charges} 发。`,
    canUse: item => (item.charges ?? 0) > 0 ? undefined : '法杖能量耗尽',
    async on_use(item, world, { char, targetCell }) {
      if (!(item.charges > 0)) return false
      const pos = await cellTarget(world, char, targetCell, `${name}射向哪一格？`)
      if (!Number.isInteger(pos)) return false
      const targets = charsAround(world, pos, char?.id)
      if (!targets.length) {
        world.runtime?.log?.(`${name}没有找到目标。`)
        return false
      }
      item.charges--
      effect(world, char, targets)
      world.runtime?.log?.(`${name}释放魔力（还剩 ${item.charges} 发）`)
      return true
    }
  }
}

const magicMissile = (world, char, targets) => {
  for (const target of targets) applyDamage(world, target, 3, { source: char, type: TYPE.MAGIC })
  world.runtime?.log?.(`魔弹炸开，${targets.length} 个目标被击中。`)
}

const slowPulse = (world, char, targets) => {
  for (const target of targets) raiseStatus(world, target, 'status.slow', { ttl: 8 })
  world.runtime?.log?.(`迟缓的魔力缠住了 ${targets.length} 个目标。`)
}

function wandWith(name, frame, color, desc, cast, value = 55) {
  return {
    usage: ['use'], action: 'use', consumable: false, charges: 3, maxCharges: 3, value,
    display: {
      name, glyph: '|', unicode: '🪄', color,
      texture: ({ item }) => item?.charges === 0 ? 'original.items#spent' : `original.wands#${frame}`
    },
    projectile: { color },
    desc: item => `${desc} 剩余 ${item.charges} 发。`,
    canUse: item => (item.charges ?? 0) > 0 ? undefined : '法杖能量耗尽',
    async on_use(item, world, { char, targetCell }) {
      if (!(item.charges > 0)) return false
      const pos = await cellTarget(world, char, targetCell, `${name}射向哪一格？`)
      if (!Number.isInteger(pos)) return false
      if (!cast(world, char, pos)) return false
      item.charges--
      world.runtime?.log?.(`${name}释放魔力（还剩 ${item.charges} 发）`)
      return true
    }
  }
}

const pushAway = (world, char, target) => {
  const map = world.curLevel
  const width = map.width
  const dx = Math.sign((target.pos % width) - (char.pos % width))
  const dy = Math.sign(Math.floor(target.pos / width) - Math.floor(char.pos / width))
  if (!dx && !dy) return false
  let moved = false
  for (let step = 0; step < 2; step++) {
    const x = (target.pos % width) + dx
    const y = Math.floor(target.pos / width) + dy
    const next = y * width + x
    if (x < 0 || y < 0 || x >= width || y >= map.height || !walkable(world, next)) break
    moved = placeEntity(world, target, next) || moved
  }
  return moved
}

const disintegrationCast = (world, char, pos) => {
  const path = ray(world.curLevel, char.pos, pos)
  let hits = 0
  for (const cell of path) {
    if (!passable(world.curLevel, cell)) break
    const target = $id(world, world.curLevel.entities?.[cell])
    if (!target || target.id === char?.id || target.category !== 'char' || target.hp <= 0) continue
    applyDamage(world, target, 5, { source: char, type: TYPE.MAGIC })
    hits++
  }
  if (!hits) return false
  world.runtime?.log?.(`解离光束贯穿了 ${hits} 个目标。`)
  return true
}

const corrosionCast = (world, char, pos) => {
  seedGas(world, pos, 'blob.miasma', 12)
  const targets = charsAround(world, pos, char?.id)
  for (const target of targets) raiseStatus(world, target, 'status.poison', { ttl: 3 })
  world.runtime?.log?.('腐蚀的酸雾在落点弥漫开来。')
  return true
}

const prismaticCast = (world, char, pos) => {
  const targets = charsAround(world, pos, char?.id)
  if (!targets.length) return false
  for (const target of targets) {
    applyDamage(world, target, 2, { source: char, type: TYPE.MAGIC })
    raiseStatus(world, target, 'status.blind', { ttl: 8 })
  }
  world.runtime?.log?.(`棱光闪过，${targets.length} 个目标被晃得睁不开眼。`)
  return true
}

const blastWaveCast = (world, char, pos) => {
  const targets = charsAround(world, pos, char?.id)
  if (!targets.length) return false
  for (const target of targets) {
    pushAway(world, char, target)
    applyDamage(world, target, 2, { source: char, type: TYPE.MAGIC })
    raiseStatus(world, target, 'status.stun', { layers: 1 })
  }
  world.runtime?.log?.(`冲击波把 ${targets.length} 个目标掀开。`)
  return true
}

const regrowthCast = (world, char, pos) => {
  const map = world.curLevel
  let grown = 0
  for (const cell of [pos, ...neighbours(map, pos, true)]) {
    if (!passable(map, cell)) continue
    if (![T.EMPTY, T.GRASS, T.WORN_GRASS].includes(map.grid[cell])) continue
    map.grid[cell] = T.TALL_GRASS
    grown++
  }
  if (!grown) return false
  world.runtime?.log?.(`生长法杖催出一片高草，覆盖了 ${grown} 格。`)
  return true
}

// ---------------------------------------------------------------- 物品表

export const EXPANDED_ITEMS = {
  // ---------------------------------------------------------------- 武器
  'item.dagger': weapon('匕首', 2, 5, 9, 25, '轻巧的匕首，出手快，适合贴身使用。', '/', '🗡', '#d8d8d8', 'original.items#dagger'),
  'item.spear': weapon('长矛', 2, 7, 10, 35, '长杆尖刃，可以隔着半身距离刺击。', '/', '🔱', '#c8b890', 'original.items#spear'),
  'item.handaxe': weapon('手斧', 3, 8, 10, 40, '单手斧，劈砍有力，也能当工具用。', '/', '🪓', '#c8a888', 'original.items#handaxe'),
  'item.mace': weapon('硬头锤', 3, 9, 11, 45, '包着铁头的硬头锤，靠重量砸开护甲。', '/', '🔨', '#b8b8b8', 'original.items#mace'),
  'item.longsword': weapon('长剑', 4, 11, 12, 55, '长剑，攻守都还趁手的制式兵器。', '/', '🗡', '#e0e0e8', 'original.items#longsword'),
  'item.battleaxe': weapon('战斧', 5, 13, 13, 60, '沉重的战斧，抡圆了能劈开盾牌。', '/', '🪓', '#d0a078', 'original.items#battleaxe'),
  'item.warhammer': weapon('战锤', 6, 15, 13, 70, '厚重的战锤，一击下去震得骨头发麻。', '/', '🔨', '#c0c0d0', 'original.items#warhammer'),
  'item.greatsword': weapon('巨剑', 7, 17, 14, 85, '需要双臂才能挥动的巨剑，威力惊人。', '/', '⚔', '#f0f0f8', 'original.items#greatsword'),

  // ---------------------------------------------------------------- 护甲
  'item.cloth-armor': armor('布甲', 1, 8, 20, '几层粗布缝成的软甲，挡不住重击，胜在轻便。', '🛡', '#b8a888', 'original.items#clothArmor'),
  'item.leather-armor': armor('皮甲', 2, 9, 35, '熟牛皮缝制的护甲，比布甲耐得住撕咬。', '🛡', '#b8906a', 'original.items#leatherArmor'),
  'item.mail-armor': armor('锁甲', 3, 10, 50, '细铁环编成的锁子甲，刀剑很难直接划开。', '🛡', '#a8b0b8', 'original.items#mailArmor'),
  'item.scale-armor': armor('鳞甲', 4, 11, 70, '铁片层层叠叠缀成的鳞甲，防护又上一截。', '🛡', '#a8a078', 'original.items#scaleArmor'),
  'item.plate-armor': armor('板甲', 5, 12, 90, '厚重的一体胸甲，只有力气够大才穿得动。', '🛡', '#d0d8e0', 'original.items#plateArmor'),

  // ---------------------------------------------------------------- 背包
  'item.velvet-pouch': bagItem('绒布袋', 'original.items#velvetPouch',
    item => item?.kind?.startsWith('item.seed-') || item?.kind === 'item.stun-stone',
    '柔软的绒布袋，能收好种子和符石。容量 19。', '#7aa6a0'),
  'item.scroll-holder': bagItem('卷轴筒', 'original.items#scrollHolder',
    item => item?.kind?.startsWith('item.scroll-'),
    '硬质卷轴筒，能收好各种卷轴，免得它们在背包里揉皱。容量 19。', '#b8906a'),
  'item.potion-bandolier': bagItem('药剂挎带', 'original.items#potionBandolier',
    item => BAG_POTION_KINDS.has(item?.kind),
    '分成小格的药剂挎带，能装下药水、露剂和饮剂。容量 19。', '#52a6a8'),
  'item.magical-holster': bagItem('魔法筒袋', 'original.items#magicalHolster',
    item => bagWand(item) || item?.kind === 'item.bomb',
    '内衬魔纹的筒袋，能装法杖和炸弹。容量 19。', '#7a74b8'),

  // ---------------------------------------------------------------- 戒指
  'item.ring-might': ring('力量之戒', 'ringStr', 1, '戴上后力量 +1；强化后每级再 +1。', '#e07a6a', 'original.items#ringMight'),
  'item.ring-accuracy': ring('精准之戒', 'ringAccuracy', 2, '戴上后命中 +2；强化后每级再 +1。', '#e8c84a', 'original.items#ringAccuracy'),
  'item.ring-evasion': ring('闪避之戒', 'ringEvasion', 2, '戴上后闪避 +2；强化后每级再 +1。', '#7ad0a0', 'original.items#ringEvasion'),
  'item.ring-tenacity': ring('坚韧之戒', 'ringTenacity', 1, '生命只剩一半时，物理减伤 +1；强化后每级再 +1。', '#b0b8c8', 'original.items#ringTenacity'),
  'item.ring-elements': ring('元素之戒', 'ringElements', 1, '受到的火焰与毒素等元素伤害减少 1；强化后每级再 +1。', '#a88ae0', 'original.items#ringElements'),
  'item.ring-energy': ring('能量之戒', 'ringEnergy', 1, '戴着时每 6 回合为背包里一根未充满的法杖恢复 1 发充能；强化后恢复更快。', '#7ad0e0', 'original.items#ringEnergy'),
  'item.ring-force': ring('武力之戒', 'ringForce', 2, '空手时获得额外徒手伤害；强化后进一步提高。', '#e0a050', 'original.items#ringForce'),
  'item.ring-wealth': ring('财富之戒', 'ringWealth', 1, '敌人更愿意掉落金币；强化后掉落更多。', '#e8d060', 'original.items#ringWealth'),
  'item.ring-arcana': ring('奥术之戒', 'ringArcana', 1, '你造成的魔法与元素伤害提高；强化后更高。', '#b080e8', 'original.items#ringArcana'),

  // ---------------------------------------------------------------- 药剂
  'item.strength-potion': {
    ...potion('力量药剂', 50, '喝下后永久提升 1 点基础力量，并重新计算戒指的力量加成。', '#e07a6a', 'original.items#strengthPotion'),
    on_use(item, world, { char }) {
      if (!char) return false
      char.baseStr ??= char.str ?? 10
      char.baseStr += 1
      ensureHero(world, char)
      world.runtime?.log?.(`力量药剂下肚，力量提升到了 ${char.str}。`)
      return true
    }
  },

  'item.experience-potion': {
    ...potion('经验药剂', 70, '喝下后获得相当于当前等级升级所需的经验。', '#e8c84a', 'original.items#experiencePotion'),
    on_use(item, world, { char }) {
      if (!char) return false
      const level = Math.max(1, Math.floor(char.level ?? 1))
      const gained = xpForLevel(level)
      world.runtime?.log?.(`喝下经验药剂，获得了 ${gained} 点经验。`)
      gainExperience(world, char, gained)
      return true
    }
  },

  'item.purity-potion': {
    ...potion('净身药剂', 25, '洗去中毒、迟缓、战栗、致盲与恐惧等负面状态。', '#c8e8d0', 'original.items#purityPotion'),
    on_use(item, world, { char }) {
      if (!char) return false
      const cleared = NEGATIVE_STATUSES.filter(kind => clearStatus(world, char, kind))
      world.runtime?.log?.(cleared.length
        ? `净身药剂洗去了 ${cleared.length} 种负面状态。`
        : '净身药剂下肚，身上清爽了些。')
      return true
    }
  },

  'item.frost-potion': {
    ...potion('冰霜药剂', 30, '泼到目标格，会熄灭周围的火，并让范围内所有生物迟缓 6 回合。', '#81eaff', 'original.items#frostPotion'),
    async on_use(item, world, { char, targetCell }) {
      const pos = await cellTarget(world, char, targetCell, '冰霜药剂泼到哪一格？')
      if (!Number.isInteger(pos)) return false
      const cleared = extinguishFire(world, pos, 1)
      const targets = charsAround(world, pos)
      for (const target of targets) raiseStatus(world, target, 'status.slow', { ttl: 6 })
      world.runtime?.log?.(targets.length
        ? `冰霜药剂泼开，${targets.length} 个身影慢了下来${cleared ? `，还浇灭了 ${cleared} 格火` : ''}。`
        : cleared ? `冰霜药剂浇灭了 ${cleared} 格火。` : '冰霜药剂溅在地上，冷气散开了。')
      return true
    }
  },

  'item.liquid-flame': {
    ...potion('烈焰药剂', 30, '泼到目标格会点燃它，并烧毁附近的木栅和高草。', '#ff8844', 'original.items#liquidFlame'),
    async on_use(item, world, { char, targetCell }) {
      const pos = await cellTarget(world, char, targetCell, '烈焰药剂泼到哪一格？')
      if (!Number.isInteger(pos)) return false
      ignite(world, pos, char?.id)
      burnTerrain(world, pos)
      world.runtime?.log?.('烈焰药剂洒下，火舌沿着地面窜了起来。')
      return true
    }
  },

  'item.toxic-gas': {
    ...potion('毒气药剂', 30, '摔碎后释放一团瘴气，会慢慢扩散并毒害里面的活物。', '#9acd6a', 'original.items#toxicGas'),
    async on_use(item, world, { char, targetCell }) {
      const pos = await cellTarget(world, char, targetCell, '毒气药剂摔到哪一格？')
      if (!Number.isInteger(pos)) return false
      if (!seedGas(world, pos, 'blob.miasma', 10)) {
        world.runtime?.log?.('毒气没能散开。')
        return false
      }
      world.runtime?.log?.('毒气药剂摔碎，瘴气漫了出来。')
      return true
    }
  },

  'item.paralytic-gas': {
    ...potion('麻痹气体药剂', 35, '摔碎后让目标格周围 3×3 内的生物迟缓并战栗。小心波及自己。', '#b8a0d8', 'original.items#paralyticGas'),
    async on_use(item, world, { char, targetCell }) {
      const pos = await cellTarget(world, char, targetCell, '麻痹气体药剂摔到哪一格？')
      if (!Number.isInteger(pos)) return false
      const targets = charsAround(world, pos)
      for (const target of targets) {
        raiseStatus(world, target, 'status.slow', { ttl: 8 })
        raiseStatus(world, target, 'status.stun', { layers: 2 })
      }
      world.runtime?.log?.(targets.length
        ? `麻痹气体散开，${targets.length} 个身影僵在了原地。`
        : '麻痹气体散开，很快消散在空气里。')
      return true
    }
  },

  // ---------------------------------------------------------------- 卷轴
  'item.scroll-upgrade': {
    ...scroll('升级卷轴', 100, 2, '让一件装备的强化等级提升一级。强化后的武器和护甲更强，戒指数值也会随等级提高。', 'original.items#scrollUpgrade'),
    async on_use(item, world, { char, targetId }) {
      if (!char) return false
      const owned = holdingsOf(char, world)
      if (Number.isInteger(targetId)) {
        if (!owned.includes(targetId)) return false
        const picked = world.items[targetId]
        if (!isUpgradableItem(picked)) return false
        return upgradeHeldItem(world, char, picked)
      }
      const targets = owned.map(id => world.items[id]).filter(isUpgradableItem)
      if (!targets.length) {
        world.runtime?.log?.('背包里没有可以强化的装备。')
        return false
      }
      const choices = targets.map(target => ({ id: target.id, label: label(target), level: target.level ?? 0 }))
      const chosenId = await askUpgradeTarget(world, choices)
      if (chosenId == null) return false
      if (!holdingsOf(char, world).includes(chosenId)) return false
      const chosen = world.items[chosenId]
      if (!isUpgradableItem(chosen)) return false
      return upgradeHeldItem(world, char, chosen)
    }
  },

  'item.scroll-remove-curse': {
    ...scroll('祛邪卷轴', 50, 3, '驱散背包和装备上所有物品的诅咒，让它们可以安全地脱下或替换。', 'original.items#scrollRemoveCurse'),
    on_use(item, world, { char }) {
      if (!char) return false
      let cleared = 0
      for (const id of holdingsOf(char, world)) {
        const held = world.items[id]
        if (!held?.cursed) continue
        delete held.cursed
        cleared++
      }
      world.runtime?.log?.(cleared
        ? `祛邪卷轴驱散了 ${cleared} 件物品上的诅咒。`
        : '没有需要祛除的诅咒，卷轴化成了灰。')
      return true
    }
  },

  'item.scroll-mapping': {
    ...scroll('魔法地图卷轴', 35, 3, '把当前楼层的全貌映在脑中，连没走到过的房间也会显示出来。', 'original.items#scrollMapping'),
    on_use(item, world) {
      const map = world.curLevel
      map.mapped.fill(true)
      map.knownTiles = map.grid.slice()
      world.runtime?.log?.('魔法地图展开，这一层的全貌浮现在脑海里。')
      return true
    }
  },

  'item.scroll-teleport': {
    ...scroll('传送卷轴', 40, 3, '把佩戴者传送到本层随机一处安全的空地。', 'original.items#scrollTeleport'),
    on_use(item, world, { char }) {
      if (!char) return false
      const map = world.curLevel
      const spots = []
      for (let pos = 0; pos < map.grid.length; pos++) {
        if (pos === char.pos || pos === map.entrance || pos === map.exit) continue
        if (map.grid[pos] === T.ENTRANCE || map.grid[pos] === T.EXIT) continue
        if (!walkable(world, pos)) continue
        if (map.plants?.[pos] || map.ground?.[pos] || map.heaps?.[pos]) continue
        spots.push(pos)
      }
      if (!spots.length) {
        world.runtime?.log?.('这里没有可以落脚的空地。')
        return false
      }
      const to = generalRng(world).oneOf(spots)
      if (!placeEntity(world, char, to)) {
        world.runtime?.log?.('传送失败，卷轴的能量散去了。')
        return false
      }
      world.runtime?.log?.('一阵眩晕过后，你出现在另一处。')
      return true
    }
  },

  'item.scroll-recharge': {
    ...scroll('充能卷轴', 60, 3, '把背包和装备里所有法杖的能量补满。', 'original.items#scrollRecharge'),
    on_use(item, world, { char }) {
      if (!char) return false
      let charged = 0
      for (const id of holdingsOf(char, world)) {
        const held = world.items[id]
        if (!held || !Number.isFinite(held.charges)) continue
        held.charges = held.maxCharges ?? CHARGE_RESET
        charged++
      }
      world.runtime?.log?.(charged
        ? `充能卷轴让 ${charged} 根法杖重新充满了能量。`
        : '没有需要充能的法杖，卷轴化成了灰。')
      return true
    }
  },

  // ---------------------------------------------------------------- 食物
  'item.small-ration': food('小份口粮', 120, 2, 12, 5,
    { texture: 'original.items#smallRation', glyph: '%', unicode: '🍞', color: '#d8b878' },
    '用油纸包着的一小份干粮，能垫垫肚子。'),
  'item.pasty': food('馅饼', 180, 4, 28, 3,
    { texture: 'original.items#pasty', glyph: '%', unicode: '🥟', color: '#e0b060' },
    '烤得金黄的馅饼，咬开还冒着热气。'),
  'item.berries': food('地牢浆果', 60, 1, 6, 9,
    { texture: 'original.items#berries', glyph: '·', unicode: '🍇', color: '#8a5ac8' },
    '地牢石缝里长出的浆果，酸甜多汁。'),

  // ---------------------------------------------------------------- 法杖
  'item.magic-missile-wand': wand('魔弹法杖', 'magic', '#c8a6ff',
    '射出一枚魔弹，对目标格及周围 3×3 内的敌人造成 3 点魔法伤害。', magicMissile),
  'item.slowness-wand': wand('缓速法杖', 'slow', '#81eaff',
    '释放迟缓的魔力，让目标格周围 3×3 内的敌人迟缓 8 回合。', slowPulse),
  'item.disintegration-wand': wandWith('解离法杖', 'disintegration', '#f0e080',
    '射出一道解离光束，贯穿路径上的敌人，每个造成 5 点魔法伤害。', disintegrationCast, 70),
  'item.corrosion-wand': wandWith('腐蚀法杖', 'corrosion', '#90c060',
    '在落点释放一团腐蚀酸雾，并让范围内的目标中毒。', corrosionCast, 50),
  'item.prismatic-wand': wandWith('棱光法杖', 'prismatic', '#f0d0ff',
    '让目标格周围的目标受到 2 点魔法伤害并致盲 8 回合。', prismaticCast, 55),
  'item.blast-wave-wand': wandWith('冲击波法杖', 'blast', '#80c8ff',
    '冲击目标格周围的目标，造成 2 点魔法伤害、击退并眩晕。', blastWaveCast, 55),
  'item.regrowth-wand': wandWith('生长法杖', 'regrowth', '#70d070',
    '让目标格长出一片高草，遮蔽视线并留下可踩踏的地形。', regrowthCast, 50)
}

// 视图在 original 包内以 key 命名，编译后会变成 original.upgradePicker。
export const EXPANDED_ITEM_VIEWS = {
  upgradePicker: {
    title: '强化装备',
    render: ({ props }) => {
      const items = props?.items ?? []
      return [
        { type: 'text', text: '选择一件装备，将它的强化等级提升一级。' },
        ...items.map(entry => ({
          type: 'button',
          text: `${entry.label}${entry.level > 0 ? ` +${entry.level}` : ''}`,
          submit: entry.id
        })),
        { type: 'button', text: '取消', cancel: true }
      ]
    }
  }
}
