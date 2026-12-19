// 十层地牢的两个 Boss：第 5 层粘咕、第 10 层天狗。
// Boss 生成时封住楼梯；击败后解封。战斗仍然只通过普通动作和伤害管线结算。
import {
  $hero, arctsOf, applyDamage, TYPE, adjacent, canSee, attack, move, wander, walkable, placeEntity, generalRng } from '../../engine/api/content.js'
import { createItem, give, isAlive } from '../../engine/arct/index.js'
import { dist, findFreeNear } from './more-foes.js'

export const GOO = 'mob.goo'
export const TENGU = 'mob.tengu'
export const BOSS_FLOORS = Object.freeze({ 5: GOO, 10: TENGU })

const heroOf = world => {
  const hero = $hero(world)
  return hero && isAlive(hero) ? hero : null
}

const unseal = (world, mob) => {
  world.sealed = false
  world.bossRewards = { ...(world.bossRewards ?? {}), [mob.kind]: true }
  world.runtime?.log?.(`${mob.display?.name ?? '首领'}倒下了，楼梯重新开放。`)
  for (const kind of ['item.potion', 'item.ration']) {
    const arct = arctsOf(world)?.[kind]
    if (!arct) continue
    if (give(world, $hero(world), arct)) continue
    const pos = findFreeNear(world, $hero(world)?.pos ?? mob.pos)
    if (pos == null) continue
    world.curLevel.ground[pos] = createItem(world, arct, { pos })
  }
}

// 目标周围可用格；和引擎的寻路相比这里只做短距离追逃。
const approach = (world, mob, hero) => {
  if (!hero) return false
  const map = world.curLevel
  const x = mob.pos % map.width
  const y = Math.floor(mob.pos / map.width)
  const tx = hero.pos % map.width
  const ty = Math.floor(hero.pos / map.width)
  const options = [
    [Math.sign(tx - x), 0], [0, Math.sign(ty - y)],
    [Math.sign(tx - x), Math.sign(ty - y)], [-Math.sign(ty - y), 0], [0, -Math.sign(tx - x)]
  ]
  for (const [dx, dy] of options) {
    if (!dx && !dy) continue
    const nx = x + dx
    const ny = y + dy
    if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) continue
    if (move(world, mob, ny * map.width + nx)) return true
  }
  return false
}

const away = (world, mob, hero) => {
  if (!hero) return false
  const map = world.curLevel
  const sx = Math.sign((mob.pos % map.width) - (hero.pos % map.width)) || 0
  const sy = Math.sign(Math.floor(mob.pos / map.width) - Math.floor(hero.pos / map.width)) || 0
  for (const [dx, dy] of [[sx, sy], [sx, 0], [0, sy], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (!dx && !dy) continue
    const x = (mob.pos % map.width) + dx
    const y = Math.floor(mob.pos / map.width) + dy
    if (x < 0 || y < 0 || x >= map.width || y >= map.height) continue
    if (move(world, mob, y * map.width + x)) return true
  }
  return false
}

export const goo = {
  maxHp: 60, min: 2, max: 6, attackSkill: 11, defenseSkill: 7, damageReduction: 1, xp: 15,
  traits: ['ooze', 'boss'], display: { texture: 'original.goo', name: '粘咕', glyph: 'O', color: '#609050' },
  chooseAction(mob, world) {
    const hero = heroOf(world)
    if (!hero) return { type: 'wander' }
    const map = world.curLevel
    if ((mob.turn ?? 0) % 5 === 4 && !mob.pumped && dist(map, mob.pos, hero.pos) <= 3) return { type: 'pump' }
    if (adjacent(map, mob.pos, hero.pos)) return { type: 'attack', id: hero.id }
    if (canSee(map, mob.pos, hero.pos, 8)) return { type: 'chase', id: hero.id }
    return { type: 'wander' }
  },
  performAction(mob, world, { action }) {
    const hero = heroOf(world)
    let ok = false
    if (action?.type === 'attack' && hero) {
      ok = attack(world, mob, hero)
      if (mob.pumped && isAlive(hero)) {
        mob.pumped = false
        applyDamage(world, hero, 3, { source: mob, type: TYPE.PHYSICAL })
        world.runtime?.log?.('粘咕的鼓胀重击砸了下来！')
      }
      // 泡在水里会缓慢恢复。
      if (world.curLevel.grid[mob.pos] === 8) mob.hp = Math.min(mob.maxHp, mob.hp + 1)
    } else if (action?.type === 'pump') {
      mob.pumped = true
      mob.hp = Math.min(mob.maxHp, mob.hp + 4)
      world.runtime?.log?.('粘咕鼓胀起来，准备重击！')
      ok = true
    } else if (action?.type === 'chase') ok = approach(world, mob, hero)
    else ok = wander(world, mob)
    mob.turn = (mob.turn ?? 0) + 1
    return ok
  },
  on_hurt(mob, world) {
    if (mob.hp > 0 && mob.hp <= mob.maxHp / 2 && !mob.enraged) {
      mob.enraged = true
      mob.min += 1
      mob.max += 3
      world.runtime?.log?.('粘咕被激怒了！')
    }
  },
  on_death(mob, world) { unseal(world, mob) }
}

export const tengu = {
  maxHp: 90, min: 2, max: 5, attackSkill: 13, defenseSkill: 11, damageReduction: 0, xp: 25,
  traits: ['humanoid', 'boss'], display: { texture: 'original.tengu', name: '天狗', glyph: 'T', color: '#c8c0d0' },
  chooseAction(mob, world) {
    const hero = heroOf(world)
    if (!hero) return { type: 'wander' }
    const map = world.curLevel
    if (adjacent(map, mob.pos, hero.pos)) return (mob.turn ?? 0) % 3 === 2 ? { type: 'blink' } : { type: 'retreat' }
    if ((mob.turn ?? 0) % 4 === 3 && canSee(map, mob.pos, hero.pos, 8)) return { type: 'blink' }
    if (canSee(map, mob.pos, hero.pos, 7) && dist(map, mob.pos, hero.pos) <= 6) return { type: 'ranged' }
    return canSee(map, mob.pos, hero.pos, 8) ? { type: 'chase', id: hero.id } : { type: 'wander' }
  },
  performAction(mob, world, { action }) {
    const hero = heroOf(world)
    let ok = false
    if (action?.type === 'ranged' && hero) {
      const rng = generalRng(world)
      const damage = rng.intRange(mob.min, mob.max) + (mob.enraged ? 2 : 0)
      applyDamage(world, hero, damage, { source: mob, type: TYPE.PHYSICAL })
      world.runtime?.log?.(`天狗掷出飞镖（-${damage}）`)
      ok = true
    } else if (action?.type === 'blink' && hero) {
      const map = world.curLevel
      const rng = generalRng(world)
      const cells = []
      for (let cell = 0; cell < map.grid.length; cell++) {
        if (!walkable(world, cell) || map.plants?.[cell]) continue
        const d = dist(map, cell, hero.pos)
        if (d >= 2 && d <= 5) cells.push(cell)
      }
      if (cells.length) {
        ok = placeEntity(world, mob, cells[rng.intRange(0, cells.length - 1)])
        world.runtime?.log?.('天狗闪身消失在阴影里。')
      }
    } else if (action?.type === 'retreat') ok = away(world, mob, hero)
    else if (action?.type === 'chase') ok = approach(world, mob, hero)
    else ok = wander(world, mob)
    mob.turn = (mob.turn ?? 0) + 1
    return ok
  },
  on_hurt(mob, world) {
    if (mob.hp > 0 && mob.hp <= mob.maxHp / 2 && !mob.enraged) {
      mob.enraged = true
      mob.defenseSkill += 4
      world.runtime?.log?.('天狗眼露凶光，开始反击！')
    }
  },
  on_death(mob, world) { unseal(world, mob) }
}

export const BOSSES = {
  [GOO]: goo,
  [TENGU]: tengu
}
