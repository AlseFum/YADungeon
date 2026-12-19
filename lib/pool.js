// 分类权重池。定义可共享，调用方保存每个类别的 { count, drew: { [kind]: 次数 } }。
// plan 只计算候选，draw 通过外部 rng 先抽类别再抽条目，返回 { kind, state }。
import { resolveValue } from './resolve.js'

function defaultWeight(entry, drew, ctx) {
  const weight = resolveValue(entry.weight, [ctx], 1)
  return Math.max(0, weight - drew * (entry.reduce ?? 0))
}

function lookup(record, key) {
  return record != null && Object.hasOwn(record, key) ? record[key] : undefined
}

// 指定 category 可选隐藏类别，真名优先于别名。defaults 忽略历史且不消耗。
// 自定义 weightAt(entry, drew, ctx) 接管完整权重计算，包括递减规则。
export function plan(pool, state = {}, { category = null, defaults = false, weightAt = defaultWeight, ctx } = {}) {
  const table = pool?.categories ?? {}
  function buildCategory(name, spec) {
    const drew = defaults ? null : lookup(state, name)?.drew
    let weight = 0
    const entries = spec.entries.map(entry => {
      const value = weightAt(entry, lookup(drew, entry.kind) ?? 0, ctx)
      if (!Number.isFinite(value) || value < 0) throw new RangeError(`Invalid weight for ${name}/${entry.kind}`)
      weight += value
      return { ...entry, weight: value }
    })
    return { name, spec, entries, weight }
  }

  if (category != null) {
    const target = lookup(pool?.alias, category)
    const alias = !lookup(table, category) && target != null && lookup(table, target) ? target : category
    const spec = lookup(table, alias)
    return {
      alias,
      categories: spec ? [buildCategory(alias, spec)] : [],
      fallback: spec?.reset === 0 ? spec.fallback ?? null : null
    }
  }
  const categories = Object.entries(table)
    .filter(([, spec]) => spec.inPool !== false)
    .map(([name, spec]) => buildCategory(name, spec))
  return { alias: null, categories, fallback: null }
}

function consume(state, { name, spec }, kind) {
  const current = lookup(state, name)
  const count = (current?.count ?? 0) + 1
  if (spec.reset > 0 && count >= spec.reset) {
    return { ...state, [name]: { count: 0, drew: {} } }
  }
  const previous = current?.drew
  const drew = { ...previous, [kind]: (lookup(previous, kind) ?? 0) + 1 }
  return { ...state, [name]: { count, drew } }
}

export function draw(pool, state = {}, rng, options = {}) {
  if (!rng || typeof rng.pickWeighted !== 'function') throw new TypeError('draw requires rng.pickWeighted')
  const { categories, fallback } = plan(pool, state, options)
  const selected = rng.pickWeighted(categories)
  const entry = selected && rng.pickWeighted(selected.entries)
  if (!entry) return { kind: fallback, state }
  return {
    kind: entry.kind,
    state: options.defaults ? state : consume(state, selected, entry.kind)
  }
}
