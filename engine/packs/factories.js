import { register, stringToFn } from '../../lib/hook.js'
import { isNonEmptyString, isObject } from '../../lib/type.js'

// 与 hook.js 一样全局注册；记录包对象而非可伪造的 id，重复装配不重复注册。
const owners = new Map()
const namePattern = /^[^\s'"\\]+$/

const checkRules = (rules, where) => {
  if (!isObject(rules)) throw new TypeError(`${where}.rules 应为对象`)
  const shorts = new Set()
  for (const [key, rule] of Object.entries(rules)) {
    const error = () => new TypeError(`${where}.rules.${key} 参数规则无效或短名重复`)
    if (!key || key in Object.prototype || /[\s=]/.test(key)) throw error()
    if (rule === true) continue
    if (typeof rule !== 'string') {
      if (!isObject(rule) || Object.keys(rule).some(k => !['short', 'repeat', 'split'].includes(k))) throw error()
      if ('repeat' in rule && typeof rule.repeat !== 'boolean') throw error()
      if ('split' in rule && !isNonEmptyString(rule.split)) throw error()
      if (!('short' in rule)) continue
    }
    const short = typeof rule === 'string' ? rule : rule.short
    if (typeof short !== 'string' || !/^[^\d\s-]$/.test(short) || shorts.has(short)) throw error()
    shorts.add(short)
  }
}

export const checkFactories = (pack, table, json = false) => {
  if (!isObject(table)) throw new TypeError(`${pack.id}.hookFactory 应为对象`)
  for (const [name, entry] of Object.entries(table)) {
    const where = `${pack.id}.hookFactory.${name}`
    if (!namePattern.test(name) || name in Object.prototype) throw new TypeError(`${where} 名称无效`)
    const owner = owners.get(name)
    if (owner && owner !== pack) throw new Error(`${where}: hook factory conflict (${owner.id})`)
    if (!json && typeof entry === 'function') continue
    if (!isObject(entry) || !(json ? isNonEmptyString(entry.handler) : typeof entry.handler === 'function')) {
      throw new TypeError(`${where}.handler 应为${json ? 'JS 源码字符串' : '函数'}`)
    }
    if (json && 'signature' in entry && typeof entry.signature !== 'string') {
      throw new TypeError(`${where}.signature 应为字符串`)
    }
    if ('rules' in entry) checkRules(entry.rules, where)
  }
}

// 仅限已经获准的受信任脚本。严格模式和空 this 不是沙箱。
const receiver = Object.freeze(Object.create(null))
export function compileHandlers(spec) {
  return Object.fromEntries(Object.entries(spec.hookFactory).map(([name, { handler, rules }]) => {
    const where = `${spec.id}.hookFactory.${name}`
    let build
    try {
      build = new Function(`"use strict"; return (\n${handler}\n)`)
    } catch (error) {
      throw new SyntaxError(`${where}: ${error.message}`, { cause: error })
    }
    // 只做语法检查，不在导入时执行表达式。
    let factory
    const make = opts => {
      factory ??= build.call(receiver)
      if (typeof factory !== 'function') throw new TypeError(`${where}: handler 必须产生函数`)
      return Reflect.apply(factory, receiver, [opts])
    }
    return [name, { handler: make, rules: rules ?? {} }]
  }))
}

export const installFactories = (pack, table) => {
  if (table === undefined) return
  checkFactories(pack, table)
  for (const [name, entry] of Object.entries(table)) {
    if (owners.has(name)) continue
    const fn = typeof entry === 'function' ? entry : entry.handler
    register(name, fn, { rules: typeof entry === 'function' ? {} : entry.rules })
    owners.set(name, pack)
  }
}

// usage 可以是单个动词，desc / texture 也可直接是文本，不能当成钩子。
const hookNames = new Set(['mount', 'unmount', 'chooseAction', 'performAction', 'may_act', 'may_active', 'canUse', 'peek'])
export function resolveHooks(spec, where) {
  let result = spec
  for (const [key, value] of Object.entries(spec)) {
    if (typeof value !== 'string' || !(key.startsWith('on_') || hookNames.has(key))) continue
    if (result === spec) result = { ...spec }
    result[key] = stringToFn(value, `${where}.${key}`)
  }
  return result
}
