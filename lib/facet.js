/*
  贡献者汇聚：多个 facet 各自给出一个值，一条 query 决定怎么把它们合成一个值。

  和 pipeline.js 是一对：
    pipeline —— N 个听众依次改同一份 ctx（pipe，有顺序、有叫停）
    facet    —— N 个贡献者各自算一个值再合并（fold，无顺序、无叫停）

    facets = createFacets()          一个独立的注册表；可同时存在多个，互不影响
    defineFacet(def)                 声明一个贡献者，返回 (obj, args?) => { value, source }
    defineQuery(name, combine)       声明一条查询，返回 (obj, args?) => 合并结果
    query.explain(obj, args?)        同样的合并，但附带每一份贡献

  契约六条：
    1. 参与关系只写在 facet 一侧（answers）。查询不列名单，名单是自动建的倒排索引。
    2. resolve 返回 undefined 表示弃权：这一份既不进合并，也不出现在 explain 里。
    3. FacetResult 只有两个字段 { value, source }，source 就是 facet 名。
    4. combine 是唯一决定「怎么合」的地方。facet 之间不互相知道，也不排序。
    5. facet 名全局唯一，重复声明抛错；query 可以重复声明（改 combine），已登记的贡献者不丢。
    6. resolve 的签名是 (obj, params, args, query)，第四条是 query 名。一个 facet 可以回答
       多条 query，靠它分辨。只给名字、不给查询函数 —— 免得某个 facet 反手去调别的查询绕成环。

  ---- 用法示例 ------------------------------------------------------------

  // 1) 一条查询，两个贡献者：一个常量，一个看标签上挂的参数
  const { defineFacet, defineQuery } = createFacets()
  defineFacet({ name: 'flammable', answers: ['fireVulnerability'], resolve: () => 1.5 })
  defineFacet({
    name: 'wet',
    answers: ['fireVulnerability'],
    resolve: (obj, params) => (params?.soggy ? 0.3 : 0.6)
  })
  const fireVulnerabilityOf = defineQuery('fireVulnerability', PRODUCT)

  fireVulnerabilityOf({ traits: ['flammable'] })                              // 1.5
  fireVulnerabilityOf({ traits: ['flammable', { name: 'wet', soggy: true }] }) // 0.44999999999999996
  fireVulnerabilityOf({ traits: [] })                                         // 1（没人贡献，PRODUCT 的中性值）

  // 2) 想看清是谁贡献的：explain 返回同一份 parts
  fireVulnerabilityOf.explain({ traits: ['flammable', 'wet'] })
  // { value: 0.8999999999999999,
  //   parts: [{ value: 1.5, source: 'flammable' }, { value: 0.6, source: 'wet' }] }

  // 3) 弃权：有标签但这次不该生效，返回 undefined
  defineFacet({ name: 'burning', answers: ['fireVulnerability'], resolve: () => undefined })
  fireVulnerabilityOf({ traits: ['flammable', 'burning'] }) // 1.5，burning 不进 parts

  // 4) 集合类查询：usage 是一串动词，不是关键词
  defineFacet({ name: 'use', answers: ['usage'], resolve: () => 'use' })
  defineFacet({ name: 'throwable', answers: ['usage'], resolve: () => 'throw' })
  const usageOf = defineQuery('usage', UNION)
  usageOf({ traits: ['throwable'] })  // ['throw']

  // 4b) 一个 facet 回答两条 query：第四参数告诉它这次是谁在问
  defineFacet({
    name: 'burnable',
    answers: ['fireVulnerability', 'damageType'],
    resolve: (obj, params, args, query) => (query === 'damageType' ? 'fire' : 1.5)
  })

  // 5) 谁定义了没人查、谁查了没人答
  const { dangling, empty } = facets.audit()
*/

// ---- 合成方式 ----
// 签名统一是 combine(entity, parts, args) => 任意值；parts 按 facet 声明顺序。

// SUM(entity, parts): number —— 没人贡献时 0
export const SUM = (entity, parts) => parts.reduce((acc, part) => acc + part.value, 0)

// PRODUCT(entity, parts): number —— 没人贡献时 1
export const PRODUCT = (entity, parts) => parts.reduce((acc, part) => acc * part.value, 1)

// MAX(entity, parts): number —— 没人贡献时 0
export const MAX = (entity, parts) => (parts.length === 0 ? 0 : Math.max(...parts.map((part) => part.value)))

// MIN(entity, parts): number —— 没人贡献时 0
export const MIN = (entity, parts) => (parts.length === 0 ? 0 : Math.min(...parts.map((part) => part.value)))

// FIRST(entity, parts): any —— 按声明顺序取第一个，没人贡献时 undefined
export const FIRST = (entity, parts) => (parts.length === 0 ? undefined : parts[0].value)

// UNION(entity, parts): any[] —— 把各份合并成一个去重数组，顺序按声明顺序
export const UNION = (entity, parts) => {
  const out = new Set()
  for (const part of parts) {
    for (const value of Array.isArray(part.value) ? part.value : [part.value]) out.add(value)
  }
  return [...out]
}

// ---- 标签 ----

// nameOf(entry: string | object): string | null
const nameOf = (entry) => (typeof entry === 'string' ? entry : entry?.name ?? null)

// 函数对象的 name 是只读的，要改成声明的名字只能走 defineProperty。
const rename = (fn, name) => Object.defineProperty(fn, 'name', { value: name, configurable: true })

// 默认读法：obj.traits 是字符串或 { name, ...参数 } 的数组；引擎里换成 traitsOf。
const traitsOfOwn = (obj) => (Array.isArray(obj?.traits) ? obj.traits : [])

// ---- 注册表 ----

// createFacets(options?): 一个独立的 facet / query 注册表
//   options.traitsOf(obj) => 标签数组，默认读 obj.traits
export function createFacets(options = {}) {
  const traitsOf = typeof options.traitsOf === 'function' ? options.traitsOf : traitsOfOwn
  const byQuery = new Map() // query 名 -> facet[]（倒排索引，自动维护）
  const byName = new Map() // facet 名 -> facet
  const declared = new Set() // 已 defineQuery 的名字；用来区分「占位」和「真声明」

  // paramsOf(obj, name): object | null —— 取这个标签上挂的参数
  const paramsOf = (obj, name) => {
    for (const entry of traitsOf(obj)) {
      if (typeof entry === 'object' && entry?.name === name) {
        const params = { ...entry }
        delete params.name
        return params
      }
    }
    return null
  }

  // facetsFor(obj, query): Facet[] —— 这条查询在这个对象上实际生效的贡献者
  // 按对象自己的标签反查 byName：成本只跟对象的标签数有关，跟注册表里有几个 facet 无关。
  // 早先是遍历 byQuery 的整张列表再筛标签，内容库里每多一个 trait 就要多走一格。
  // 顺序仍按声明顺序（合并结果对它敏感），所以命中后按 order 排一次；命中数等于标签数，很小。
  const facetsFor = (obj, query) => {
    const list = byQuery.get(query)
    if (!list?.length) return []
    const names = new Set()
    for (const entry of traitsOf(obj)) {
      const name = nameOf(entry)
      if (name) names.add(name)
    }
    const out = []
    for (const name of names) {
      const facet = byName.get(name)
      if (facet?.answers.includes(query)) out.push(facet)
    }
    if (out.length > 1) out.sort((a, b) => a.order - b.order)
    return out
  }

  // collect(obj, query, args): FacetResult[] —— 弃权的（value === undefined）不收
  const collect = (obj, query, args) => {
    const parts = []
    for (const facet of facetsFor(obj, query)) {
      const value = facet(obj, args, query).value
      if (value !== undefined) parts.push({ value, source: facet.name })
    }
    return parts
  }

  // defineFacet(def): (obj, args?) => FacetResult
  //   def = { name, answers: string[], resolve(obj, params, args, query) }
  const defineFacet = (def) => {
    const name = def?.name
    if (typeof name !== 'string' || name === '') throw new TypeError('defineFacet requires a non-empty name')
    if (byName.has(name)) throw new Error(`facet already defined: ${name}`)
    const answers = def.answers ?? []
    if (!Array.isArray(answers)) throw new TypeError(`${name}: answers must be an array of query names`)
    for (const query of answers) {
      if (typeof query !== 'string' || query === '') throw new TypeError(`${name}: answer must be a non-empty query name`)
    }
    if (typeof def.resolve !== 'function') throw new TypeError(`${name}: resolve must be a function`)

    const facet = (obj, args, query) => ({ value: def.resolve(obj, paramsOf(obj, name), args, query), source: name })
    rename(facet, name)
    facet.answers = Object.freeze([...answers])
    // 声明顺序：反查命中后靠它排序，保持和「遍历 byQuery 列表」完全一致的顺序。
    facet.order = byName.size
    byName.set(name, facet)
    for (const query of answers) {
      const list = byQuery.get(query)
      if (list) list.push(facet)
      else byQuery.set(query, [facet])
    }
    return facet
  }

  // defineQuery(name, combine): (obj, args?) => 合并结果
  //   重复声明会换掉 combine，但保留已登记的贡献者，方便在 REPL 里试。
  const defineQuery = (name, combine) => {
    if (typeof name !== 'string' || name === '') throw new TypeError('defineQuery requires a non-empty name')
    if (typeof combine !== 'function') throw new TypeError(`${name}: combine must be a function`)
    if (!byQuery.has(name)) byQuery.set(name, [])
    declared.add(name)

    const query = (obj, args) => combine(obj, collect(obj, name, args), args)
    rename(query, name)
    // query.facets(obj): 这条查询在 obj 上生效的贡献者
    query.facets = (obj) => facetsFor(obj, name)
    // query.explain(obj, args?): { value, parts }
    query.explain = (obj, args) => {
      const parts = collect(obj, name, args)
      return { value: combine(obj, parts, args), parts }
    }
    return query
  }

  // audit(): { dangling, empty }
  //   dangling —— facet 声明要回答的 query 没人定义（写了答案，没人问）
  //   empty    —— query 定义了但没有 facet 回答（问了，没人答）
  const audit = () => {
    const dangling = []
    for (const facet of byName.values()) {
      for (const query of facet.answers) {
        if (!declared.has(query)) dangling.push(`${facet.name} -> ${query}`)
      }
    }
    const empty = [...declared].filter((query) => !byQuery.get(query)?.length)
    return { dangling, empty }
  }

  return {
    defineFacet,
    defineQuery,
    facetsFor,
    paramsOf,
    audit,
    queries: () => [...declared],
    facets: () => [...byName.keys()]
  }
}