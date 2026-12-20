import { definePack } from './define.js'
import { hasPack, registerPack } from './registry.js'
import { checkFactories, compileHandlers } from './factories.js'
import { authorizeFactories } from './signature.js'
import { Category } from '../arct/category.js'
import { isNonEmptyString, isObject, isString } from '../../lib/type.js'

/* 类型：
    defineJsonPack(json: string | object): Pack
    isJsonPackSpec(value: any): boolean
    JsonPackSpec = { id: string, [table: string]: any }
      除 id 外的键都是内容表（各 arct category / listeners …），
      resolveJsonDecl 把它们 desugar 成与 JS pack 的 load() 返回值同形的 decl；扩展字段由作者决定，故用 any。
*/

const JSON_META_KEYS = new Set(['id', 'label', 'description', 'requires', 'after', 'conflicts', 'signatureSource'])

// 一条 JSON arct：extends 克隆已注册 arct（函数继承），display 做浅合并。
const resolveJsonArct = (spec, key, scope, category) => {
  const kind = spec.kind ?? key
  const base = spec.extends
  let arct
  if (base) {
    const template = scope?.get(base)
    if (!template) throw new Error(`json arct ${kind}: unknown template "${base}"`)
    arct = { ...template, kind }
    // 生命周期字段不可枚举，只有同类别模板可以沿用其挂载策略。
    if (template.category === category) {
      arct.mount = template.mount
      arct.unmount = template.unmount
    }
    for (const [name, value] of Object.entries(spec)) {
      if (name === 'kind' || name === 'extends') continue
      if (name === 'display' && isObject(value) && isObject(template[name])) {
        arct[name] = { ...template[name], ...value }
        if (value.unicode == null && value.glyph != null) arct.display.unicode = value.glyph
      } else {
        arct[name] = value
      }
    }
  } else {
    arct = { ...spec, kind }
  }
  return arct
}

// JSON pack 的声明体：arct category 逐条做结构 desugar；其余出现的字段全部原样保留。
const resolveJsonDecl = (spec, scope) => {
  const decl = {}
  for (const [name, value] of Object.entries(spec ?? {})) {
    if (JSON_META_KEYS.has(name)) continue
    if (!Category.has(name)) { decl[name] = value; continue }
    const resolved = {}
    for (const [key, arctSpec] of Object.entries(value ?? {})) resolved[key] = resolveJsonArct(arctSpec, key, scope, name)
    decl[name] = resolved
  }
  return decl
}

// 把一份 JSON（对象或字符串）变成一个 pack。模板从 content.arcts 解析。
// defineJsonPack(json: string | object): Pack
export function defineJsonPack(json) {
  const spec = isString(json) ? JSON.parse(json) : json
  if (!isObject(spec) || !isNonEmptyString(spec.id)) throw new TypeError('json pack must declare a non-empty id')
  if (Object.hasOwn(spec, 'hookFactory')) throw new TypeError(`${spec.id}: hookFactory 需要通过 installJsonPack 授权`)
  return jsonPack(spec)
}

function jsonPack(spec, factories) {
  return definePack({
    ...spec,
    load: ({ arcts } = {}) => {
      const decl = resolveJsonDecl(spec, arcts)
      if (factories) decl.hookFactory = factories
      return decl
    }
  })
}

// 外部导入只接受数据：在任何异步授权前固定副本，不能用包内字段提供信任根。
const freezeJson = (key, value) => {
  if (key === '__proto__' || (typeof value === 'number' && !Number.isFinite(value))) {
    throw new TypeError(`无效 JSON 字段：${key}`)
  }
  return Object.freeze(value)
}

export async function installJsonPack(json, { trustedKeys, approve } = {}) {
  const spec = JSON.parse(isString(json) ? json : JSON.stringify(json), freezeJson)
  if (!isJsonPackSpec(spec)) throw new TypeError('JSON 内容包需声明 id 和内容表')
  if ('signatureSource' in spec && !isNonEmptyString(spec.signatureSource)) {
    throw new TypeError(`${spec.id}.signatureSource 应为非空字符串`)
  }
  for (const field of ['label', 'description']) {
    if (field in spec && !isString(spec[field])) throw new TypeError(`${spec.id}.${field} 应为字符串`)
  }
  const checkId = () => {
    if (hasPack(spec.id) || spec.id in Object.prototype) throw new Error(`duplicate pack id: ${spec.id}`)
  }
  checkId()
  if (!Object.hasOwn(spec, 'hookFactory')) return registerPack(defineJsonPack(spec))
  const { hookFactory, ...data } = spec
  checkFactories(spec, hookFactory, true)
  await authorizeFactories(spec, { trustedKeys, approve })
  checkId()
  const pack = jsonPack(data, compileHandlers(spec))
  return registerPack(pack)
}

// 判定一个值是不是 JSON pack 声明体（有 id + 至少一张内容表），用于 mod 发现时的归类。
// isJsonPackSpec(value: any): boolean
export function isJsonPackSpec(value) {
  if (!isObject(value) || !isNonEmptyString(value.id)) return false
  return Object.keys(value).some((key) => !JSON_META_KEYS.has(key))
}
