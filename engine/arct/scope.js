import { define_hidden } from '../../lib/hidden.js'
import { isFunction, isNonEmptyString, isObject, isString } from '../../lib/type.js'
import { Category } from './category.js'
import { normalizeTraits } from './trait.js'

/*
  ArctScope 存放 arct，并提供按 kind 的声明 / 创建 / 描述入口：

    const arct = scope.declare('char', 'mob.rat', spec)
    const instance = scope.create('mob.rat', fields, ...)
    scope.meta('mob.rat', 'intro')
    scope.hero / scope['mob.rat']               // arct 就是自有属性
    scope.get('mob.rat') / scope.has('hero')    // 等价的方法调用
    scope.size / scope.keys() / [...scope]      // 只读遍历
    Object.getPrototypeOf(arct)                 // category

  挂载不在这一层：scope 只是注册表，挂载策略在声明时固定到 arct，
  调用方用 ref.js 的 $mount(scope, kind, instance, runtime)。

  category 只作为实现和原型，不直接对外用；norm 只在 declare 内部跑。

  原型链：
    instance -> arct -> category -> parent category

  存储：kind -> arct 直接是 scope 的自有属性（可枚举数据属性），没有内部的 Map。
  所以 scope.hero / scope['mob.rat'] 就是 arct 本身，Object.keys(scope) 就是全部 kind。
  方法都在原型上，不占 kind 名字；kind 若与原型成员重名，declare 会直接抛错。

  类型：
    ArctScope = {
      [kind: string]: Arct,                    // 数据属性
      declare(categoryName: string, kind: string, spec: any): Arct,
      get(kind: string): Arct | null,
      has(kind: string): boolean,
      keys() / values() / entries() / size     // 只读遍历
      create(kind: string, fields?: any, ...args: any[]): any,
      meta(kind: string, require: string, ...args: any[]): any
    }
*/

// arct.original 是 kind 字符串或已注册的 arct 对象；original 必须先声明。
function originalArctOf(scope, spec) {
  const raw = spec.original
  if (raw == null) return null
  const original = isString(raw)
    ? scope.get(raw)
    : isObject(raw) && scope.get(raw.kind) === raw ? raw : null
  if (!original) {
    const name = isString(raw) ? raw : raw?.kind ?? String(raw)
    throw new Error(`${spec.kind}: unknown original arct ${name}`)
  }
  if (original.kind === spec.kind) throw new Error(`${spec.kind}: arct cannot use itself as original`)
  return original
}

// 类别默认展示对象补到 arct.display 上；display 是函数（如 heap）时不动。
function applyDisplay(arct, category) {
  if (isFunction(arct.display) || !isObject(category.display)) return arct
  arct.display = isObject(arct.display) ? { ...category.display, ...arct.display } : { ...category.display }
  return arct
}

// 挂载策略只在声明时选一次。不同类别的 original 只共享标签，不能借用彼此的调度方式。
function bindLifecycle(arct, category, original) {
  const parent = original?.category === category.category ? original : category
  for (const key of ['mount', 'unmount']) {
    const hook = Object.hasOwn(arct, key) ? arct[key] : parent[key] ?? null
    if (hook !== null && !isFunction(hook)) throw new TypeError(`${arct.kind}: ${key} must be a function or null`)
    Object.defineProperty(arct, key, { value: hook, enumerable: false, writable: false, configurable: false })
  }
  define_hidden(arct, 'defaultMount', category.mount, { writable: false })
  define_hidden(arct, 'category', category.category, { writable: false })
}

// scope 原型上的名字不能拿来当 kind（否则属性会被方法遮住）。
const RESERVED = new Set(['declare', 'get', 'has', 'create', 'meta', 'size', 'keys', 'values', 'entries'])

export class ArctScope {
  // arct 直接挂在实例上，所以这里没有存储字段。

  // ---- 只读视图 ----
  get(kind) { return Object.hasOwn(this, kind) ? this[kind] : null }
  has(kind) { return Object.hasOwn(this, kind) }
  get size() { return Object.keys(this).length }
  keys() { return Object.keys(this) }
  values() { return Object.keys(this).map((kind) => this[kind]) }
  entries() { return Object.keys(this).map((kind) => [kind, this[kind]]) }
  [Symbol.iterator]() { return this.entries()[Symbol.iterator]() }

  // 声明一个 arct。kind 单独传，spec 里不用再写；original 必须先声明。
  declare(categoryName, kind, spec) {
    if (!isObject(spec)) throw new TypeError('declare requires an arct object')
    if (!isNonEmptyString(kind)) throw new TypeError('declare requires a non-empty kind')
    const category = Category.get(categoryName) ?? null
    if (!category) throw new Error(`unknown arct category: ${categoryName}`)

    const raw = { ...spec, kind }
    const original = originalArctOf(this, raw)
    const overrides = raw.overrides === true
    delete raw.overrides

    const arct = category.norm(raw) ?? raw
    if (!isObject(arct)) throw new TypeError(`${kind}: category norm must return an object`)

    // arct 自己的 traits 在声明期定下来；original / category 的标签查询时再合并。
    // 只处理自有字段：norm 若返回带 category 原型的对象，别把继承来的数组抄成自己的。
    const traits = Object.hasOwn(arct, 'traits') ? normalizeTraits(arct.traits, `${kind}: traits`) : null
    if (traits) {
      Object.defineProperty(arct, 'traits', {
        value: Object.freeze(traits), enumerable: true, writable: false, configurable: false
      })
    }

    bindLifecycle(arct, category, original)
    applyDisplay(arct, category)
    // arct 的 __proto__ 指向自己的 category；original 只作为引用保存，不拷贝字段。
    Object.setPrototypeOf(arct, category)
    define_hidden(arct, 'original', original, { writable: false })
    // norm 只在 declare 内部跑，不暴露到 arct 上。
    define_hidden(arct, 'norm', undefined)

    if (RESERVED.has(kind)) throw new Error(`kind 与 ArctScope 成员重名：${kind}`)
    if (Object.hasOwn(this, kind) && !overrides) console.warn(`arct re-declared: ${kind}; overriding`)
    Object.defineProperty(this, kind, { value: arct, enumerable: true, writable: true, configurable: true })
    return arct
  }

  // 按 kind 创建实例；arct 自己定义了 create 就用自己的，否则落回 category。
  create(kind, fields, ...args) {
    const arct = this.get(kind)
    if (!arct) throw new Error(`unknown arct: ${kind}`)
    return arct.create(arct, fields, ...args)
  }

  // 挂载不在 scope 里：挂载规则由 arct 决定，用 ref.js 的 $mount(scope, kind, instance, runtime)。

  // 按 kind 取描述；arct 自己的 meta 优先。
  meta(kind, require, ...args) {
    const arct = this.get(kind)
    if (!arct) throw new Error(`unknown arct: ${kind}`)
    return arct.meta(arct, require, ...args)
  }
}

// ===== about kind metadata =====
// 按 kind 找 arct 不在这里：用 ref.js 的 $arct(source, kind | entity | arct)。

// 某一类别下声明过的全部 kind，排序后返回。只读元数据，给补全 / 列表用。
// kindsOf(scope: ArctScope | null, category: string): string[]
export function kindsOf(scope, category) {
  if (!scope) return []
  const kinds = []
  for (const [kind, arct] of scope) {
    if (arct.category === category) kinds.push(kind)
  }
  return kinds.sort()
}
