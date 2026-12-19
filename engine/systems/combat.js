/*
  战斗：伤害区间与一次攻击的执行。

  类型：
    damageRange(world: World, entity: Entity): [number, number]
    attack(world: World, attacker: Char, defender: Char): boolean
*/

import { generalRng } from '../runtime/rng.js'
import { resolveDamage } from '../runtime/damage.js'
import { vfxEmit, vfxBatch } from '../runtime/vfxqueue.js'
import { label } from '../arct/display.js'

import { STOP } from '../../lib/pipeline.js'
import { defineSystem } from '../runtime/system.js'

const combat = defineSystem({
  name: 'combat',
  queries: { damageRange },
  commands: { attack: [['attack:target', checkTarget]] },
  bind: (actor, intent, world) => ({ attacker: actor, defender: world.entities[intent.id] }),
  batches: { attack: vfxBatch },
  actions: {
    attack: [
      ['attack:check', checkAttack],
      ['attack:accuracy', checkAccuracy],
      ['attack:roll', rollDamage],
      ['attack:hit', applyAttack]
    ]
  }
})
export default combat

// 英雄持有武器时用武器区间并计入力量/强化加成，否则用实体自带 min/max。
const heroWeapon = (world, entity) => {
  const weaponId = entity.id === world.heroId ? entity.belongings?.weapon : null
  return weaponId != null ? world.items[weaponId] : null
}

// damageRange(world: World, entity: Entity): [number, number]
export function damageRange(world, entity) {
  const weapon = heroWeapon(world, entity)
  if (weapon) {
    const bonus = Math.floor(((entity.str ?? 10) - 10) / 3)
    return [weapon.min + bonus + (weapon.level ?? 0), weapon.max + bonus + 2 * (weapon.level ?? 0)]
  }
  return [entity.min ?? 1, entity.max ?? 3]
}

// 返回是否出手。挥空也算出手，命中效果由 attack:hit 处理。
export const attack = (world, attacker, defender) => combat.run('attack', world, { attacker, defender })

// 兼容旧包传入独立 runtime 的调用。
export const doAttack = (runtime, attacker, defender) =>
  combat.run('attack', runtime.world, { runtime, attacker, defender })

function checkTarget(ctx) {
  const { id } = ctx.payload
  if (!ctx.world.entities[id]) return STOP
  ctx.intent = { type: 'attack', id }
}

function checkAttack({ attacker, defender }) {
  if (!attacker || !defender || defender.hp <= 0 || defender.attackable === false) return STOP
}

function checkAccuracy(ctx) {
  const { world, attacker, defender } = ctx
  vfxEmit(world, 'attack', { actorId: attacker.id, actorCell: attacker.pos, targetId: defender.id, cell: defender.pos })
  const rng = ctx.rng = generalRng(world)
  if (!ctx.guaranteedHit && rng.float() * (attacker.attackSkill ?? 10) < rng.float() * (defender.defenseSkill ?? 0)) {
    world.runtime?.log?.(`攻击${label(defender)}，未命中`)
    ctx.result = true // 挥空也算出手
    return STOP
  }
}

function rollDamage(ctx) {
  const { world, attacker, rng } = ctx
  const [min, max] = damageRange(world, attacker)
  ctx.amount = rng.intRange(min, max)
  ctx.weapon = heroWeapon(world, attacker)
  if (ctx.weapon?.kinetic) {
    ctx.amount += ctx.weapon.kinetic
    ctx.weapon.kinetic = 0
  }
}

function applyAttack(ctx) {
  const { runtime, attacker, defender, weapon, amount } = ctx
  runtime.log?.(`攻击${label(defender)} -${amount}`)
  ctx.damage = resolveDamage(ctx.world, runtime, { target: defender, source: attacker, weapon, amount, type: 'physical' })
  ctx.result = true
}
