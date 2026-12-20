import test from 'node:test'
import assert from 'node:assert/strict'
import { importLocalPack, localPacks, removeLocalPack, restoreLocalPacks } from '../local-packs.js'
import { packCatalog } from '../run-settings.js'
import { KEYS } from '../storage.js'
import { Packs } from '../../../engine/packs/registry.js'

test('本机 JSON 包：审批前无登记；仅同一份内容可恢复，移除即清除授权', async t => {
  const previous = globalThis.localStorage
  const storage = new Map()
  globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value)
  }
  const id = 'test-local-approval'
  const dataId = 'test-local-data'
  t.after(() => {
    Packs.delete(id)
    Packs.delete(dataId)
    if (previous) globalThis.localStorage = previous
    else delete globalThis.localStorage
  })
  const hookFactory = { localEffect: { rules: { amount: {} }, handler: '() => () => true' } }
  const raw = JSON.stringify({ id, hookFactory, digest: 'not-an-approval' })
  await assert.rejects(importLocalPack(raw, () => false))
  assert.equal(Packs.has(id), false)
  assert.deepEqual(localPacks(), [])
  await assert.rejects(importLocalPack('{"id":"core","item":{}}'), /同名/)
  const result = await importLocalPack(raw, request => {
    assert.deepEqual(request.hookFactory, hookFactory)
    assert.equal(Packs.has(id), false)
    return true
  })
  assert.equal(result.saved, true)
  assert.ok(packCatalog().some(p => p.id === id))
  assert.ok(localPacks()[0].digest)
  await assert.rejects(importLocalPack(raw), /同名/)
  Packs.delete(id)
  await restoreLocalPacks()
  assert.ok(Packs.has(id))
  Packs.delete(id)
  const rows = JSON.parse(storage.get(KEYS.localPacks))
  rows[0].json = raw.replace('true', 'false')
  storage.set(KEYS.localPacks, JSON.stringify(rows))
  await importLocalPack(JSON.stringify({ id: dataId, item: {} }))
  Packs.delete(dataId)
  await restoreLocalPacks()
  assert.equal(Packs.has(id), false)
  assert.match(localPacks()[0].error, /未授权/)
  assert.ok(Packs.has(dataId))
  removeLocalPack(id)
  assert.deepEqual(localPacks().map(row => row.id), [dataId])
})
