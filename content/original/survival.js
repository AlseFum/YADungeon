// 原版生存与成长：饱食、自然恢复、击杀经验、等级和护甲减伤。
// 内容包负责数值和触发；角色死亡、调度和伤害结算仍归引擎。
import {
  $statuses, $mount, arctsOf, defineSystem, applyDamage, TYPE, generalRng } from '../../engine/api/content.js'
import { createItem, createStatus, equip, give, isBagItem } from '../../engine/arct/index.js'
import { talentRank, talentPoints, talentSheet, talentProgress } from './talents.js'

const BASE_MAX_HP = 30
const START_SATIETY = 240
const HUNGRY = 120
const REGEN_INTERVAL = 5
const STARVE_INTERVAL = 5

export const xpForLevel = level => 5 + level * 5


export function ensureHero(world, hero) {
  if (!hero) return
  const level = Math.max(1, Math.floor(hero.level ?? 1))
  hero.level = level
  hero.xp = Math.max(0, Math.floor(hero.xp ?? 0))
  hero.baseStr ??= hero.str ?? 10
  hero.baseStr = Math.max(1, Math.floor(hero.baseStr))
  hero.talents ??= {}
  refreshStats(world, hero)
  if (!(hero.hp > 0 && hero.hp <= hero.maxHp)) hero.hp = hero.maxHp
  world.satiety ??= START_SATIETY
  world.hungerClock ??= 0
  const arct = arctsOf(world)?.['status.hunger']
  if (!arct || $statuses(world, hero).some(status => status.kind === 'status.hunger')) return
  const status = createStatus(world, arct, hero)
  $mount(arctsOf(world), 'status.hunger', status, world.runtime)
}

export function startSurvival({ world, hero, runtime }) {
  if (!hero) return
  ensureHero(world, hero)
  // 单人冒险从基础装备开始；职业系统不在本包范围。
  for (const kind of ['item.sword', 'item.armor']) {
    const arct = runtime.content.arcts?.[kind]
    if (!arct) continue
    const slot = kind === 'item.sword' ? 'weapon' : 'body'
    if (hero.belongings?.[slot] != null) continue
    // 只强化开局这把短剑，商店与掉落仍用普通短剑的数值。
    const item = give(world, hero, arct, kind === 'item.sword' ? { min: 5, max: 8 } : undefined)
    if (item) equip(world, hero, item)
  }
}

const refreshStats = (world, hero) => {
  const ring = ringOf(world, hero)
  const growth = hero.level - 1
  hero.str = hero.baseStr + ringBonus(ring, 'ringStr') + talentRank(hero, 'might')
  hero.attackSkill = 10 + growth + ringBonus(ring, 'ringAccuracy') + 2 * talentRank(hero, 'precision')
  hero.defenseSkill = 5 + growth + ringBonus(ring, 'ringEvasion') + 2 * talentRank(hero, 'agility')
  hero.min = 1 + ringBonus(ring, 'ringForce')
  hero.max = 3 + ringBonus(ring, 'ringForce') * 2
  hero.maxHp = BASE_MAX_HP + 8 * growth + 5 * talentRank(hero, 'vitality')
}

const applyGrowth = (world, hero) => {
  const before = hero.maxHp
  refreshStats(world, hero)
  hero.hp = Math.min(hero.maxHp, hero.hp + hero.maxHp - before)
}

export const learnTalent = (runtime, { talentId }) => {
  const { world } = runtime
  const hero = world.entities[world.heroId]
  if (!hero || hero.hp <= 0) return '英雄无法学习天赋'
  const talent = talentSheet(world).entries.find(t => t.id === talentId)
  if (!talent) return '未知天赋'
  if (talent.reason) return talent.reason
  const rank = talent.rank + 1
  hero.talents[talent.id] = rank
  applyGrowth(world, hero)
  runtime.log(`天赋「${talent.name}」提升至 ${rank} 级。`)
  return { talentId, rank }
}

export const survival = defineSystem({
  name: 'survival',
  fields: ['satiety', 'hungerClock', 'seedChecked', 'hero.baseStr', 'hero.level', 'hero.xp', 'hero.talents', 'hero.str', 'hero.attackSkill', 'hero.defenseSkill'],
  queries: {
    talents: talentSheet,
    level: world => {
      const hero = world.entities[world.heroId]
      return hero?.level ?? 1
    },
    xp: world => {
      const hero = world.entities[world.heroId]
      const level = hero?.level ?? 1
      return { value: hero?.xp ?? 0, max: xpForLevel(level) }
    },
    satiety: world => ({ value: Math.max(0, world.satiety ?? START_SATIETY), max: 300, hungry: (world.satiety ?? START_SATIETY) <= HUNGRY }),
    str: world => world.entities[world.heroId]?.str ?? 10,
    armor: world => {
      const hero = world.entities[world.heroId]
      const item = world.items?.[hero?.belongings?.body]
      return item ? armorValue(item) : 0
    }
  }
})

const ringOf = (world, hero) => world.items?.[hero?.belongings?.ring]
const ringBonus = (ring, field) => ring ? Math.max(0, Math.floor((ring[field] ?? 0) + (ring.level ?? 0))) : 0
const ringValue = (world, hero, field) => ringBonus(ringOf(world, hero), field)

export const armorValue = item => item ? (item.armor ?? 0) + (item.level ?? 0) * 2 : 0

export function armorReduce(ctx) {
  if (!ctx?.target || !(ctx.amount > 0)) return
  if (ctx.type !== TYPE.PHYSICAL) {
    if (ctx.target.id === ctx.world?.heroId) {
      const hero = ctx.target
      const elementReduce = ringBonus(ringOf(ctx.world, hero), 'ringElements') + (ctx.world.amulet ? 2 : 0)
      if (elementReduce) ctx.amount = Math.max(0, ctx.amount - elementReduce)
    } else if (ctx.source?.id === ctx.world?.heroId) {
      const hero = ctx.world.entities[ctx.world.heroId]
      const arcana = ringBonus(ringOf(ctx.world, hero), 'ringArcana') + (ctx.type === TYPE.MAGIC ? talentRank(hero, 'arcana') : 0)
      if (arcana) ctx.amount += arcana
    }
    return
  }
  if (ctx.target.id === ctx.world?.heroId) {
    const hero = ctx.target
    const item = ctx.world.items?.[hero.belongings?.body]
    let reduction = armorValue(item)
    const ring = ringOf(ctx.world, hero)
    const tenacity = ring?.ringTenacity ? ringBonus(ring, 'ringTenacity') : 0
    if (tenacity && hero.hp <= hero.maxHp / 2) reduction += tenacity
    if (ctx.world.amulet) reduction += 2
    ctx.amount = Math.max(0, ctx.amount - reduction)
    return
  }
  const damageReduction = Math.max(0, ctx.target.damageReduction ?? 0)
  if (damageReduction) ctx.amount = Math.max(0, ctx.amount - damageReduction)
}

export function gainExperience(world, hero, amount) {
  if (!hero || !(amount > 0)) return
  ensureStats(hero)
  hero.xp += amount
  let changed = false
  while (hero.xp >= xpForLevel(hero.level)) {
    hero.xp -= xpForLevel(hero.level)
    const points = talentPoints(hero)
    hero.level++
    applyGrowth(world, hero)
    changed = true
    const hint = talentPoints(hero) > points ? '获得 1 点天赋点，可在英雄面板分配。' : ''
    world.runtime?.log?.(`你升到了第 ${hero.level} 级！${hint}`)
  }
  return changed
}

const ensureStats = hero => {
  const level = Math.max(1, Math.floor(hero.level ?? 1))
  hero.level = level
  hero.xp ??= 0
  hero.maxHp ??= BASE_MAX_HP + 8 * (level - 1)
  hero.hp ??= hero.maxHp
  hero.baseStr ??= hero.str ?? 10
  hero.str ??= hero.baseStr
  hero.attackSkill ??= 10 + (level - 1)
  hero.defenseSkill ??= 5 + (level - 1)
}

export function onKilled({ world, target, source }) {
  if (!target || target.kind === 'hero' || !source || source.id !== world.heroId) return
  const hero = world.entities[world.heroId]
  const xp = Math.max(0, Math.floor(target.xp ?? target.experience ?? 0))
  if (xp > 0) {
    gainExperience(world, hero, xp)
    if (hero.hp > 0) hero.hp = Math.min(hero.maxHp, hero.hp + 2 * talentRank(hero, 'rally'))
  }
  const relic = world.items?.[hero?.belongings?.artifact]
  if (relic?.kind === 'item.horn-of-plenty') {
    relic.charges = Math.min((relic.maxCharges ?? 5) + (relic.level ?? 0), (relic.charges ?? 0) + 1)
  }
  // 金币概率掉落；使用会话随机源，读档后的序列保持一致。
  const arct = world.runtime?.content?.arcts?.['item.gold']
  if (!arct) return
  const rng = generalRng(world)
  const wealth = ringBonus(ringOf(world, hero), 'ringWealth')
  if (rng.chance(Math.min(0.9, 0.35 + wealth * 0.08))) dropGold(world, target, arct, rng.intRange(1, 5 + wealth))
}

function dropGold(world, target, arct, amount) {
  if (!target || !Number.isInteger(target.pos)) return
  const map = world.curLevel
  const positions = [target.pos, ...neighbourPositions(map, target.pos)]
  const pos = positions.find(cell => map.grid[cell] != null && !map.entities?.[cell] && !map.heaps?.[cell] && !map.ground?.[cell])
  if (pos == null) return
  const item = createItem(world, arct, { amount, pos })
  if (item) map.ground[pos] = item
}

const neighbourPositions = (map, pos) => {
  const x = pos % map.width
  const y = Math.floor(pos / map.width)
  const out = []
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx
    const ny = y + dy
    if (nx >= 0 && ny >= 0 && nx < map.width && ny < map.height) out.push(ny * map.width + nx)
  }
  return out
}

export function hungerTick(status, world, { char } = {}) {
  const hero = char ?? world.entities[world.heroId]
  if (!hero || hero.hp <= 0) return
  const rate = Math.max(0, world.hungerRate ?? 1)
  const previous = world.satiety ?? START_SATIETY
  world.satiety = Math.max(0, previous - rate)
  world.hungerClock = (world.hungerClock ?? 0) + 1
  if (previous > HUNGRY && world.satiety <= HUNGRY) world.runtime?.log?.('你感到有些饥饿。')
  if (previous > 0 && world.satiety <= 0) world.runtime?.log?.('你已经饿得头晕眼花！')
  if (world.satiety <= 0 && world.hungerClock % STARVE_INTERVAL === 0) {
    applyDamage(world, hero, 1, { source: status, type: TYPE.MAGIC })
  } else if (hero.hp < hero.maxHp && world.satiety > 0) {
    const relic = world.items?.[hero.belongings?.artifact]
    const interval = relic?.kind === 'item.chalice-of-blood'
      ? Math.max(2, 4 - (relic.level ?? 0))
      : REGEN_INTERVAL
    if (world.hungerClock % interval === 0) hero.hp = Math.min(hero.maxHp, hero.hp + 1)
  }
  const energyRing = ringOf(world, hero)
  if (energyRing?.ringEnergy) {
    const interval = Math.max(2, 7 - ringBonus(energyRing, 'ringEnergy'))
    if (world.hungerClock % interval === 0) {
      const carried = []
      for (const id of hero.belongings?.backpack ?? []) {
        const item = world.items?.[id]
        if (!item) continue
        if (isBagItem(item)) {
          for (const inner of item.contents ?? []) {
            const nested = world.items?.[inner]
            if (nested) carried.push(nested)
          }
        } else {
          carried.push(item)
        }
      }
      const wand = carried
        .filter(item => item && Number.isFinite(item.charges)
          && (item.kind.endsWith('-wand') || item.kind === 'item.stun-staff')
          && item.charges < (item.maxCharges ?? 4))
        .sort((a, b) => a.charges - b.charges)[0]
      if (wand) {
        wand.charges++
        world.runtime?.log?.(`能量之戒为${wand.display?.name ?? wand.kind}恢复了 1 发充能。`)
      }
    }
  }
}

export const eat = (world, amount) => {
  world.satiety = Math.min(300, (world.satiety ?? START_SATIETY) + amount)
}

export const survivalListeners = {
  'run:beforeStart': [{ order: 20, name: 'original-survival-start', fn: startSurvival }],
  'run:resumed': [{ order: 20, name: 'original-survival-resume', fn: ({ world, runtime }) => ensureHero(world, world.entities[world.heroId]) }],
  'char:killed': [{ order: 20, name: 'original-xp', fn: onKilled }],
  'item:equipped': [{ order: 20, name: 'original-equip', fn: ({ world, hero }) => ensureHero(world, hero) }],
  'item:unequipped': [{ order: 20, name: 'original-unequip', fn: ({ world, hero }) => ensureHero(world, hero) }],
  'damage:reduce': [{ order: 5, name: 'original-armor', fn: armorReduce }]
}

export const survivalUi = {
  slots: {
    'hero.tabs': [{ id: 'talents', title: '天赋', view: 'original.talents' }],
    'hero.stats': [{
      id: 'growth',
      render: ctx => [talentProgress(ctx), { type: 'stat', label: '可用天赋点', value: ctx.queries.survival.talents().points }]
    }],
    'hud.meters': [{
      id: 'hunger',
      visible: ({ queries }) => !!queries?.survival,
      render: ({ queries }) => ({ type: 'progress', label: '饱食', ...queries.survival.satiety(), compact: true, color: '#55adff' })
    }]
  }
}
