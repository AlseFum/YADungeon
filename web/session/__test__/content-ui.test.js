import 'fake-indexeddb/auto'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  act, backToTitle, boot, contentUI, dismissToast, game, previewSettings,
  resumeRun, runSettings, saveNow, saveRunSettings, startRun, updateRunOptions, viewContext
} from '../game.js'
import { loadSave } from '../save.js'

test('内容包草稿、会话弹窗、局内参数、切包读档与恢复', async t => {
  const storage = new Map()
  const previous = globalThis.localStorage
  globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key)
  }
  t.after(() => {
    dismissToast()
    if (previous) globalThis.localStorage = previous
    else delete globalThis.localStorage
  })
  await boot()
  const manifest = ['demo', 'core']
  const values = { 'demo.role': 'alchemist', 'demo.charges': 4 }
  assert.throws(() => previewSettings(['demo']), /地牢核心/)
  assert.deepEqual(runSettings().manifest, ['core', 'original'])
  saveRunSettings(manifest, values)
  startRun('3')
  assert.equal(game.world.demoCharges, 4)
  assert.equal(viewContext().open('demo.kit'), true)
  viewContext().close()
  const cancelled = act({ type: 'demoDistill' })
  assert.equal(game.modal.view, 'demo.kit')
  assert.equal(await saveNow(), false)
  viewContext().cancel()
  assert.equal((await cancelled).reason, 'cancel')
  assert.equal(game.world.demoCharges, 4)
  const pending = act({ type: 'demoDistill' })
  viewContext().submit('gold')
  assert.equal((await pending).turn.cost, 1)
  assert.equal(game.world.demoCharges, 3)
  updateRunOptions({ 'demo.showMeter': false })
  assert.equal(runSettings().values['demo.showMeter'], true)
  saveRunSettings(['core'], {})
  assert.ok(contentUI().views['demo.kit'])
  backToTitle()
  const snapshot = await loadSave()
  assert.ok(snapshot)
  assert.equal(await resumeRun(), false)
  assert.match(game.resumeError, /已保留原存档/)
  assert.deepEqual(await loadSave(), snapshot)
  saveRunSettings(manifest, values)
  assert.equal(await resumeRun(), true)
  assert.equal(game.world.options['demo.showMeter'], false)
  assert.equal(game.world.demoCharges, 3)
  saveRunSettings(['core'], {})
  startRun('4')
  assert.equal(contentUI().views['demo.kit'], undefined)
  assert.equal(contentUI().slots['hero.tabs'], undefined)
})
