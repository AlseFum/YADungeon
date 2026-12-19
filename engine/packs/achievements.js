import { on } from '../../lib/pipeline.js'

// 每个包贡献本局成就。check 判断这次事件是否计数，progress 可读取已有的单局统计。
export function installAchievements(content, pack, definitions) {
  for (const [key, def] of Object.entries(definitions)) {
    const id = `${pack}.${key}`
    const { name, description, icon, event, check, progress, target = 1 } = def
    if (!name || !event || !Number.isSafeInteger(target) || target < 1 ||
        (check != null && typeof check !== 'function') || (progress != null && typeof progress !== 'function')) {
      throw new Error(`无效的成就声明 ${id}`)
    }
    const entries = content.achievements ??= []
    if (entries.some(entry => entry.id === id)) throw new Error(`重复的成就 ${id}`)
    const entry = { id, name, description, icon, target }
    entries.push(entry)
    on(content.hooks, event, ctx => {
      const { world, runtime } = ctx
      const records = world.achievements ??= {}
      const old = records[id]
      if (old?.unlocked || (check && !check(ctx))) return
      const value = progress ? progress(ctx) : (old?.progress ?? 0) + 1
      if (!Number.isFinite(value) || value <= (old?.progress ?? 0)) return
      const record = records[id] = { progress: Math.min(target, value) }
      if (value < target) return
      Object.assign(record, { unlocked: true, depth: world.depth, turn: world.now })
      runtime.log?.(`成就达成 · ${name}`)
      runtime.app?.achievement?.(entry)
    }, { name: id, pack, order: 100 })
  }
}

export const achievementRows = (entries = [], records = {}) => entries.map(entry => ({
  ...entry, progress: 0, unlocked: false, ...records[entry.id]
}))
