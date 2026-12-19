// 十层地牢的随机遭遇表：每个敌人有自己的登场楼层、权重和基础数值。
// 高阶段敌人压低数值后放入 6–10 层；同层内再随深度小幅成长。
import { placeEntity, $mount, arctsOf } from '../../engine/api/content.js'
import { createChar } from '../../engine/arct/index.js'

// 旧版基础敌人保留了旧 arct 定义（机器人测试依赖原数值），刷怪时用这张表补足十层数值。
const LEGACY_STATS = {
  'mob.rat': { maxHp: 8, min: 1, max: 4, attackSkill: 8, defenseSkill: 2, damageReduction: 0, xp: 1 },
  'mob.slime': { maxHp: 20, min: 2, max: 5, attackSkill: 12, defenseSkill: 5, damageReduction: 0, xp: 4 },
  'mob.brute': { maxHp: 30, min: 4, max: 9, attackSkill: 14, defenseSkill: 10, damageReduction: 1, xp: 6 },
  'mob.wraith': { maxHp: 16, min: 3, max: 6, attackSkill: 14, defenseSkill: 25, damageReduction: 0, xp: 5 }
}

export const SPAWN_POOL = [
  { kind: 'mob.rat', from: 1, to: 3, weight: 3 },
  { kind: 'mob.albino', from: 1, to: 3, weight: 0.15 },
  { kind: 'mob.snake', from: 1, to: 4, weight: 2 },
  { kind: 'mob.gnoll', from: 2, to: 4, weight: 2 },
  { kind: 'mob.gnoll-exile', from: 3, to: 4, weight: 0.15 },
  { kind: 'mob.swarm', from: 3, to: 7, weight: 1.4 },
  { kind: 'mob.crab', from: 3, to: 4, weight: 2 },
  { kind: 'mob.hermit-crab', from: 3, to: 4, weight: 0.15 },
  { kind: 'mob.slime', from: 4, to: 7, weight: 2 },
  { kind: 'mob.caustic-slime', from: 4, to: 4, weight: 0.15 },
  { kind: 'mob.wraith', from: 5, to: 9, weight: 0.18 },

  { kind: 'mob.skeleton', from: 6, to: 9, weight: 3 },
  { kind: 'mob.thief', from: 6, to: 9, weight: 1.2 },
  { kind: 'mob.bandit', from: 7, to: 9, weight: 0.12 },
  { kind: 'mob.dm100', from: 7, to: 9, weight: 1.5 },
  { kind: 'mob.guard', from: 7, to: 9, weight: 1.5 },
  { kind: 'mob.necromancer', from: 8, to: 9, weight: 1.0 },
  { kind: 'mob.spectral-necromancer', from: 9, to: 9, weight: 0.1 },
  { kind: 'mob.bat', from: 7, to: 9, weight: 1.7 },
  { kind: 'mob.brute', from: 8, to: 9, weight: 1.4 },
  { kind: 'mob.armored-brute', from: 8, to: 9, weight: 0.12 },
  { kind: 'mob.shaman-red', from: 7, to: 9, weight: 0.6 },
  { kind: 'mob.shaman-blue', from: 7, to: 9, weight: 0.6 },
  { kind: 'mob.shaman-purple', from: 7, to: 9, weight: 0.6 },
  { kind: 'mob.spinner', from: 8, to: 9, weight: 1.2 },
  { kind: 'mob.dm200', from: 9, to: 9, weight: 0.8 },
  { kind: 'mob.dm201', from: 9, to: 9, weight: 0.1 },
  { kind: 'mob.ghoul', from: 8, to: 9, weight: 0.8 },
  { kind: 'mob.fire-elemental', from: 9, to: 9, weight: 0.4 },
  { kind: 'mob.frost-elemental', from: 9, to: 9, weight: 0.4 },
  { kind: 'mob.shock-elemental', from: 9, to: 9, weight: 0.4 },
  { kind: 'mob.chaos-elemental', from: 9, to: 9, weight: 0.1 },
  { kind: 'mob.warlock', from: 9, to: 9, weight: 0.8 },
  { kind: 'mob.monk', from: 9, to: 9, weight: 0.7 },
  { kind: 'mob.senior', from: 9, to: 9, weight: 0.1 },
  { kind: 'mob.golem', from: 9, to: 9, weight: 0.6 },
  { kind: 'mob.succubus', from: 9, to: 9, weight: 0.7 },
  { kind: 'mob.eye', from: 9, to: 9, weight: 0.6 },
  { kind: 'mob.scorpio', from: 9, to: 9, weight: 0.7 },
  { kind: 'mob.acidic', from: 9, to: 9, weight: 0.1 },
  { kind: 'mob.piranha', from: 6, to: 9, weight: 0.2 }
]

export const poolAt = depth => SPAWN_POOL.filter(entry => depth >= entry.from && depth <= entry.to && entry.weight > 0)

export const mobCountAt = depth => Math.min(3, 2 + Math.floor(depth / 5))

const fieldOf = (entry, kind, arct) => {
  const base = LEGACY_STATS[kind] ?? {
    maxHp: arct.maxHp ?? 1, min: arct.min ?? 1, max: arct.max ?? 1,
    attackSkill: arct.attackSkill ?? 10, defenseSkill: arct.defenseSkill ?? 0,
    damageReduction: arct.damageReduction ?? 0, xp: arct.xp ?? 0
  }
  const grown = Math.max(0, entry.depth - entry.from)
  const hp = Math.max(1, Math.round(base.maxHp * (1 + grown * 0.06)))
  return {
    maxHp: hp, hp,
    min: Math.max(0, Math.round(base.min * (1 + grown * 0.05))),
    max: Math.max(0, Math.round(base.max * (1 + grown * 0.08))),
    attackSkill: base.attackSkill + Math.floor(grown / 2),
    defenseSkill: base.defenseSkill + Math.floor(grown / 3),
    damageReduction: base.damageReduction,
    xp: Math.max(1, Math.round(base.xp * 3)),
    depthSpawned: entry.depth
  }
}

export function mobFields(kind, depth, arct) {
  const entry = poolAt(depth).find(row => row.kind === kind) ?? { kind, from: depth, depth }
  return fieldOf({ ...entry, depth }, kind, arct)
}

export function putMob(ctx, kind, pos) {
  const arct = ctx.arcts?.[kind]
  if (!arct || pos == null) return null
  const fields = mobFields(kind, ctx.depth, arct)
  const mob = createChar(ctx.world, arct, fields)
  return placeEntity(ctx.world, mob, pos) ? mob : null
}

export function putRuntimeMob(world, kind, pos, depth = world.depth ?? 1) {
  const arct = world.runtime?.content?.arcts?.[kind]
  if (!arct || pos == null) return null
  const fields = mobFields(kind, depth, arct)
  const mob = createChar(world, arct, fields)
  if (!placeEntity(world, mob, pos)) return null
  // 运行中创建的敌人要显式挂进调度；生成期由 attachInstances 统一挂载。
  $mount(arctsOf(world), kind, mob, world.runtime)
  return mob
}

export function weightedPick(rng, entries) {
  const total = entries.reduce((sum, entry) => sum + entry.weight, 0)
  if (!(total > 0)) return null
  let roll = rng.float() * total
  for (const entry of entries) {
    roll -= entry.weight
    if (roll <= 0) return entry
  }
  return entries[entries.length - 1]
}
