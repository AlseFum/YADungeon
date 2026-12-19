import { isNonEmptyString, isObject } from '../../lib/type.js'

/*
  traits 是实体的能力标签，不是数据袋：
    entity.traits = ['flammable']       // 只写这个实例自己新增的标签
    arct.traits   = ['fleshy']          // 这个 kind 的标签
    category.traits = ['entity']        // 整个类别的标签

  实例读 traits 时不能只看自己的数组：arct 可能 original 了另一个 arct，
  arct 又沿 __proto__ 指向 category，所以有效标签是这条链的并集。

  这里仍然只存“标签”；burnTo / igniteChance 这类反应配置是普通字段，
  直接写在实例 / arct / category 上，用 traitValue() 沿同一条链取值。
  不要把它们塞进 traits，也不要新建 traitsData。

  类型：
    traitsOf(entity: object): Set<string>        // 新的 Set；调用方可随意改
    hasTrait(entity: object, trait: string): boolean
    traitValue(entity: object, name: string, fallback?: any): any
    addTrait(entity: object, trait: string): string[]
    removeTrait(entity: object, trait: string): boolean
    normalizeTraits(value: any, label?: string): string[] | null
*/

// arct 的原型链是静态的；按 arct 缓存“它和它所有祖先的标签”。
// 实例自己的 traits 是运行期数据，不进入这个缓存。
const inheritedCache = new WeakMap()

function isArct(value) {
  // declare 会给每个 arct 定义隐藏的自有 original（没有 original 时是 null）；
  // 实例没有这个自有字段。item / heap 也一样。
  return isObject(value) && Object.hasOwn(value, 'original') && Object.hasOwn(value, 'kind')
}

// 只看自有字段：实例没有 traits 时，value.traits 可能顺着原型读到 arct 的数组。
function ownTraits(value) {
  return isObject(value) && Object.hasOwn(value, 'traits') && Array.isArray(value.traits) ? value.traits : null
}

function collectInherited(arct) {
  const cached = inheritedCache.get(arct)
  if (cached) return cached

  const out = new Set()
  const seen = new Set()
  const visit = (node) => {
    if (!isObject(node) || node === Object.prototype || seen.has(node)) return
    seen.add(node)
    for (const trait of ownTraits(node) ?? []) out.add(trait)
    // original 是引用，不在原型链上；先看它，再看 category。
    if (Object.hasOwn(node, 'original') && node.original) visit(node.original)
    visit(Object.getPrototypeOf(node))
  }
  visit(arct)
  inheritedCache.set(arct, out)
  return out
}

// 实例的继承部分来自 arct；arct 自己的 traits 也在 collectInherited 里。
function inheritedFor(entity) {
  const proto = Object.getPrototypeOf(entity)
  return isObject(proto) && proto !== Object.prototype ? collectInherited(proto) : null
}

export function traitsOf(entity) {
  if (!isObject(entity)) return new Set()
  if (isArct(entity)) return new Set(collectInherited(entity))
  const inherited = inheritedFor(entity)
  const out = inherited ? new Set(inherited) : new Set()
  for (const trait of ownTraits(entity) ?? []) out.add(trait)
  return out
}

export function hasTrait(entity, trait) {
  if (!isObject(entity)) return false
  if (ownTraits(entity)?.includes(trait)) return true
  const inherited = isArct(entity) ? collectInherited(entity) : inheritedFor(entity)
  return inherited?.has(trait) ?? false
}

// 沿“实例自有字段 -> 实例 arct -> arct.original -> category”的顺序取第一个非 undefined 的值。
// 这只是字段查找；traits 的并集仍由 traitsOf 负责。
export function traitValue(entity, name, fallback = undefined) {
  if (!isObject(entity)) return fallback
  const seen = new Set()
  const visit = (node) => {
    if (!isObject(node) || node === Object.prototype || seen.has(node)) return undefined
    seen.add(node)
    if (Object.hasOwn(node, name) && node[name] !== undefined) return node[name]
    if (Object.hasOwn(node, 'original') && node.original) {
      const inherited = visit(node.original)
      if (inherited !== undefined) return inherited
    }
    return visit(Object.getPrototypeOf(node))
  }
  const value = visit(entity)
  return value === undefined ? fallback : value
}

// 实例新增 / 移除标签只改自己那一份；继承来的标签由 arct 决定，不能在这里删。
// 返回新的数组，避免把外部持有的数组原地改掉。
export function addTrait(entity, trait) {
  if (!isObject(entity)) throw new TypeError('addTrait requires an entity object')
  if (isArct(entity)) throw new TypeError('addTrait: arct traits are declared in content and immutable')
  const [valid] = normalizeTraits([trait], 'trait') ?? []
  const current = ownTraits(entity)
  if (current?.includes(valid) || hasTrait(entity, valid)) return current ? [...current] : []
  const next = [...(current ?? []), valid]
  // 用 defineProperty 而不是赋值：arct 上的 traits 是不可写的自有属性，
  // 直接赋值会被原型上的只读属性挡住，实例反而建不出自己的一份。
  Object.defineProperty(entity, 'traits', { value: next, enumerable: true, writable: true, configurable: true })
  return next
}

export function removeTrait(entity, trait) {
  if (!isObject(entity)) return false
  if (isArct(entity)) throw new TypeError('removeTrait: arct traits are declared in content and immutable')
  const current = ownTraits(entity)
  if (!current?.includes(trait)) return false
  Object.defineProperty(entity, 'traits', {
    value: current.filter((entry) => entry !== trait), enumerable: true, writable: true, configurable: true
  })
  return true
}

// 声明期 / 实例创建期共用：去重、拒绝非字符串和空串，返回新数组。
export function normalizeTraits(value, label = 'traits') {
  if (value == null) return null
  if (!Array.isArray(value)) throw new TypeError(`${label} must be an array of strings`)
  const traits = []
  for (const trait of value) {
    if (!isNonEmptyString(trait) || trait !== trait.trim()) {
      throw new TypeError(`${label} must contain non-empty strings without surrounding whitespace`)
    }
    if (traits.includes(trait)) throw new TypeError(`${label} must not contain duplicates: ${trait}`)
    traits.push(trait)
  }
  return traits
}
