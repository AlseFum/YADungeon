import { definePack } from './define.js'
import { Category } from '../arct/category.js'
import { isNonEmptyString, isObject, isString } from '../../lib/type.js'

/* 类型：
    defineJsonPack(json: string | object): Pack
    isJsonPackSpec(value: any): boolean
    JsonPackSpec = { id: string, [table: string]: any }
      除 id 外的键都是内容表（各 arct category / listeners …），
      resolveJsonDecl 把它们 desugar 成与 JS pack 的 load() 返回值同形的 decl；扩展字段由作者决定，故用 any。
*/

const JSON_META_KEYS = new Set(['id', 'label', 'description', 'requires', 'after', 'conflicts'])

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
  return definePack({
    ...spec,
    load: ({ arcts } = {}) => resolveJsonDecl(spec, arcts)
  })
}

// 判定一个值是不是 JSON pack 声明体（有 id + 至少一张内容表），用于 mod 发现时的归类。
// isJsonPackSpec(value: any): boolean
export function isJsonPackSpec(value) {
  if (!isObject(value) || !isString(value.id)) return false
  return Object.keys(value).some((key) => !JSON_META_KEYS.has(key))
}
