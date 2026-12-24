// 本地存档槽、存档摘要和冒险历史。只读写浏览器存储，不推进世界。
import { MAX_HISTORY, getRuntime, game, heroOf, toast } from './state.js'
import { normalizeSaveSlot } from './save-slots.js'
import {
  openSaveDB, readSummary, readSnapshot, readLevel, writeSnapshot, finishRun, deleteSavedRun
} from './save-db.js'
import { forgetQuickSlots } from './quick-slots.js'

let db
let storageWarned = false
let pending = Promise.resolve()
const committedBySlot = new Map()
const generations = new Map()

const warn = () => {
  if (storageWarned) return
  storageWarned = true
  toast('无法写入本地存档或战绩，请检查浏览器存储权限和剩余空间', 'bad')
}

const historyOf = list => Array.isArray(list) ? list.slice(0, MAX_HISTORY) : []

export const saveMetaOf = slotId => game.saveSlots.find(slot => slot.id === slotId)?.meta ?? null

// 只有省略槽号时才自动选档。显式指定空槽或非法槽不能读到另一局。
export const resolveLoadSlot = slotId => {
  if (slotId !== undefined) return normalizeSaveSlot(slotId)
  const active = normalizeSaveSlot(game.activeSaveId)
  if (saveMetaOf(active)) return active
  return game.saveSlots.filter(slot => slot.meta)
    .sort((a, b) => (b.meta.savedAt ?? 0) - (a.meta.savedAt ?? 0))[0]?.id ?? null
}

const syncSaveSummary = () => {
  game.saveMeta = saveMetaOf(resolveLoadSlot())
  game.hasSave = !!game.saveMeta
}

const setSlotMeta = (slotId, meta) => {
  const slot = game.saveSlots.find(entry => entry.id === slotId)
  if (slot) slot.meta = meta ?? null
  syncSaveSummary()
}

const applySummary = summary => {
  for (const slot of game.saveSlots) slot.meta = summary.saves.find(entry => entry.id === slot.id)?.meta ?? null
  game.history = historyOf(summary.history)
  if (normalizeSaveSlot(game.activeSaveId) != null && !saveMetaOf(game.activeSaveId)) {
    game.activeSaveId = null
  }
  syncSaveSummary()
}

export const initStorage = async () => {
  await pending
  db?.close()
  db = null
  committedBySlot.clear()
  generations.clear()
  try {
    db = await openSaveDB()
    applySummary(await readSummary(db))
    storageWarned = false
  } catch {
    db?.close()
    db = null
    applySummary({ saves: [], history: [] })
    warn()
  }
}

// 启动新局时首次提交清空这一槽的旧层；读档成功后以刚读出的层引用为基准。
export const beginSave = (slotId, levels) => {
  const id = normalizeSaveSlot(slotId)
  if (id == null) throw new Error('无效的存档槽')
  game.activeSaveId = id
  generations.set(id, (generations.get(id) ?? 0) + 1)
  committedBySlot.set(id, levels ? new Map(Object.entries(levels)) : null)
  syncSaveSummary()
}

export const loadLevel = key => readLevel(db, normalizeSaveSlot(game.activeSaveId), key)

// loadSave(slotId?, { lazy }?): Promise<WorldSnapshot | null>
export const loadSave = async (slotId, { lazy = false } = {}) => {
  await pending
  const id = resolveLoadSlot(slotId)
  if (!db || id == null) return null
  return readSnapshot(db, id, { lazy })
}

function metaOf(world) {
  const hero = heroOf(world)
  return {
    depth: world.depth ?? 1,
    level: hero?.level ?? null,
    hp: hero?.hp ?? 0,
    maxHp: hero?.maxHp ?? 0,
    gold: world.gold ?? 0,
    turns: Math.round(world.now ?? 0),
    seed: world.rng?.seed ?? null,
    savedAt: Date.now()
  }
}

// 同一页面的写入按发起顺序提交，结算清档不会被更早的自动存档覆盖。
const enqueue = task => {
  pending = pending.then(async () => {
    if (!db) return false
    await task()
    storageWarned = false
    return true
  }).catch(() => {
    warn()
    return false
  })
  return pending
}

export const saveNow = async () => {
  const runtime = getRuntime()
  const slotId = normalizeSaveSlot(game.activeSaveId)
  if (!db || slotId == null || !runtime?.world || game.end || game.busy || game.modal || game.select) return false
  try {
    const raw = runtime.toSnapshot({ omitLevels: true })
    const meta = metaOf(runtime.world)
    const generation = generations.get(slotId) ?? 0
    const world = runtime.world
    const refs = new Map(Object.entries(world.levels ?? {}))
    const base = committedBySlot.get(slotId) ?? null
    const dirty = []
    for (const [key, level] of refs) {
      if (level && base?.get(key) !== level) dirty.push({ key, raw: JSON.stringify(level) })
    }
    return enqueue(async () => {
      if (generations.get(slotId) !== generation) return
      const current = committedBySlot.get(slotId) ?? null
      const removed = current && [...current.keys()].filter(key => !refs.has(key))
      const changes = dirty.filter(({ key }) => current?.get(key) !== refs.get(key))
      await writeSnapshot(db, slotId, { raw, meta, changes, removed })
      if (generations.get(slotId) !== generation) return
      // 已落盘的楼层只留索引。异步提交期间可能已回访或再次离层。
      if (normalizeSaveSlot(game.activeSaveId) === slotId) {
        for (const [key, level] of refs) {
          if (world.levels[key] === level && runtime.app?.loadLevel) world.levels[key] = null
          if (runtime.app?.loadLevel) refs.set(key, null)
        }
      }
      committedBySlot.set(slotId, refs)
      setSlotMeta(slotId, meta)
    })
  } catch {
    warn()
    return false
  }
}

export const deleteSave = async slotId => {
  const id = normalizeSaveSlot(slotId)
  if (id == null || !db) return false
  generations.set(id, (generations.get(id) ?? 0) + 1)
  const generation = generations.get(id)
  const wasActive = normalizeSaveSlot(game.activeSaveId) === id
  forgetQuickSlots(id)
  if (wasActive) {
    game.activeSaveId = null
  }
  committedBySlot.delete(id)
  setSlotMeta(id, null)
  const ok = await enqueue(() => deleteSavedRun(db, id))
  if (!ok) {
    try {
      const summary = await readSummary(db)
      applySummary(summary)
    } catch {
      warn()
    }
    return false
  }
  // 删除期间如果这个槽已经开始新冒险，不要抹掉新局的摘要。
  if (generations.get(id) === generation) setSlotMeta(id, null)
  return true
}

// UI 提供可独立回看的战绩；本局结束和清档是同一个数据库事务。
export const recordRun = entry => {
  const history = historyOf([entry, ...game.history])
  game.history = history
  const slotId = normalizeSaveSlot(game.activeSaveId)
  if (slotId != null) {
    generations.set(slotId, (generations.get(slotId) ?? 0) + 1)
    forgetQuickSlots(slotId)
    game.lastEndedSlot = slotId
    game.activeSaveId = null
    committedBySlot.delete(slotId)
    setSlotMeta(slotId, null)
  }
  return enqueue(() => finishRun(db, slotId, history))
}
