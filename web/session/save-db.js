// 冒险存档库。每个存档槽各自保存主快照、摘要和按 branch:depth 拆分的楼层；
// 冒险历史在四槽之间共享。新存档使用独立数据库，旧库保持原样。
import { SAVE_SLOT_IDS } from './save-slots.js'

const DB_NAME = 'yadungeon.web.saves.v2'
const DB_VERSION = 1
const STORES = ['session', 'levels', 'saves', 'snapshots']
const SEP = '\u0000'
const levelPrefix = slotId => `${slotId}${SEP}`
const levelKey = (slotId, key) => `${levelPrefix(slotId)}${key}`

export const openSaveDB = () => new Promise((resolve, reject) => {
  const request = indexedDB.open(DB_NAME, DB_VERSION)
  let blocked = false
  request.onupgradeneeded = () => {
    const db = request.result
    for (const name of STORES) {
      if (!db.objectStoreNames.contains(name)) db.createObjectStore(name)
    }
  }
  request.onblocked = () => {
    blocked = true
    reject(new Error('存档数据库被其他页面占用'))
  }
  request.onerror = () => reject(request.error)
  request.onsuccess = () => {
    const db = request.result
    db.onversionchange = () => db.close()
    if (blocked) db.close()
    else resolve(db)
  }
})

// 所有请求在同一事务内发出，等待 complete 而非最后一个请求的 success。
const transact = (db, mode, issue) => new Promise((resolve, reject) => {
  const tx = db.transaction(STORES, mode)
  let result
  tx.oncomplete = () => resolve(result)
  tx.onabort = () => reject(tx.error ?? new Error('存档事务已取消'))
  tx.onerror = () => reject(tx.error ?? new Error('存档事务失败'))
  try {
    result = issue(
      tx.objectStore('session'),
      tx.objectStore('levels'),
      tx.objectStore('saves'),
      tx.objectStore('snapshots')
    )
  } catch (error) {
    tx.abort()
    reject(error)
  }
})

const deleteSlotLevels = (levels, slotId) => {
  const request = levels.getAllKeys()
  request.onsuccess = () => {
    const prefix = levelPrefix(slotId)
    for (const key of request.result) {
      if (typeof key === 'string' && key.startsWith(prefix)) levels.delete(key)
    }
  }
}

export const readSummary = async (db, slotIds = SAVE_SLOT_IDS) => {
  const [metas, history] = await transact(db, 'readonly', (session, levels, saves) => [
    slotIds.map(id => saves.get(id)),
    session.get('history')
  ])
  return {
    saves: metas.map((request, index) => ({ id: slotIds[index], meta: request.result ?? null })),
    history: history.result
  }
}

export const readSnapshot = async (db, slotId, { lazy = false } = {}) => {
  const [main, rows] = await transact(db, 'readonly', (session, levels, saves, snapshots) => [
    snapshots.get(slotId),
    lazy ? levels.getAllKeys() : levels.getAll()
  ])
  if (!main.result) return null
  const data = JSON.parse(main.result)
  const prefix = levelPrefix(slotId)
  data.levels = Object.fromEntries(lazy
    ? rows.result
      .filter(key => typeof key === 'string' && key.startsWith(prefix))
      .map(key => [key.slice(prefix.length), null])
    : rows.result
      .filter(row => row?.slotId === slotId)
      .map(row => [row.key, JSON.parse(row.raw)]))
  return data
}

export const readLevel = async (db, slotId, key) => {
  const request = await transact(db, 'readonly', (_, levels) => levels.get(levelKey(slotId, key)))
  return JSON.parse(request.result.raw)
}

export const writeSnapshot = (db, slotId, { raw, meta, changes, removed }) => transact(
  db, 'readwrite', (session, levels, saves, snapshots) => {
    saves.put(meta, slotId)
    snapshots.put(raw, slotId)
    const putChanges = () => {
      for (const row of changes) levels.put({ ...row, slotId }, levelKey(slotId, row.key))
    }
    if (!removed) {
      // 新局首次写入：先清空本槽旧楼层，再放新楼层，全部在同一事务里。
      const keys = levels.getAllKeys()
      keys.onsuccess = () => {
        const prefix = levelPrefix(slotId)
        for (const key of keys.result) {
          if (typeof key === 'string' && key.startsWith(prefix)) levels.delete(key)
        }
        putChanges()
      }
    } else {
      for (const key of removed) levels.delete(levelKey(slotId, key))
      putChanges()
    }
  }
)

export const finishRun = (db, slotId, history) => transact(
  db, 'readwrite', (session, levels, saves, snapshots) => {
    session.put(history, 'history')
    if (slotId == null) return
    saves.delete(slotId)
    snapshots.delete(slotId)
    deleteSlotLevels(levels, slotId)
  }
)

export const deleteSavedRun = (db, slotId) => transact(
  db, 'readwrite', (session, levels, saves, snapshots) => {
    saves.delete(slotId)
    snapshots.delete(slotId)
    deleteSlotLevels(levels, slotId)
  }
)
