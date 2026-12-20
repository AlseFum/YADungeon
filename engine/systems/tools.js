/*
  工具命令：TUI / 机器人 / 测试 / REPL 用的“直接动手”命令。

  和 command.js 里的玩家命令不同：
    · 玩家命令只往 world.pendingIntent 写意图，动作由调度里的 performAction 执行；
    · 这里的命令不排队、不推进时间，直接改 world，并把结果当纯数据带出去，
      由调用方（TUI / bot）自己决定怎么显示 / 怎么继续推进。

  唯一例外是 doaction：它替调用方直接跑一次 performAction（仍然不推进调度），
  给接管模式、动作层调试和没有对应 intent 的动作（equip …）用。

  本文件只提供 handler 表，不 import command.js；路由在主文件里合并。
  返回值约定：
    · false        → command() 统一翻译成 rejected / invalid-action；
    · 纯数据对象   → command() 放进 CommandResult.result；
    · 抛错         → 原样冒泡给调用方（TUI 显示“错误：…”）。
*/

import {
  createChar, createHeap, createItem, createPlant, createStatus, seedBlob,
  equip as equipItem, give as giveItem, openHeap as openHeapOf,
  removeChar, removeEntity, removeStatus, unequip as unequipItem,
  storeInBag, takeFromBag, findBagForItem, findBagContaining, isBagItem
} from '../arct/index.js'
import { $hero, $mount, $statuses } from '../world/ref.js'
import { observe } from '../world/map/vision.js'
import { performCharAction } from '../runtime/action.js'
import { applyDamage, TYPE } from '../runtime/damage.js'
import { idx, inCells, xOf, yOf } from '../world/map/index.js'
import { T, TILE_NAME, tileCode } from '../world/map/terrain.js'
import { isFunction, isObject, isString } from '../../lib/type.js'

const worldOf = (runtime) => runtime.world
const arctsOf = (runtime) => runtime.content?.arcts ?? null
const entityOf = (runtime, id) => worldOf(runtime).entities?.[id] ?? null
const tileNameOf = (code) => TILE_NAME[code] ?? String(code)

// pos / x,y 二选一。调用方（TUI / bot）用哪个都行。
const positionOf = (world, { pos, x, y } = {}) => {
  if (Number.isInteger(pos)) return pos
  if (Number.isInteger(x) && Number.isInteger(y)) return idx(world.curLevel, x, y)
  return null
}

// 堆可能在 map.heaps 里（生成期）也可能在 world.entities 里（读档后两种都兼容）。
const heapAt = (world, at) => {
  if (!Number.isInteger(at)) return null
  const raw = world.curLevel.heaps?.[at] ?? null
  if (raw == null) return null
  return typeof raw === 'object' ? raw : world.entities?.[raw] ?? null
}

const heapOf = (runtime, { heapId, pos } = {}) => {
  const world = worldOf(runtime)
  if (heapId != null) return entityOf(runtime, heapId)
  const at = Number.isInteger(pos) ? pos : $hero(world)?.pos
  return heapAt(world, at)
}

// 生成 / 放置：按 arct.category 分派。和生成期一样只造实例，进调度由 mount 负责。
function spawn(runtime, { kind, pos } = {}) {
  const world = worldOf(runtime)
  const map = world.curLevel
  const arcts = arctsOf(runtime)
  const arct = arcts?.[kind]
  if (!arct) throw new Error(`未知 kind：${kind}`)
  if (!Number.isInteger(pos) || !inCells(map, pos)) throw new Error('坐标越界')
  const category = arct.category

  if (category === 'char') {
    const entity = createChar(world, arct, {})
    if (!runtime.actions.move.place({ entity, pos })) {
      removeEntity(world, entity)
      throw new Error(`放不下（不可通行或已占用）：${pos}`)
    }
    $mount(arcts, kind, entity, runtime)
    return { category, kind, id: entity.id, pos }
  }
  if (category === 'item') {
    const item = createItem(world, arct, {})
    map.ground[pos] = item
    $mount(arcts, kind, item, runtime)
    return { category, kind, id: item.id, pos }
  }
  if (category === 'heap') {
    const heap = createHeap(world, arct, pos)
    $mount(arcts, kind, heap, runtime)
    return { category, kind, id: heap.id, pos }
  }
  if (category === 'plant') {
    const plant = createPlant(world, arct, pos)
    if (!plant) throw new Error('这格不能放植物')
    $mount(arcts, kind, plant, runtime)
    return { category, kind, id: plant.id, pos }
  }
  if (category === 'status') {
    const char = $hero(world)
    if (!char) throw new Error('没有英雄')
    const status = createStatus(world, arct, char)
    $mount(arcts, kind, status, runtime)
    return { category, kind, id: status.id, targetId: char.id }
  }
  if (category === 'blob') {
    const blob = seedBlob(world, arct, pos, 4)
    if (!blob) throw new Error('这格不能放 blob')
    $mount(arcts, kind, blob, runtime)
    return { category, kind, id: blob.id, pos }
  }
  throw new Error(`不支持的类别：${category}`)
}

export const TOOL_HANDLERS = {
  // --- 动作 -------------------------------------------------------------

  // 直接执行一次 performAction：不经过 handle / pendingIntent / 调度，now 不变。
  // payload: { actorId?, action }，actorId 缺省英雄。
  async doaction(runtime, { actorId, action } = {}) {
    const world = worldOf(runtime)
    const actor = actorId != null ? entityOf(runtime, actorId) : $hero(world)
    if (!actor) return false
    if (!isObject(action) || !isString(action.type)) throw new Error('doaction 需要 { type } 动作')
    const before = runtime.scheduler?.now ?? null
    const value = await performCharAction(actor, world, action)
    const now = runtime.scheduler?.now ?? null
    return {
      actorId: actor.id,
      action,
      result: value,
      now,
      advanced: now !== before
    }
  },

  equip(runtime, { itemId } = {}) {
    const world = worldOf(runtime)
    const ok = equipItem(world, $hero(world), world.items?.[itemId])
    return { ok, itemId }
  },

  unequip(runtime, { slot } = {}) {
    const world = worldOf(runtime)
    const ok = unequipItem(world, $hero(world), slot)
    return { ok, slot }
  },

  // 背包管理：均不推进时间；Web 背包面板的“放入/取出”走这里。
  bagStore(runtime, { itemId, containerId } = {}) {
    const world = worldOf(runtime)
    const hero = $hero(world)
    const item = world.items?.[itemId]
    if (!hero || !item) return false
    if (!hero.belongings?.backpack?.includes(itemId)) return '这件物品不在普通背包里'
    const container = containerId != null ? world.items?.[containerId] : findBagForItem(world, hero, item)
    if (!container || !isBagItem(container)) return '没有能装下它的背包'
    if (!storeInBag(world, hero, container, item)) return '背包放不下了'
    return { ok: true, itemId, containerId: container.id }
  },

  bagTake(runtime, { itemId, containerId } = {}) {
    const world = worldOf(runtime)
    const hero = $hero(world)
    const item = world.items?.[itemId]
    if (!hero || !item) return false
    const container = containerId != null ? world.items?.[containerId] : findBagContaining(world, hero, item)
    if (!container || !isBagItem(container)) return '没有这个背包'
    if (!takeFromBag(world, hero, container, item)) return '普通背包放不下了'
    return { ok: true, itemId, containerId: container.id }
  },

  // 打开堆：指定 heapId / pos 就开那个；都没给就找脚下 + 四邻第一个可开的堆。
  // 「附近有没有可开的」这个目标选择下沉到这里，前端只需发 open 即可。
  open(runtime, payload = {}) {
    const world = worldOf(runtime)
    const hero = $hero(world)
    if (!hero) return false
    let heap = null
    if (payload.heapId != null || Number.isInteger(payload.pos)) {
      heap = heapOf(runtime, payload)
      if (!heap) return false
    } else {
      const map = world.curLevel
      const dirs = [[0, 0], [0, -1], [1, 0], [0, 1], [-1, 0]]
      for (const [dx, dy] of dirs) {
        const at = idx(map, xOf(map, hero.pos) + dx, yOf(map, hero.pos) + dy)
        if (inCells(map, at)) {
          const h = heapAt(world, at)
          if (h?.items?.length) { heap = h; break }
        }
      }
      if (!heap) return '附近没有可打开的东西'
    }
    const actor = payload.actorId != null ? entityOf(runtime, payload.actorId) : hero
    const ok = openHeapOf(world, arctsOf(runtime), heap, actor)
    return { ok, heapId: heap.id }
  },

  // 触发 on_<hook>。targetId 缺省英雄。
  async act(runtime, { hook, targetId } = {}) {
    const world = worldOf(runtime)
    const entity = targetId != null ? entityOf(runtime, targetId) : $hero(world)
    if (!entity) throw new Error('没有这个实体')
    const key = `on_${hook}`
    const handler = entity[key]
    if (!isFunction(handler)) throw new Error(`没有钩子 ${key}`)
    const value = await handler(entity, world, {})
    return { hook: key, entityId: entity.id, value }
  },

  // --- 世界编辑 ---------------------------------------------------------

  spawn,
  place: spawn,

  give(runtime, { kind, quantity } = {}) {
    const world = worldOf(runtime)
    const arct = arctsOf(runtime)?.[kind]
    if (!arct) throw new Error(`未知 kind：${kind}`)
    const count = Number(quantity ?? 1)
    if (!Number.isFinite(count) || count <= 0) throw new Error('数量需要正数')
    const item = giveItem(world, $hero(world), arct, { quantity: count })
    if (!item) throw new Error('英雄没有背包')
    return { kind: arct.kind, id: item.id, quantity: item.quantity ?? 1 }
  },

  buff(runtime, { kind, targetId } = {}) {
    const world = worldOf(runtime)
    const arct = arctsOf(runtime)?.[kind]
    if (!arct) throw new Error(`未知 kind：${kind}`)
    const entity = targetId != null ? entityOf(runtime, targetId) : $hero(world)
    if (!entity) throw new Error('没有这个实体')
    const status = createStatus(world, arct, entity)
    $mount(arctsOf(runtime), kind, status, runtime)
    return { kind: arct.kind, id: status.id, targetId: entity.id }
  },

  hurt(runtime, { targetId, amount, damageType } = {}) {
    const world = worldOf(runtime)
    const entity = targetId != null ? entityOf(runtime, targetId) : $hero(world)
    if (!entity) throw new Error('没有这个实体')
    const value = Number(amount ?? 1)
    if (!Number.isFinite(value) || value < 0) throw new Error('伤害需要非负数')
    const result = applyDamage(world, entity, value, { type: damageType ?? TYPE.PHYSICAL })
    return { id: entity.id, hp: entity.hp, amount: value, absorbed: result?.absorbed ?? 0 }
  },

  heal(runtime, { targetId, amount } = {}) {
    const world = worldOf(runtime)
    const entity = targetId != null ? entityOf(runtime, targetId) : $hero(world)
    if (!entity) throw new Error('没有这个实体')
    const max = entity.maxHp ?? entity.hp
    if (amount == null) entity.hp = max
    else {
      const value = Number(amount)
      if (!Number.isFinite(value) || value < 0) throw new Error('回血量需要非负数')
      entity.hp = Math.min(max, entity.hp + value)
    }
    return { id: entity.id, hp: entity.hp, max }
  },

  teleport(runtime, payload = {}) {
    const world = worldOf(runtime)
    const entity = entityOf(runtime, payload.id)
    if (!entity) throw new Error('没有这个实体')
    const pos = positionOf(world, payload)
    if (pos == null) throw new Error('传送需要 pos 或 x / y')
    if (!runtime.actions.move.place({ entity, pos })) throw new Error(`格子被占：${pos}`)
    if (entity.id === world.heroId) observe(world)
    return { id: entity.id, kind: entity.kind, pos: entity.pos }
  },

  remove(runtime, { id } = {}) {
    const world = worldOf(runtime)
    const entity = entityOf(runtime, id)
    if (!entity) return false
    const category = entity.category ?? null
    if (category === 'char') removeChar(runtime.world, entity)
    else removeEntity(world, entity)
    return { id: entity.id, kind: entity.kind, category }
  },

  set(runtime, { what = 'entity', id, fields } = {}) {
    const world = worldOf(runtime)
    const table = what === 'item' ? world.items : world.entities
    const target = table?.[id]
    if (!target) throw new Error('没有这个条目')
    if (!isObject(fields) || !Object.keys(fields).length) throw new Error('set 需要至少一个字段')
    Object.assign(target, fields)
    return { what, id: target.id, fields }
  },

  // 调试工具：直接改世界，给页面内调试器 / 测试用。
  reveal(runtime, { what = 'map' } = {}) {
    if (what !== 'map') return false
    const world = worldOf(runtime)
    const map = world.curLevel
    map.visited.fill(true)
    map.mapped.fill(true)
    map.knownTiles = map.grid.slice()
    observe(world)
    return { what, cells: map.visited.length }
  },

  gold(runtime, { amount } = {}) {
    const world = worldOf(runtime)
    const value = Number(amount)
    if (!Number.isFinite(value) || value < 0) throw new Error('gold 需要非负金额')
    const before = world.gold ?? 0
    world.gold = Math.floor(value)
    return { before, gold: world.gold }
  },

  clearstatus(runtime, { targetId } = {}) {
    const world = worldOf(runtime)
    const entity = targetId != null ? entityOf(runtime, targetId) : $hero(world)
    if (!entity) throw new Error('没有这个实体')
    const statuses = $statuses(world, entity)
    for (const status of statuses) removeStatus(runtime.world, status)
    return { targetId: entity.id, removed: statuses.length }
  },

  terrain(runtime, { op, x, y, tile } = {}) {
    const map = worldOf(runtime).curLevel
    if (op === 'list') {
      return { op, list: Object.entries(T).map(([name, code]) => ({ name, code })) }
    }
    if (op !== 'get' && op !== 'set' && op !== 'paint') throw new Error('terrain list|get|set|paint')
    if (!Number.isInteger(x) || !Number.isInteger(y)) throw new Error('terrain 需要整数 x / y')
    const pos = idx(map, x, y)
    if (!inCells(map, pos)) throw new Error('坐标越界')
    if (op === 'get') {
      const code = map.grid[pos]
      return { op, x, y, pos, tile: code, name: tileNameOf(code) }
    }
    map.grid[pos] = tileCode(tile)
    const code = map.grid[pos]
    return { op: 'set', x, y, pos, tile: code, name: tileNameOf(code) }
  },

  // 清掉地图上除英雄外的角色。
  clear(runtime, { what = 'mobs' } = {}) {
    if (what !== 'mobs') return false
    const world = worldOf(runtime)
    let removed = 0
    for (const entity of Object.values(world.entities)) {
      if (entity.category !== 'char' || entity.id === world.heroId) continue
      removeChar(runtime.world, entity)
      removed++
    }
    return { what, removed }
  },

  name(runtime, { name } = {}) {
    const world = worldOf(runtime)
    if (name != null) world.name = String(name)
    return { name: world.name ?? null }
  },

  // --- 时间 / 换层 ------------------------------------------------------

  async tick(runtime, { n } = {}) {
    const ticks = Number(n ?? 1)
    if (!Number.isFinite(ticks) || ticks <= 0) throw new Error('tick 需要正数')
    const result = await runtime.scheduler.tick(ticks)
    return { ...result, now: runtime.scheduler.now }
  },

  async travel(runtime, { dir = 1 } = {}) {
    const value = Number(dir)
    const ok = await runtime.actions.travel.travel({ dir: value })
    return { ok, dir: value, depth: worldOf(runtime).depth }
  }
}
