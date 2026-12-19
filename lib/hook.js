/*
  具名钩子转换器：一张 name -> { make, rules } 的注册表 + 两个纯函数，零依赖（只借 argparse）。

    register(name, make, { rules })  登记具名工厂：make({ args, values, raw }) 返回目标函数。
                                     rules 是 parseOptions 的选项规格；不声明就只能用位置参数与 k=v。
    stringToFn(raw, where?)          序列化引用 -> 函数：函数原样；`name --k=v pos` 先 tokenize，
                                     再按登记的 rules 解析成 { args, values, raw } 交给工厂；
                                     工厂产出新闭包后把原始字符串记在闭包上（fn.rawString）。
    fnToString(fn)                   反查：读回 fn.rawString；无标记（内联 / native 函数）抛错。
    dumpFields(row) / loadFields(row)  整行字段的往返：具名钩子存 rawString，读档按名字还原。
    dumpTable(t) / loadTable(t)      id -> 行 的表（entities / items）整体换一份。

  参数不裸传 token：token 先由 argparse 结构化（--long / -x / 连写开关 / key=value / 位置参数），
  工厂拿到的是解析结果；未知选项、缺参数这类错误在转换期就暴露，不会拖到运行期。
  本模块不 import 任何内容 / 规则层；内置钩子由内容加载时注册。

  类型：
    register(name: string, make: (opts: { args: any[], values: Record<string, any>, raw: string }) => (...args: any[]) => any, options?: { rules?: Record<string, any> }): (opts: { args: any[], values: Record<string, any>, raw: string }) => (...args: any[]) => any
    stringToFn(raw: string | ((...args: any[]) => any) | null, where?: string): any
    fnToString(fn: any): any
    dumpFields(row: Record<string, any>): Record<string, any>
    loadFields(row: Record<string, any>): Record<string, any>
    dumpTable(table: Record<Id, any>): Record<Id, any>
    loadTable(table: Record<Id, any>): Record<Id, any>
    非函数 / 非字符串的输入由 stringToFn / fnToString 原样返回，所以这两处返回 any。
*/

import { parseOptions, tokenize } from './argparse.js'
import { each } from './each.js'
import { isFunction, isNonEmptyString, isObject, isString } from './type.js'

const HOOK_TRANSFORMER = new Map()

// 登记具名工厂；同名覆盖并告警。rules 缺省为空规格（只接受位置参数与 k=v）。
// register(name: string, make: (opts: { args: any[], values: Record<string, any>, raw: string }) => (...args: any[]) => any, options?: { rules?: Record<string, any> }): (opts: { args: any[], values: Record<string, any>, raw: string }) => (...args: any[]) => any
export function register(name, make, { rules = {} } = {}) {
  if (!isNonEmptyString(name)) throw new TypeError('hook name must be a non-empty string')
  if (!isFunction(make)) throw new TypeError(`${name}: hook must be a function`)
  if (!isObject(rules)) throw new TypeError(`${name}: rules must be an object`)
  if (HOOK_TRANSFORMER.has(name)) console.warn(`hook re-registered: ${name}; overriding`)
  HOOK_TRANSFORMER.set(name, { make, rules })
  return make
}

// 序列化引用 -> 函数：函数原样；字符串按登记的工厂解析，未知名字 / 解析失败都带 where 前缀抛错。
// stringToFn(raw: string | ((...args: any[]) => any) | null, where?: string): any
export function stringToFn(raw, where = 'hook') {
  if (isFunction(raw) || raw == null) return raw
  if (!isString(raw)) return raw
  let tokens
  try {
    tokens = tokenize(raw)
  } catch (error) {
    throw new Error(`${where}: ${error.message}`, { cause: error })
  }
  const [name, ...rest] = tokens
  const entry = HOOK_TRANSFORMER.get(name)
  if (!entry) throw new Error(`${where}: unknown hook "${name}"`)
  let parsed
  try {
    parsed = parseOptions(rest, entry.rules)
  } catch (error) {
    throw new Error(`${where}: ${error.message}`, { cause: error })
  }
  const fn = entry.make({ args: parsed.args, values: parsed.values, raw })
  if (!isFunction(fn)) throw new TypeError(`${where}: hook "${name}" must return a function`)
  fn.rawString = raw
  return fn
}

// 函数 -> 序列化引用：读回 stringToFn 记下的原始字符串；无标记抛错。
// fnToString(fn: any): any
export function fnToString(fn) {
  if (!isFunction(fn)) return fn
  if (fn.rawString == null) throw new Error('fnToString: function has no raw string')
  return fn.rawString
}

// ---------------------------------------------------------------- 字段 / 表的往返

// 实体、物品的自有字段里可能放着具名钩子（stringToFn 造出来的闭包，身上有 rawString）。
// 命名约定：钩子叫 on_xxx，另加 usage / react / peek 这几个特殊键。
// 存档把函数换成 rawString，读档只对这批键调 stringToFn——普通字符串字段原样留着。
const SPECIAL_HOOK_NAMES = new Set(['usage', 'react', 'peek'])
const isHookKey = (key) => key.startsWith('on_') || SPECIAL_HOOK_NAMES.has(key)

// dumpFields(row: object): object
export function dumpFields(row) {
  const out = { ...row }
  each(out, (value, key) => {
    if (isFunction(value)) out[key] = fnToString(value)
  })
  return out
}

// loadFields(row: object): object
export function loadFields(row) {
  const out = { ...row }
  each(out, (value, key) => {
    if (isHookKey(key) && isString(value)) out[key] = stringToFn(value, key)
  })
  return out
}

// dumpTable / loadTable：entities / items 这类 id -> 行 的表，整表换一份。
export function dumpTable(table) {
  const out = {}
  each(table, (row, id) => { out[id] = dumpFields(row) })
  return out
}

export function loadTable(table) {
  const out = {}
  each(table, (row, id) => { out[id] = loadFields(row) })
  return out
}
