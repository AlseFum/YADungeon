/*
  装备槽：item 用两个互斥字段描述“装到哪个槽”，解析顺序见 equip()。

    occupies  必占槽位。装备时把这些槽全部填上（可以一次占多个）；要替换的位置
              有诅咒物品就装不上，背包腾不出地方也装不上。例：occupies: ['weapon']。
    fits      可放槽位。按顺序挑第一个空槽；全满时落到 fits[0]，把原来的换下来。
              例：fits: ['ring1', 'ring2'] 只占其中一个空位。

  两者互斥（itemCategory.norm 会拒绝同时声明）；旧写法的单数 slot 仍接受，优先级最低。
  注意别和 heap 的 occupies 搞混：那边是布尔值，表示“这个堆占不占格子”。

  tags 是给 UI / 分类看的展示标签；traits 是实体的能力 / 材质标签，语义见 trait.js。

  action 是这个物品的「默认动作」：快捷栏单击时执行哪一个 usage。
    不写就取 usageOf(item)[0]，所以现有物品一行不改也能用；只有在声明顺序不对、
    或想固定下来的时候才显式写。它不是新动词，只是从可用动词里挑一个。

  bag 是专用背包声明：{ capacity, accepts(item) }。每个背包实例有自己的 contents；
  拾取匹配物品时优先自动装进背包，背包本身也给普通背包 +1 格容量。旧的
  capacity / contents / acceptedKinds 写法仍兼容，用于更底层的容器测试。
*/

import { isFunction, isNonEmptyString, isNumber, isObject, isString } from '../../lib/type.js'
import { emit } from '../../lib/pipeline.js'
import { usageOf } from '../facet/usage.js'
import { $hero, $mount, $unmount } from '../world/ref.js'
import { createInstance } from './entity.js'
import { normalizeTraits, traitsOf } from './trait.js'

export const itemCategory = {
  category: 'item',
  base: null,
  create: createInstance,
  norm(spec) {
    const kind = spec?.kind
    if (!isNonEmptyString(kind)) throw new TypeError(`invalid item kind: ${kind}`)
    if (spec.display != null && !isObject(spec.display)) {
      throw new TypeError(`${kind}: display must be an object`)
    }
    for (const name of ['tags', 'react', 'occupies', 'fits', 'usage']) {
      const value = spec[name]
      if (value == null || (name === 'usage' && isFunction(value))) continue
      if (!Array.isArray(value) || value.some((entry) => !isString(entry)) || new Set(value).size !== value.length) {
        throw new TypeError(`${kind}: ${name} must be an array of unique strings`)
      }
    }
    if (spec.occupies != null && spec.fits != null) throw new TypeError(`${kind}: occupies and fits are mutually exclusive`)
    if (spec.stackable != null && spec.stackable !== false && (!Number.isSafeInteger(spec.stackable) || spec.stackable < 1)) {
      throw new TypeError(`${kind}: stackable must be false or a positive safe integer`)
    }
    if (spec.action != null && !isNonEmptyString(spec.action)) {
      throw new TypeError(`${kind}: action must be a non-empty string`)
    }
    if (spec.desc != null && !isString(spec.desc) && !isFunction(spec.desc)) {
      throw new TypeError(`${kind}: desc must be a string or function`)
    }
    if (spec.bag != null) {
      if (!isObject(spec.bag) || !Number.isSafeInteger(spec.bag.capacity) || spec.bag.capacity < 1) {
        throw new TypeError(`${kind}: bag.capacity must be a positive safe integer`)
      }
      if (spec.bag.accepts != null && !isFunction(spec.bag.accepts) && !Array.isArray(spec.bag.accepts)) {
        throw new TypeError(`${kind}: bag.accepts must be a function or an array of kinds`)
      }
    }
    return spec
  },
  mount() {
    return null
  },
  meta(arct, require, ...args) {
    if (require === 'hooks') {
      return {
        category: 'item',
        kind: arct.kind,
        hooks: Object.keys(arct).filter((name) => name.startsWith('on_'))
      }
    }
    if (require !== 'intro') return null
    return {
      category: 'item',
      kind: arct.kind,
      tags: [...(arct.tags ?? [])],
      traits: [...traitsOf(arct)],
      value: arct.value ?? 0,
      stackable: arct.stackable ?? false,
      usage: usageOf(arct),
      // 静态元数据，不校验它是否真在 usage 里：traits 贡献的动词要到运行时才并进来。
      action: arct.action ?? null,
      // 详情面板用的展示字段：描述 + 战斗数值。
      // desc 允许是函数（按实例 / 宿主动态生成），intro 是静态元数据，这里不调用它。
      desc: isFunction(arct.desc) ? null : (arct.desc ?? ''),
      min: arct.min ?? null,
      max: arct.max ?? null,
      armor: arct.armor ?? null,
      occupies: [...(arct.occupies ?? [])],
      fits: [...(arct.fits ?? [])]
    }
  },
  display: { glyph: '?', unicode: '?', color: '#cccccc' }
}

// ===== about item operations =====
export function createItem(world, itemArct, fields = {}) {
  const traits = normalizeTraits(Object.hasOwn(fields, 'traits') ? fields.traits : null, `${itemArct.kind ?? itemArct}: traits`) ?? []
  const item = { ...fields, traits, id: world.nextId(), kind: itemArct.kind ?? itemArct }
  // 背包的 contents 必须是实例自己的数组；不能挂在原型上被所有同类背包共用。
  if (itemArct.bag) item.contents = Array.isArray(fields.contents) ? [...fields.contents] : []
  Object.setPrototypeOf(item, itemArct)
  world.items ??= {}
  world.items[item.id] = item
  return item
}

export function removeItem(world, item) {
  $unmount(item, world.runtime)
  delete world.items[item.id]
}

const belongingsOf = (world, char) => char?.belongings ?? null

// 规则操作用 (world, char, item, ...)，旧调用的角色在最后，省略时取英雄。
// 以物品或 ID 开头才交换参数，显式传入空角色不能误操作英雄。
const legacyItemFirst = value => isString(value) || isNumber(value) ||
  (isObject(value) && (value.category === 'item' || (value.category == null && 'kind' in value && !('belongings' in value))))

const carriedArgs = (world, char, item) => legacyItemFirst(char)
  ? [item === undefined ? $hero(world) : item, char]
  : [char, item]

// 接受旧 ID，但拒绝其他局或读档前的同 ID 实例。
export const resolveItem = (world, ref) => {
  if (isObject(ref)) return world.items?.[ref.id] === ref ? ref : null
  return (isString(ref) || isNumber(ref)) ? world.items?.[ref] ?? null : null
}

// 正式背包：item.bag 是声明，contents 是实例自己的物品 id 数组。
// 旧的 capacity / acceptedKinds / contents 写法仍兼容，只是不会被当成 UI 里的背包标签。
export const isBagItem = (item) => !!item?.bag
export const bagCapacityOf = (item) => item?.bag?.capacity ?? item?.capacity ?? 0

export function bagAcceptsItem(container, item) {
  if (!container || !item || isBagItem(item)) return false
  const spec = container.bag
  if (!spec) return !container.acceptedKinds || container.acceptedKinds.includes(item.kind)
  if (typeof spec.accepts === 'function') return spec.accepts(item, container) === true
  if (Array.isArray(spec.accepts)) return spec.accepts.includes(item.kind)
  return true
}

const stackLimitOf = (item) => isNumber(item?.stackable) ? item.stackable : Infinity

function matchingStack(world, container, item) {
  if (!item?.stackable || !Array.isArray(container?.contents)) return null
  const limit = stackLimitOf(item)
  const quantity = item.quantity ?? 1
  for (const id of container.contents) {
    const stack = world.items?.[id]
    if (!stack || !stack.stackable || stack.kind !== item.kind) continue
    if ((stack.level ?? 0) !== (item.level ?? 0) || !!stack.cursed !== !!item.cursed) continue
    if ((stack.quantity ?? 1) + quantity <= limit) return stack
  }
  return null
}

function canAddToContainer(world, container, item) {
  if (!container || !item || container === item || !Array.isArray(container.contents)) return false
  if (!bagAcceptsItem(container, item)) return false
  return !!matchingStack(world, container, item) || container.contents.length < bagCapacityOf(container)
}

// 返回最终存放物品的实例：可能是新建的 item，也可能是被并进去的已有堆叠。
function addToContainerContents(world, container, item) {
  if (!canAddToContainer(world, container, item)) return null
  const stack = matchingStack(world, container, item)
  if (stack) {
    stack.quantity = (stack.quantity ?? 1) + (item.quantity ?? 1)
    removeItem(world, item)
    return stack
  }
  container.contents.push(item.id)
  return item
}

export const bagContentsOf = (world, bag) => {
  const container = bag && typeof bag === 'object' ? bag : world?.items?.[bag]
  return (container?.contents ?? []).map((id) => world?.items?.[id]).filter(Boolean)
}

// 第一个能接纳 item 的已携带背包，按普通背包里的顺序找。
export function findBagForItem(world, char, item) {
  ;[char, item] = carriedArgs(world, char, item)
  // 预判能否装下时也可传尚未实例化的物品原型。
  const target = isObject(item) ? item : resolveItem(world, item)
  if (!target || isBagItem(target)) return null
  for (const id of char?.belongings?.backpack ?? []) {
    const container = world?.items?.[id]
    if (!container || !isBagItem(container) || container.id === target.id) continue
    if (canAddToContainer(world, container, target)) return container
  }
  return null
}

// 物品在哪个已携带背包里；不在背包里返回 null。
export function findBagContaining(world, char, item) {
  ;[char, item] = carriedArgs(world, char, item)
  const itemId = isObject(item) ? resolveItem(world, item)?.id : item
  if (itemId == null) return null
  for (const id of char?.belongings?.backpack ?? []) {
    const container = world?.items?.[id]
    if (container && isBagItem(container) && container.contents?.includes(itemId)) return container
  }
  return null
}

// 获得新背包时，把普通背包里匹配的东西吸进去。
export function grabBagItems(world, char, container) {
  ;[char, container] = carriedArgs(world, char, container)
  container = resolveItem(world, container)
  if (!isBagItem(container)) return 0
  const backpack = belongingsOf(world, char)?.backpack
  if (!backpack?.includes(container.id)) return 0
  let moved = 0
  for (const id of [...backpack]) {
    if (id === container.id) continue
    const item = world.items?.[id]
    if (!item || isBagItem(item) || !canAddToContainer(world, container, item)) continue
    const stored = addToContainerContents(world, container, item)
    if (!stored) continue
    belongingsOf(world, char).backpack = belongingsOf(world, char).backpack.filter((entry) => entry !== id)
    moved++
  }
  return moved
}

// 普通背包容量 = 基础容量 + 携带的背包数。背包自己占掉的那一格由它带来的容量补上，
// 所以非背包物品可用格数仍等于基础容量（与参考版一致）。
const bagLimit = (world, char = $hero(world)) =>
  (world.bagCapacity ?? 20) + (char?.belongings?.backpack ?? [])
    .filter((id) => isBagItem(world.items?.[id])).length

export const bagLimitOf = (world, char = $hero(world)) => bagLimit(world, char)

export const removeFromBag = (world, char, item) => {
  ;[char, item] = carriedArgs(world, char, item)
  const id = isObject(item) ? resolveItem(world, item)?.id : item
  if (id == null) return
  const belongings = belongingsOf(world, char)
  if (belongings?.backpack) belongings.backpack = belongings.backpack.filter((x) => x !== id)
}

const clearSlots = (world, char, id) => {
  const belongings = belongingsOf(world, char)
  if (!belongings) return
  for (const slot of Object.keys(belongings)) {
    if (slot !== 'backpack' && belongings[slot] === id) belongings[slot] = null
  }
}

export function acquireItem(world, char, item, { onOverflow = null } = {}) {
  ;[char, item] = carriedArgs(world, char, item)
  item = resolveItem(world, item)
  const bag = belongingsOf(world, char)?.backpack
  if (!item || !bag) return false
  if (!isBagItem(item)) {
    const container = findBagForItem(world, char, item)
    if (container && addToContainerContents(world, container, item)) return true
  }
  const limit = isNumber(item.stackable) ? item.stackable : Infinity
  const stack = item.stackable && bag.map((id) => world.items[id]).find((e) => e.kind === item.kind && (e.level ?? 0) === (item.level ?? 0) && !!e.cursed === !!item.cursed && (e.quantity ?? 1) < limit)
  const original = item.quantity ?? 1
  let remaining = original
  // 背包自身带来一格容量；满包时仍应该能捡起一个新的背包。
  const capacity = bagLimit(world, char) + (isBagItem(item) ? 1 : 0)

  if (stack) {
    const count = Math.min(limit - (stack.quantity ?? 1), remaining)
    const hasOverflowHandler = isFunction(onOverflow)
    if (count > 0 && (bag.length < capacity || hasOverflowHandler)) {
      stack.quantity = (stack.quantity ?? 1) + count
      remaining -= count
      item.quantity = remaining
      if (remaining === 0) {
        removeItem(world, item)
        return true
      }
    }
  }

  if (bag.length >= capacity) {
    if (remaining < original && isFunction(onOverflow)) {
      onOverflow(item)
      return true
    }
    return false
  }
  bag.push(item.id)
  if (isBagItem(item)) grabBagItems(world, char, item)
  return true
}

// give(world, char, arct, fields?): Item | null。兼容 give(world, arct, fields?, char?)。
export function give(world, char, arct, fields) {
  if (legacyItemFirst(char)) {
    ;[char, arct, fields] = [fields === undefined ? $hero(world) : fields, char, arct]
  }
  const belongings = belongingsOf(world, char)
  if (!arct || !belongings?.backpack) return null
  const item = createItem(world, arct, fields)
  if (!isBagItem(item)) {
    const container = findBagForItem(world, char, item)
    if (container) {
      const stored = addToContainerContents(world, container, item)
      if (stored) {
        if (world.items[stored.id]) $mount(world, stored.kind, stored, world.runtime)
        return stored
      }
    }
  }
  belongings.backpack.push(item.id)
  $mount(world, item.kind, item, world.runtime)
  if (isBagItem(item)) grabBagItems(world, char, item)
  return item
}

export function equip(world, hero, item) {
  item = resolveItem(world, item)
  if (!item) return false
  const itemId = item.id
  const belongings = belongingsOf(world, hero)
  if (!belongings?.backpack) return false
  const slots = item?.occupies ?? (item?.fits?.length ? [item.fits.find((slot) => belongings[slot] == null) ?? item.fits[0]] : item?.slot ? [item.slot] : [])
  if (!slots.length || !belongings.backpack.includes(itemId)) return false
  const previousIds = [...new Set(slots.map((slot) => belongings[slot]).filter((id) => id != null))]
  if (previousIds.some((id) => world.items[id]?.cursed)) return false
  if ((hero.str ?? 0) < (item.str ?? 0)) return false
  if (belongings.backpack.length - 1 + previousIds.length > bagLimit(world, hero)) return false
  for (const id of previousIds) {
    const previous = world.items[id]
    clearSlots(world, hero, id)
    previous?.on_unequip?.(previous, world, { char: hero })
  }
  removeFromBag(world, hero, item)
  belongings.backpack.push(...previousIds)
  for (const slot of slots) belongings[slot] = itemId
  if (world.runtime?.bus) emit(world.runtime.bus, 'item:equipped', { world, runtime: world.runtime, endRun: world.runtime.endRun, hero, item, slots })
  item?.on_equip?.(item, world, { char: hero })
  return true
}

export function unequip(world, hero, slot) {
  const belongings = belongingsOf(world, hero)
  if (!belongings) return false
  const id = belongings[slot]
  if (id == null) return false
  const item = world.items[id]
  if (item?.cursed) return false
  if (belongings.backpack.length >= bagLimit(world, hero)) return false
  clearSlots(world, hero, id)
  item?.on_unequip?.(item, world, { char: hero })
  belongings.backpack.push(id)
  if (world.runtime?.bus) emit(world.runtime.bus, 'item:unequipped', { world, runtime: world.runtime, endRun: world.runtime.endRun, hero, item, slot })
  return true
}

// use(world, hero, item, { targetId, targetCell, usage }?): Promise<boolean>
// 旧位置参数 targetId 可以省略，仍要保留第五、六位的 targetCell / usage。
export async function use(world, hero, item, options, legacyCell, legacyUsage) {
  item = resolveItem(world, item)
  if (!item) return false
  const itemId = item.id
  const { targetId, targetCell, usage = 'use' } = isObject(options)
    ? options
    : { targetId: options, targetCell: legacyCell, usage: legacyUsage }
  const belongings = belongingsOf(world, hero)
  const equipped = Object.entries(belongings ?? {}).some(([slot, id]) => slot !== 'backpack' && id === itemId)
  const container = findBagContaining(world, hero, item)
  if (!(belongings?.backpack.includes(itemId) || (equipped && item.consumable === false) || container)) return false
  if (!usageOf(item, { world, char: hero }).includes(usage)) return false
  const hook = item?.[`on_${usage}`] ?? (usage === 'use' ? item?.on_use : null)
  const result = await hook?.(item, world, { char: hero, targetId, targetCell, usage })
  if (result !== true) return false
  return consume(world, hero, item)
}

function detachFromCarried(world, char, item) {
  const itemId = item.id
  const belongings = belongingsOf(world, char)
  if (belongings?.backpack?.includes(itemId)) {
    removeFromBag(world, char, item)
    return
  }
  const container = findBagContaining(world, char, item)
  if (container?.contents) container.contents = container.contents.filter((id) => id !== itemId)
}

function consume(world, char, item) {
  if (item.consumable === false) return true
  item.identified = true
  const registry = world.identification ??= {}
  registry[item.kind] = true
  if ((item.quantity ?? 1) > 1) item.quantity--
  else {
    detachFromCarried(world, char, item)
    removeItem(world, item)
  }
  return true
}

// 旧顺序为 (world, containerId, itemId, char?)。
function bagTransferArgs(world, char, container, item) {
  if (isNumber(char) || isString(char)) {
    ;[char, container, item] = [item === undefined ? $hero(world) : item, char, container]
  }
  return [char, resolveItem(world, container), resolveItem(world, item)]
}

export function storeInBag(world, char, container, item) {
  ;[char, container, item] = bagTransferArgs(world, char, container, item)
  const bag = belongingsOf(world, char)?.backpack
  if (!bag || !container?.contents || !item || container === item || !bag.includes(container.id) || !bag.includes(item.id)) return false
  if (!canAddToContainer(world, container, item)) return false
  removeFromBag(world, char, item)
  return !!addToContainerContents(world, container, item)
}

export function takeFromBag(world, char, container, item) {
  ;[char, container, item] = bagTransferArgs(world, char, container, item)
  const bag = belongingsOf(world, char)?.backpack
  if (!bag || !container || !item || !bag.includes(container.id) || !container.contents?.includes(item.id)) return false
  if (bag.length >= bagLimit(world, char)) return false
  container.contents = container.contents.filter((id) => id !== item.id)
  bag.push(item.id)
  return true
}
