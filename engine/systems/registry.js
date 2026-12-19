// 系统步骤和持久化字段从同一组声明收集。命令路由和调试工具只负责调用。
import action from '../runtime/action.js'
import combat from './combat.js'
import inventory from './inventory.js'
import movement from './move.js'
import misc from './misc.js'
import stairs from './stairs.js'
import travel from './travel.js'
import ending from './ending.js'

export const systems = [action, combat, inventory, movement, misc, stairs, travel, ending]
export const systemListeners = Object.assign(Object.create(null), ...systems.map(system => system.listeners))

// 每次装配独立索引，不能让内容覆盖已有动作、命令或默认步骤。
export function collectSystems(content, reserved = []) {
  const all = [...systems, ...(content?.systems ?? [])]
  const playerCommands = new Map()
  const points = new Set(reserved)
  for (const system of all) {
    for (const type of Object.keys(system.commands)) {
      if (playerCommands.has(type)) throw new Error(`${system.name}: duplicate command ${type}`)
      playerCommands.set(type, system)
    }
    for (const point of Object.keys(system.listeners)) {
      if (points.has(point)) throw new Error(`${system.name}: duplicate point ${point}`)
      points.add(point)
    }
  }
  const fields = all.flatMap(system => system.fields)
  for (const key of fields) {
    if (typeof key !== 'string' || !/^(hero\.)?[^.]+$/.test(key) ||
        ['options', 'runtime', 'nextId', 'pendingIntent', 'vfx', '__proto__'].includes(key)) {
      throw new Error(`invalid system field ${key}`)
    }
  }
  return { all, playerCommands, fields }
}
