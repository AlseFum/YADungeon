// 掉落沿用分类池的抽取与耗尽记录。宝藏等级只影响加成，不参与基础权重递减。
import { draw as drawPool, plan as planPool } from '../lib/pool.js'
import { generalRng } from './runtime/rng.js'

export function weightAt(entry, level = 1, drew = 0) {
  const clamped = Math.max(1, Math.min(10, level))
  return Math.max(0, entry.base - drew * entry.reduce) + entry.treasure ** clamped
}

function poolOptions({ category, level, defaults } = {}) {
  return { category, defaults, weightAt: (entry, drew) => weightAt(entry, level, drew) }
}

export function plan(loot, state = {}, options) {
  return planPool(loot, state, poolOptions(options))
}

export function draw(loot, state = {}, rng, options) {
  return drawPool(loot, state, rng, poolOptions(options))
}

export function drawLoot(world, loot, options) {
  const state = world.loot ??= {}
  const result = draw(loot, state, generalRng(world), options)
  if (result.state !== state) world.loot = result.state
  return result.kind
}
