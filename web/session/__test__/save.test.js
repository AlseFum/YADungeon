import test from 'node:test'
import assert from 'node:assert/strict'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { assemble } from '../../../engine/api/index.js'
import { beginSave, deleteSave, loadLevel, initStorage, loadSave, recordRun, saveNow } from '../save.js'
import { openSaveDB, readSummary, writeSnapshot } from '../save-db.js'
import { dismissToast, game, setRuntime } from '../state.js'
import { KEYS } from '../storage.js'

const snapshot = { depth: 2, levels: { '0:1': { now: 12 } } }
const setup = t => {
  const local = new Map([
    ['yadungeon.web.v2.save', JSON.stringify(snapshot)], ['yadungeon.web.v2.save-meta', '{"depth":2}'],
    ['yadungeon.web.v2.history', '[{"won":true}]'], [KEYS.settings, '{}']
  ])
  const before = { localStorage: globalThis.localStorage, indexedDB: globalThis.indexedDB }
  globalThis.indexedDB = new IDBFactory()
  globalThis.localStorage = {
    getItem: key => local.get(key) ?? null,
    removeItem: key => local.delete(key)
  }
  t.after(() => {
    Object.assign(globalThis, before)
    dismissToast()
  })
  return local
}

const seedSlot = async () => {
  const db = await openSaveDB()
  assert.equal(db.name, 'yadungeon.web.saves.v2')
  await writeSnapshot(db, 1, {
    raw: JSON.stringify({ depth: snapshot.depth }), meta: { depth: snapshot.depth },
    changes: Object.entries(snapshot.levels).map(([key, level]) => ({ key, raw: JSON.stringify(level) }))
  })
  db.close()
  await initStorage()
}

test('存储不可用时不回退到旧 localStorage，恢复后仍仅访问新库', async t => {
  const local = setup(t)
  const before = new Map(local)
  const fail = t.mock.method(indexedDB, 'open', () => { throw new Error('unavailable') })
  await initStorage()
  assert.equal(await loadSave(1), null)
  assert.equal(game.hasSave, false)
  assert.deepEqual(game.history, [])
  fail.mock.restore()
  await initStorage()
  assert.deepEqual(local, before)
  assert.deepEqual(game.history, [])
  assert.equal(await loadSave(1), null)
})

test('具名 lazy 只读楼层索引，非法或空槽不回退', async t => {
  setup(t)
  await seedSlot()
  const lazy = { depth: 2, levels: { '0:1': null } }
  assert.deepEqual(await loadSave('1', { lazy: true }), lazy)
  assert.deepEqual(await loadSave(undefined, { lazy: true }), lazy)
  assert.deepEqual(await loadSave(), snapshot)
  assert.deepEqual(await loadSave(1, { lazy: false }), snapshot)
  for (const slotId of [true, false, null, '', 0, 1.5, 5, 'bad', 2]) {
    assert.equal(await loadSave(slotId), null)
  }
})

test('增量只写新引用、删除回访层，失败重试，结算与新局顺序提交', async t => {
  setup(t)
  await seedSlot()
  const world = await loadSave(1)
  setRuntime({ world, toSnapshot({ omitLevels }) {
    assert.ok(omitLevels)
    return JSON.stringify({ depth: world.depth })
  } })
  beginSave(1, world.levels)
  const writes = []
  const put = IDBObjectStore.prototype.put
  let fail = false
  t.mock.method(IDBObjectStore.prototype, 'put', function (value, key) {
    if (this.name === 'levels') {
      writes.push(String(key).split('\u0000')[1])
      if (fail) throw new Error('quota')
    }
    return put.call(this, value, key)
  })
  assert.equal(await saveNow(), true)
  assert.deepEqual(writes, [])
  world.depth = 3
  world.levels['0:2'] = { now: 21 }
  fail = true
  assert.equal(await saveNow(), false)
  assert.deepEqual(await loadSave(1), snapshot)
  fail = false
  const save = saveNow()
  world.levels['0:2'].now = 99
  delete world.levels['0:2']
  assert.equal(await save, true)
  assert.equal((await loadSave(1)).levels['0:2'].now, 21)
  world.depth = 2
  world.levels['0:1'] = { now: 35 }
  await saveNow()
  assert.deepEqual(writes, ['0:2', '0:2', '0:1'])
  assert.deepEqual(await loadSave(1), world)
  const entry = { ending: { data: { score: 5 } }, at: 12 }
  saveNow()
  await recordRun(entry)
  assert.equal(await loadSave(1), null)
  const db = await openSaveDB()
  assert.deepEqual((await readSummary(db)).history, [entry])
  db.close()
  beginSave(1)
  world.levels = {}
  world.depth = 1
  saveNow()
  assert.deepEqual(await loadSave(1), world)
})

test('多个存档槽隔离保存、结算和删除，历史全局保留', async t => {
  setup(t)
  await initStorage()
  assert.ok(game.saveSlots.every(slot => slot.meta == null))

  const first = assemble().newRun({ seed: 11, hero: true })
  first.world.gold = 111
  setRuntime(first)
  beginSave(1)
  assert.equal(await saveNow(), true)

  const second = assemble().newRun({ seed: 22, hero: true })
  second.world.gold = 222
  setRuntime(second)
  beginSave(2)
  assert.equal(await saveNow(), true)

  assert.equal(game.saveSlots[0].meta.seed, 11)
  assert.equal(game.saveSlots[1].meta.seed, 22)
  assert.equal((await loadSave(1)).gold, 111)
  assert.equal((await loadSave(2)).gold, 222)

  const entry = { won: false, depth: 9 }
  await recordRun(entry)
  assert.equal(game.activeSaveId, null)
  assert.equal(await loadSave(2), null)
  assert.equal((await loadSave(1)).gold, 111)
  assert.deepEqual(game.saveSlots.map(slot => !!slot.meta), [true, false, false, false])
  assert.deepEqual(game.history, [entry])

  assert.equal(await deleteSave(1), true)
  assert.equal(await loadSave(1), null)
  assert.ok(game.saveSlots.every(slot => slot.meta == null))
  const db = await openSaveDB()
  assert.deepEqual((await readSummary(db)).history, [entry])
  db.close()
})

test('旧 IndexedDB 快照、历史与暂停层保持原样，启动只打开新库', async t => {
  const local = setup(t)
  const before = new Map(local)
  const oldHistory = [{ won: true, depth: 10 }]
  const old = await new Promise((resolve, reject) => {
    const request = indexedDB.open('yadungeon.web', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('session')
      request.result.createObjectStore('levels')
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction(['session', 'levels'], 'readwrite')
      tx.objectStore('session').put(JSON.stringify({ depth: 3 }), 'snapshot')
      tx.objectStore('session').put({ depth: 3 }, 'meta')
      tx.objectStore('session').put(oldHistory, 'history')
      tx.objectStore('session').put(true, 'migrated')
      tx.objectStore('levels').put({ key: '0:2', raw: JSON.stringify({ now: 12 }) }, '0:2')
      tx.oncomplete = () => resolve(db)
      tx.onerror = () => reject(tx.error)
    }
  })

  t.after(() => old.close())
  const open = t.mock.method(indexedDB, 'open')
  await initStorage()
  assert.deepEqual(open.mock.calls.map(call => call.arguments[0]), ['yadungeon.web.saves.v2'])
  assert.equal(game.hasSave, false)
  assert.deepEqual(game.history, [])
  assert.equal(await loadSave(1), null)
  await seedSlot()
  assert.deepEqual(await loadSave(1), snapshot)
  assert.deepEqual(local, before)
  const tx = old.transaction(['session', 'levels'])
  const main = tx.objectStore('session').get('snapshot')
  const history = tx.objectStore('session').get('history')
  const levels = tx.objectStore('levels').get('0:2')
  await new Promise((resolve, reject) => {
    tx.oncomplete = resolve
    tx.onabort = () => reject(tx.error)
  })
  assert.deepEqual(JSON.parse(main.result), { depth: 3 })
  assert.deepEqual(history.result, oldHistory)
  assert.deepEqual(JSON.parse(levels.result.raw), { now: 12 })
})

test('十层往返：刷新只加载索引，读取失败留在原层，按需回访后正常结算', async t => {
  setup(t)
  await initStorage()
  const app = { loadLevel }
  const runtime = assemble({ app }).newRun({ seed: 1, hero: true })
  setRuntime(runtime)
  beginSave(1)
  for (let depth = 2; depth <= 10; depth++) {
    await runtime.command({ type: 'travel', dir: 1 })
    assert.equal(runtime.world.depth, depth)
    if (depth === 5) {
      const goo = Object.values(runtime.world.entities).find(entity => entity.kind === 'mob.goo')
      await runtime.command({ type: 'hurt', targetId: goo.id, amount: 999 })
    }
    if (depth === 10) {
      const tengu = Object.values(runtime.world.entities).find(entity => entity.kind === 'mob.tengu')
      await runtime.command({ type: 'hurt', targetId: tengu.id, amount: 999 })
    }
    assert.ok(await saveNow())
  }
  await runtime.command({ type: 'travel', dir: 1 })
  assert.equal(runtime.world.depth, 10)
  assert.equal(runtime.world.amulet, true)
  assert.ok(await saveNow())
  const raw = await loadSave(1, { lazy: true })
  assert.deepEqual(Object.values(raw.levels), Array(9).fill(null))
  const reads = []
  const resumed = assemble({ app: { async loadLevel(key) {
    reads.push(key)
    if (reads.length === 1) throw new Error('读取失败')
    return loadLevel(key)
  } } }).resumeRun(raw)
  setRuntime(resumed)
  beginSave(1, resumed.world.levels)
  assert.deepEqual(reads, [])
  await resumed.command({ type: 'travel', dir: -1 })
  assert.equal(resumed.world.depth, 10, '读取目标层失败应留在原层')
  await resumed.command({ type: 'travel', dir: -1 })
  assert.equal(resumed.world.depth, 9)
  assert.ok(await saveNow())
  for (let depth = 8; depth >= 1; depth--) {
    await resumed.command({ type: 'travel', dir: -1 })
    assert.equal(resumed.world.depth, depth)
    assert.ok(await saveNow())
    assert.ok(Object.values(resumed.world.levels).every(value => value === null))
  }
  assert.deepEqual(reads, ['0:9', '0:9', '0:8', '0:7', '0:6', '0:5', '0:4', '0:3', '0:2', '0:1'])
  await resumed.command({ type: 'travel', dir: -1 })
  assert.equal(resumed.world.ending.id, 'original.escape')
})
