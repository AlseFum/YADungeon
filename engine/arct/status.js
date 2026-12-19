import { ACT_PRIO, TICK } from '../runtime/scheduler.js'
import { isFunction } from '../../lib/type.js'
import { $owner, $statuses } from '../world/ref.js'
import { entityCategory, removeEntity, spawnEntity } from './entity.js'

export function runStatus(runtime, statusArct, status, actor) {
  const char = $owner(runtime.world, status)
  if (!char) {
    removeStatus(runtime.world, status)
    return
  }
  status.on_tick?.(status, runtime.world, { char, actor })
  if (runtime.world.entities[status.id] === status) actor.spend(TICK)
}

export const removeStatus = (world, status) => {
  world = world.world ?? world // 兼容旧包的 runtime 参数
  const char = $owner(world, status)
  status.on_detach?.(status, world, { char })
  if (char?.statuses) char.statuses = char.statuses.filter((id) => id !== status.id)
  removeEntity(world, status)
  return status
}

export const broadcastStatus = (world, char, hook, args = {}) => {
  world = world.world ?? world
  for (const status of $statuses(world, char)) {
    if (status[hook]?.(status, world, { char, ...args }) === true) return true
  }
  return false
}

export const statusCategory = {
  category: 'status',
  base: entityCategory,
  norm(spec) {
    spec = entityCategory.norm(spec)
    if (!isFunction(spec.on_tick)) throw new TypeError(`${spec.kind}: status must declare on_tick`)
    return spec
  },
  mount(arct, instance, runtime) {
    return runtime.scheduler.addEntity(
      instance,
      (actor) => runStatus(runtime, arct, instance, actor),
      { priority: ACT_PRIO.BUFF }
    )
  },
  meta(arct, require, ...args) {
    const inherited = entityCategory.meta(arct, require, ...args)
    if (!inherited) return null
    const meta = { ...inherited, category: 'status' }
    if (require === 'intro') meta.ttl = arct.ttl ?? null
    return meta
  },
  display: { ...entityCategory.display, glyph: '~', unicode: '◇', color: '#8edce8' }
}

// ===== about status instance =====
export function createStatus(world, arct, char, state = {}) {
  const status = spawnEntity(world, arct, { ...state, ownerId: char.id })
  ;(char.statuses ??= []).push(status.id)
  status.on_attach?.(status, world, { char })
  return status
}
