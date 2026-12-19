import { isFunction } from '../../lib/type.js'
import { tilePropsAt } from '../world/map/terrain.js'
import { $plant } from '../world/ref.js'
import { entityCategory, spawnEntity, removeEntity } from './entity.js'

export const plantCategory = {
  category: 'plant',
  base: entityCategory,
  norm(spec) {
    spec = entityCategory.norm(spec)
    if (!isFunction(spec.on_activate)) throw new TypeError(`${spec.kind}: plant must declare on_activate`)
    return spec
  },
  // 植物默认靠踩踏触发。
  meta(arct, require, ...args) {
    const inherited = entityCategory.meta(arct, require, ...args)
    return inherited ? { ...inherited, category: 'plant' } : null
  },
  display: { ...entityCategory.display, glyph: '"', unicode: '❀', color: '#74bc73' }
}

// ===== about plant operations =====
export function createPlant(world, arct, pos, state = {}) {
  if (!Number.isInteger(pos) || pos < 0 || pos >= world.curLevel.grid.length) return null
  if (!tilePropsAt(world.curLevel, pos).passable || $plant(world, pos) || world.curLevel.ground[pos]) return null
  const plant = spawnEntity(world, arct, { pos, ...state })
  world.curLevel.plants[pos] = plant
  plant?.on_plant?.(plant, world, {})
  return plant
}

export function removePlant(world, plant) {
  if ($plant(world, plant.pos)?.id === plant.id) delete world.curLevel.plants[plant.pos]
  removeEntity(world, plant)
  return plant
}

export function witherPlant(world, plant, args = {}) {
  plant?.on_wither?.(plant, world, args)
  return removePlant(world, plant)
}

// 触发一棵植物：先 wither（移除），再 on_activate。所以植物是一次性的。
export function triggerPlant(world, plant, char = null) {
  const args = { char, pos: plant.pos }
  witherPlant(world, plant, args)
  plant?.on_activate?.(plant, world, args)
  return true
}

// 某格上有植物就触发；没有返回 false。
export function triggerPlantAt(world, pos, char = null) {
  const plant = $plant(world, pos)
  return plant ? triggerPlant(world, plant, char) : false
}
