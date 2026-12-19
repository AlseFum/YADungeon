// 结局和追加统计各有独立命名空间；视图可用局部名，也可以引用其他包的完整 ID。
export function installEndings(content, pack, key, declarations) {
  if (!declarations || typeof declarations !== 'object' || Array.isArray(declarations)) {
    throw new TypeError(`${pack}.${key} must be an object`)
  }
  const table = content[key] ??= Object.create(null)
  for (const [local, spec] of Object.entries(declarations)) {
    const id = local.startsWith(`${pack}.`) ? local : `${pack}.${local}`
    if (!local.trim() || table[id]) throw new Error(`${key}: invalid or duplicate id ${id}`)
    if (key === 'endingCollectors') {
      const collect = typeof spec === 'function' ? spec : spec?.collect
      if (typeof collect !== 'function') throw new TypeError(`${id}: missing collect`)
      table[id] = { id, pack, collect }
      continue
    }
    if (!['win', 'loss', 'neutral'].includes(spec?.outcome)) throw new TypeError(`${id}: invalid outcome`)
    const { name = id, description = '', outcome, collect, ui = {} } = spec
    if (typeof name !== 'string' || typeof description !== 'string') throw new TypeError(`${id}: invalid name or description`)
    if (collect != null && typeof collect !== 'function') throw new TypeError(`${id}: invalid collect`)
    const { view = null, stats = [] } = ui
    if (view !== null && (typeof view !== 'string' || !view)) throw new TypeError(`${id}: invalid view`)
    if (!Array.isArray(stats) || stats.some(row => typeof row?.key !== 'string' || !row.key)) {
      throw new TypeError(`${id}: invalid stats`)
    }
    table[id] = { id, pack, name, description, outcome, collect, ui: {
      view: view && !view.includes('.') ? `${pack}.${view}` : view, stats
    } }
  }
}
