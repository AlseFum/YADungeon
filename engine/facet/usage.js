/*
  物品的「可用动词」：use / eat / throw ……

  两个来源合成一串动词：
    usage 字段   内容直接声明数组，或 (item, world, { char }) => 数组；老写法，照旧
    traits       标签自己贡献动词：throwable 给 throw、food 给 eat
  两边取并集去重，字段声明的排在前面。

  包在 load() 返回的 facets 中声明动词，编译前没有隐式注册。
*/

import { resolveValue } from '../../lib/resolve.js'
import { isFunction } from '../../lib/type.js'
import { FACET_QUERIES } from './compile.js'

// declareUsage(name, ...verbs): FacetSpec
export const declareUsage = (name, ...verbs) => ({ name, answers: ['usage'], resolve: () => verbs })

// 优先使用显式会话。静态元数据和无 world 的实例沿原型找到自己的查询表。
export const usageFromTraits = (item, ctx = {}) => {
  const content = ctx.content ?? ctx.world?.runtime?.content
  const queries = content ? content.facets : item?.[FACET_QUERIES]
  return queries?.usage(item, ctx) ?? []
}

// usageOf(item, { world, char }?): string[] —— 字段和标签的并集，永远返回数组
export const usageOf = (item, ctx = {}) => {
  const { world, char } = ctx
  // 函数式 usage 要 world 才能算；intro 那种静态元数据没有 world，就不调它。
  const raw = isFunction(item?.usage) && !world ? [] : resolveValue(item?.usage, [item, world, { char }], [])
  const declared = Array.isArray(raw) ? raw : [raw]
  const contributed = usageFromTraits(item, ctx)
  if (!contributed.length) return declared
  const out = [...declared]
  for (const verb of contributed) if (!out.includes(verb)) out.push(verb)
  return out
}