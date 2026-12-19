import { isFunction, isNonEmptyString, isObject, isString } from '../../lib/type.js'

/* 类型：
    definePack(spec: PackSpec): Pack
    isPack(value: any): boolean
    PackSpec = { id: string, load?: (ctx: { content: Content, arcts: ArctScope, scope: ArctScope }) => any }
    Pack = Readonly<{ id: string, load: (ctx: any) => any }>
*/

// 依赖关系在 load 之前解析，标签与简介供宿主展示。
// load 可返回 Promise：同步路径 compileContent 会拒绝，异步路径用 compileContentAsync。
// definePack(spec: PackSpec): Pack
export function definePack(spec) {
  if (!isObject(spec) || !isNonEmptyString(spec.id)) throw new TypeError('pack must declare a non-empty id')
  if (spec.load != null && !isFunction(spec.load)) throw new TypeError(`${spec.id}: load must be a function`)
  const refs = key => {
    const ids = spec[key] ?? []
    if (!Array.isArray(ids) || !ids.every(isNonEmptyString)) throw new TypeError(`${spec.id}.${key} 应为内容包 ID 列表`)
    return Object.freeze([...new Set(ids)])
  }
  return Object.freeze({
    id: spec.id,
    label: spec.label ?? spec.id,
    description: spec.description ?? '',
    requires: refs('requires'),
    after: refs('after'),
    conflicts: refs('conflicts'),
    load: spec.load ?? (() => ({}))
  })
}

// 判定一个值是不是 pack：id + load。
// isPack(value: any): boolean
export const isPack = (value) => isObject(value) && isString(value.id) && isFunction(value.load)
