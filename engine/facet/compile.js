import { createFacets, UNION } from '../../lib/facet.js'
import { traitsOf } from '../arct/trait.js'

// 静态介绍没有 world。把查询表挂在本次编译产生的原型上，实例自然继承，存档不含此引用。
export const FACET_QUERIES = Symbol('facetQueries')

export function compileFacets(declarations, arcts) {
  const registry = createFacets({ traitsOf })
  const queries = Object.create(null)
  queries.usage = registry.defineQuery('usage', UNION)
  for (const { pack, facetQueries = {}, facets = [] } of declarations) {
    for (const [name, combine] of Object.entries(facetQueries)) {
      if (name in queries) throw new Error(`${pack}: duplicate facet query ${name}`)
      queries[name] = registry.defineQuery(name, combine)
    }
    if (!Array.isArray(facets)) throw new TypeError(`${pack}: facets must be an array`)
    for (const def of facets) registry.defineFacet(def)
  }
  const { dangling } = registry.audit()
  if (dangling.length) throw new Error(`未声明的 Facet 查询：${dangling.join('、')}`)
  Object.freeze(queries)
  for (const arct of arcts.values()) Object.defineProperty(arct, FACET_QUERIES, { value: queries })
  return queries
}

// 和系统查询一样，调用时才取当前世界。保留来源解释，供界面和调试器使用。
export function bindFacetQueries(runtime, queries) {
  const bound = Object.create(null)
  for (const [name, query] of Object.entries(queries)) {
    const wrap = fn => (obj, args) => fn(obj, { ...args, world: runtime.world })
    bound[name] = Object.assign(wrap(query), { explain: wrap(query.explain), facets: query.facets })
  }
  return bound
}
