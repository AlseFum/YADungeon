// 界面声明随内容装配，宿主负责渲染。View 与挂载项均按来源包命名。
export function compileUI(declarations, options = {}) {
  const views = Object.create(null)
  const slots = Object.create(null)
  for (const { pack, ui } of declarations) {
    for (const [name, view] of Object.entries(ui?.views ?? {})) {
      const id = `${pack}.${name}`
      if (views[id] || !name || !view || typeof view !== 'object') throw new Error(`无效或重复的页面 ${id}`)
      views[id] = { ...view, id, pack }
    }
    for (const [slot, entries] of Object.entries(ui?.slots ?? {})) {
      const list = slots[slot] ??= []
      if (!Array.isArray(entries)) throw new TypeError(`${pack} 的 ${slot} 需要挂载项数组`)
      for (const entry of entries) {
        const id = `${pack}.${entry?.id}`
        if (!entry?.id || list.some(item => item.id === id)) throw new Error(`无效或重复的挂载项 ${slot}/${id}`)
        list.push({ ...entry, id, pack })
      }
    }
  }
  const check = (id, source) => {
    if (id && !views[id]) throw new Error(`${source} 引用了不存在的页面 ${id}`)
  }
  for (const entries of Object.values(slots)) {
    for (const entry of entries) check(entry.view, entry.id)
    entries.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
  }
  for (const def of Object.values(options)) check(def.ui?.view, def.id)
  return { views, slots }
}
