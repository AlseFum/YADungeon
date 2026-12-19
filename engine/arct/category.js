import { isFunction, isNonEmptyString, isObject, isString } from '../../lib/type.js'
import { normalizeTraits } from './trait.js'

/*
  Category 是一个静态 Map，本身不加载任何具体类别。
  内建类别由 arct/index.js 在入口处用 declareCategory 注册。

  每个 entry 是一个普通对象，派生类别用 __proto__ 指向 base 类别：
    char / blob / plant / status -> entity，item / heap 没有 base。
  因此 arct 的原型链是 arct -> category -> base category；实例再指向 arct。

  五个成员：
    create(arct, fields)                建实例
    norm(spec)                          声明期校验 / 归一化
    mount(arct, instance, runtime)      声明时提供默认挂载函数，运行时可由 arct.defaultMount 显式调用
    meta(arct, require, ...args)        按 require 返回描述（intro / hooks / ……）
    display                             类别默认展示对象

  category 方法不使用 this，第一个参数始终是 arct。对外走 scope：
    scope.declare(categoryName, kind, spec)
    scope.create(kind, fields, ...args)
    scope.meta(kind, require, ...args)

  挂载不在 scope 上：用 ref.js 的 $mount(scope, kind, instance, runtime)。

  arct 自己定义了 create / mount / meta 时优先用自己的；签名保持一致。

  create / norm / meta 在派生类别里手写成“先调 base、再调自己”的闭包；
  缺省的成员由原型链继承。display 是对象，派生类别用 { ...base.display, ...own } 合并。

  类型：
    CategoryEntry = {
      category: string,
      base: CategoryEntry | null,
      create: Function,
      norm: Function, mount: Function,
      meta: Function,
      display: Record<string, any>
    }
    CategoryEntryInput = Omit<CategoryEntry, 'base'> & { base?: CategoryEntry | string | null }
    Category: Map<string, CategoryEntry>
*/

export const Category = new Map()

// base 可以是已注册的 entry，也可以是类别名；必须先注册。
const baseCategoryOf = (base) => {
  if (base == null) return null
  const entry = isString(base) ? Category.get(base) : isObject(base) ? base : null
  if (!entry || Category.get(entry.category) !== entry) {
    const name = isString(base) ? base : base?.category ?? String(base)
    throw new Error(`unknown base category: ${name}`)
  }
  return entry
}

// 新增一个类别。内建类别在 index.js 注册，后续扩展也走同一入口。
// declareCategory(spec: CategoryEntryInput): CategoryEntry
export function declareCategory(spec) {
  if (!isObject(spec)) throw new TypeError('declareCategory requires a category object')
  const category = spec.category
  if (!isNonEmptyString(category)) throw new TypeError('arct category must declare a non-empty category')
  if (Category.has(category)) throw new Error(`arct category already declared: ${category}`)

  const base = baseCategoryOf(spec.base)
  if (base) Object.setPrototypeOf(spec, base)
  spec.base = base

  for (const name of ['create', 'norm', 'mount', 'meta']) {
    if (!isFunction(spec[name])) throw new TypeError(`${category}: category must declare ${name}`)
  }
  if (!isObject(spec.display)) throw new TypeError(`${category}: category display must be an object`)
  // 只冻结类别自己声明的 traits；从 base 继承来的数组不复制成自有字段。
  if (Object.hasOwn(spec, 'traits') && spec.traits != null) {
    Object.defineProperty(spec, 'traits', {
      value: Object.freeze(normalizeTraits(spec.traits, `${category}: traits`)),
      enumerable: true, writable: false, configurable: false
    })
  }
  Category.set(category, spec)
  return spec
}
