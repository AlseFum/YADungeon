import { isBoolean, isFunction, isNonEmptyString, isObject } from '../../lib/type.js'
import { resolveValue } from '../../lib/resolve.js'
import { $arct, $mount } from '../world/ref.js'
import { createInstance, spawnEntity, removeEntity } from './entity.js'

// 通用地面堆：内容没有声明具体 heap 种类时，生成期的掉落就落在这个 arct 上。
export const HEAP = Object.freeze({ kind: 'heap' })

export const heapCategory = {
  category: 'heap',
  base: null,
  create: createInstance,
  norm(spec) {
    const kind = spec?.kind
    if (!isNonEmptyString(kind)) throw new TypeError(`invalid heap kind: ${kind}`)
    const display = spec.display
    if (display != null && !isObject(display) && !isFunction(display)) {
      throw new TypeError(`${kind}: display must be an object or function`)
    }
    for (const name of ['occupies', 'blockVis']) {
      if (spec[name] != null && !isBoolean(spec[name])) throw new TypeError(`${kind}: ${name} must be a boolean`)
    }
    if (spec.locked != null && !isBoolean(spec.locked) && !isFunction(spec.locked)) {
      throw new TypeError(`${kind}: locked must be a boolean or function`)
    }
    return spec
  },
  mount() {
    return null
  },
  meta(arct, require, ...args) {
    if (require === 'hooks') {
      return {
        category: 'heap',
        kind: arct.kind,
        hooks: Object.keys(arct).filter((name) => name.startsWith('on_'))
      }
    }
    if (require !== 'intro') return null
    return {
      category: 'heap',
      kind: arct.kind,
      capacity: arct.capacity ?? null,
      occupies: arct.occupies === true,
      blockVis: arct.blockVis === true,
      forSale: arct.forSale === true
    }
  },
  display: { glyph: '▣', unicode: '▣', color: '#d8ba72' }
}

// ===== about heap operations =====
export function createHeap(world, arct, pos, fields = {}) {
  if (world.curLevel.heaps[pos]) throw new Error(`cell ${pos} already has a heap`)
  if (arct.occupies && world.curLevel.entities[pos]) throw new Error(`cell ${pos} is occupied`)
  const heap = spawnEntity(world, arct, { pos, items: [], ...fields })
  world.curLevel.heaps[pos] = heap
  if (arct.occupies) world.curLevel.entities[pos] = heap
  heap?.on_create?.(heap, world, {})
  return heap
}

export function destroyHeap(world, heap) {
  if (world.curLevel.heaps[heap.pos] === heap) delete world.curLevel.heaps[heap.pos]
  if (world.curLevel.entities?.[heap.pos] === heap) delete world.curLevel.entities[heap.pos]
  removeEntity(world, heap)
}

// peekHeap(world, arcts, heap): 看一眼堆顶（不取走）。heap.peek 钩子优先。
// peekHeap(world: World, arcts: Arcts, heap: Heap | null): Item | null
export function peekHeap(world, arcts, heap) {
  if (!heap || !heap.items.length) return null
  const id = heap?.peek?.(heap, world) ?? heap.items[0]
  return world.items[id] ?? null
}

export function dropIntoHeap(world, arcts, heap, item, args = {}) {
  if (!heap || !item) return false
  if (heap?.on_drop?.(heap, world, { item, ...args }) === false) return false
  if (world.items[item.id] && !heap.items.includes(item.id)) heap.items.push(item.id)
  return true
}

export function removeFromHeap(world, arcts, heap, item) {
  if (!heap || !item) return false
  const had = heap.items.includes(item.id)
  heap.items = heap.items.filter((id) => id !== item.id)
  if (!heap.items.length) exhaustHeap(world, arcts, heap)
  return had
}

function heapIsLocked(arct, heap, world, actor) {
  return !!resolveValue(heap?.locked ?? arct?.locked, [heap, world, { actor }])
}

export function openHeap(world, arcts, heap, actor, args = {}) {
  if (!heap) return false
  const arct = $arct(arcts, heap?.kind)
  const open = heap?.on_open
  if (!open) return false
  if (heapIsLocked(arct, heap, world, actor)) return false
  open(heap, world, { actor, transform: (nextKind, fields) => transform(world, arcts, heap, nextKind, fields), ...args })
  return true
}

export function triggerHeapEvent(world, arcts, heap, what, args = {}) {
  if (!heap) return
  const dispatchItems = () => {
    for (const id of heap.items.slice()) {
      const item = world.items[id]
      if (!item) continue
      const reacts = item.react
      if (Array.isArray(reacts) && reacts.includes(what)) item?.[`on_${what}`]?.(item, world, args)
    }
  }
  const hook = heap?.on_event
  const helpers = { ...args, dispatchItems, transform: (nextKind, fields) => transform(world, arcts, heap, nextKind, fields) }
  if (hook) hook(what, heap, world, helpers)
  else dispatchItems()
  if (world.curLevel.heaps[heap.pos] === heap && !heap.items.length) exhaustHeap(world, arcts, heap)
}

function exhaustHeap(world, arcts, heap) {
  heap?.on_exhaust?.(heap, world, {})
  if (world.curLevel.heaps[heap.pos] === heap && !heap.items.length) destroyHeap(world, heap)
}

function transform(world, arcts, heap, nextKind, fields = {}) {
  const pos = heap.pos
  const itemIds = heap.items.slice()
  const carried = {}
  for (const [name, value] of Object.entries(heap)) {
    if (name === 'id' || name === 'kind' || name === 'pos' || name === 'items') continue
    carried[name] = value
  }
  destroyHeap(world, heap)
  const nextArct = $arct(arcts, nextKind)
  if (!nextArct) return null
  const next = createHeap(world, nextArct, pos, { ...carried, ...fields })
  for (const id of itemIds) {
    const item = world.items[id]
    if (item) dropIntoHeap(world, arcts, next, item)
  }
  if (!next.items.length) {
    exhaustHeap(world, arcts, next)
    return world.curLevel.heaps[pos] ?? null
  }
  $mount(arcts, next.kind, next, world.runtime)
  return next
}
