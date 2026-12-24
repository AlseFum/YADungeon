import { $hero, adjacent, applyDamage, generalRng, TYPE } from '../../engine/api/content.js'
import { visible } from './foe-path.js'
import { floor, relic, setFate, worn } from './inventory.js'
import { heal, marked, nearby, stages } from './vitality.js'

const fateBonus = (world, item) => {
  if (item?.cursed) return relic(world, 15) ? 4 : 3
  return item?.blessed ? 1 : 0
}

export const armor = world => {
  const body = worn(world, 'body')
  const hero = $hero(world)
  let amount = (body?.armor ?? 0) + fateBonus(world, body)
  if (marked(world, '石衣')) amount += 2
  if (marked(world, '王权') && nearby(world, hero.pos).length >= 2) amount += 3
  if (marked(world, '圆满')) amount += 3
  return amount
}

const checkReach = ctx => {
  if (ctx.intent.type !== 'attack') return
  const enemy = ctx.world.entities[ctx.intent.id]
  const map = ctx.world.curLevel
  if (enemy?.arcana == null || enemy.hp <= 0 || !adjacent(map, ctx.actor.pos, enemy.pos) || !visible(map, ctx.actor.pos, enemy.pos, 2)) {
    return ctx.reject('这里没有够得着的敌人')
  }
}

const aim = ctx => {
  if (ctx.attacker.id !== ctx.world.heroId) return
  if (marked(ctx.world, '裁决') && ctx.defender.hp === ctx.defender.maxHp) ctx.guaranteedHit = true
}

const strike = ctx => {
  const { world, attacker: hero, weapon, defender } = ctx
  if (hero.id !== world.heroId) return
  const mark = name => marked(world, name)
  let power = ctx.amount + fateBonus(world, weapon) + hero.vowPower
  if (mark('指引')) power += 2
  if (mark('圆满')) power += 3
  if (mark('逐风') && hero.stepped) power += 5
  if (mark('同心') && Math.abs(hero.hp / hero.maxHp - hero.vp / hero.vt) <= 0.1) power += 4
  if (weapon?.key === 'hollow') power += Math.max(0, 5 - hero.vStage * 2)
  if (weapon?.key === 'silver' && defender.reversed) power += 6
  if (worn(world, 'ring')?.key === 'signet') power += 2
  if (hero.furyUntil > world.now) power += 4
  if (relic(world, 7) || relic(world, 16)) power += hero.force
  hero.force = 0
  hero.lastRoll = ctx.amount
  let factor = stages[hero.vStage].attack
  if (mark('苦行') && hero.hp * 2 <= hero.maxHp) factor *= 1.5
  if (mark('白昼') && hero.hp === hero.maxHp) factor *= 1.5
  if (mark('贪欲')) factor *= 1.3
  if (mark('末钟') && defender.hp < defender.maxHp * 0.3) factor *= 2
  if (mark('回响') && ++hero.echoHits % 4 === 0) factor *= 2
  if (relic(world, 10)) factor *= generalRng(world).oneOf([0.5, 1, 1.5, 2])
  if (relic(world, 13) && !hero.vp) factor *= 2
  ctx.amount = Math.max(1, Math.round(power * factor))
}

const defend = ctx => {
  const { world, target: hero, type } = ctx
  if (hero.id !== world.heroId || !ctx.amount) return
  if (type === TYPE.MAGIC && marked(world, '赦免')) ctx.amount /= 2
  if (type !== TYPE.PHYSICAL) return
  ctx.amount = Math.max(1, ctx.amount - armor(world))
  if (marked(world, '朦胧') && ++hero.veilHits % 3 === 0) ctx.amount = 0
}

const retaliate = ({ world, target, source, hpLoss, type }) => {
  if (target.id !== world.heroId || !hpLoss || source?.arcana == null || target.hp <= 0) return
  if (relic(world, 16) && type === TYPE.PHYSICAL) target.force = Math.min(15, target.force + hpLoss)
  if (relic(world, 11)) applyDamage(world, source, Math.ceil(hpLoss / 2), { source: target, type: TYPE.MAGIC })
}

const afterStrike = ({ world, attacker: hero, defender, damage, weapon }) => {
  if (hero.id !== world.heroId || !damage?.hpLoss || hero.hp <= 0) return
  if (weapon?.key === 'bloodBlade') heal(hero, 1)
  if (relic(world, 19) && hero.vp >= 0.8 * hero.vt) {
    for (const other of nearby(world, defender.pos)) applyDamage(world, other, 5, { source: hero, type: TYPE.FIRE })
  }
}

// 在引擎的致死闸之前判定，避免复活时结算死亡、重复掉落或终止本局。
const lastChance = ({ world, target: hero, runtime }) => {
  if (hero.id !== world.heroId || hero.hp > 0) return
  const level = floor(world)
  if (relic(world, 6) && hero.vStage && level && !level.reborn) {
    hero.vStage--
    level.reborn = true
    runtime.log('有人替你丢下一个 V Stage。')
  } else return
  hero.hp = Math.ceil(hero.maxHp / 2)
}

const victory = ({ world, target, source }) => {
  const hero = $hero(world)
  if (!hero || source !== hero || target.arcana == null || target.noLoot) return
  if (marked(world, '送葬')) heal(hero, 3)
  if (relic(world, 20)) for (const other of nearby(world, target.pos)) other.due++
  const sword = worn(world, 'weapon')
  if (sword?.key !== 'rust') return
  if (target.arcana === 13 && !sword.trueName) {
    Object.assign(sword, { trueName: '送葬者', min: 10, max: 15, desc: '名字从铁锈底下显现。它还在等候「审判」。' })
  } else if (target.arcana === 20 && sword.trueName === '送葬者') {
    Object.assign(sword, { trueName: '无人送葬', min: 15, max: 22, desc: '剑脊上的人名全部消失了。' })
  } else return
  setFate(sword, sword.cursed ? 'curse' : sword.blessed ? 'bless' : null)
  world.runtime.log(`锈迹剥落。剑的名字是「${sword.trueName}」。`)
}

export const combatListeners = {
  'attack:target': { order: 10, fn: checkReach },
  'move:occupant': { order: 10, fn: checkReach },
  'attack:accuracy': { order: -10, fn: aim },
  'attack:roll': { order: 10, fn: strike },
  'attack:hit': { order: 10, fn: afterStrike },
  'damage:reduce': defend,
  'damage:after': retaliate,
  'damage:kill': { order: -1100, fn: lastChance },
  'char:killed': victory
}
