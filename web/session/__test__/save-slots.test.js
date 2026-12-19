import 'fake-indexeddb/auto'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  backToTitle, bindQuickSlot, boot, deleteSave, dismissToast, game, heroOf,
  prepareNewRun, resumeRun, saveNow, startRun
} from '../game.js'
import { loadSave } from '../save.js'
import { quickSlotsKey } from '../storage.js'
import { loadQuickSlots } from '../quick-slots.js'

test('四个存档槽可并行开局，读档恢复各自的进度和快捷栏', async t => {
  const oldSlots = new Map([
    ['yadungeon.web.v2.quick-slots', '[10]'], ['yadungeon.web.v2.quick-slots:1', '[11]']
  ])
  const storage = new Map(oldSlots)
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
  assert.equal(game.saveSlots.length, 4)
  loadQuickSlots(1)
  assert.ok(game.quickSlots.every(id => id === null))

  assert.equal(startRun('11'), true)
  assert.equal(game.activeSaveId, 1)
  const hero = heroOf(game.world)
  const itemId = hero.belongings?.backpack?.[0] ?? Object.keys(game.world.items ?? {})[0]
  assert.ok(itemId != null, '首层应有可绑定的物品')
  assert.equal(bindQuickSlot(0, itemId), true)
  game.world.gold = 111
  assert.equal(await saveNow(), true)
  backToTitle()
  assert.equal(game.saveSlots[0].meta.gold, 111)
  assert.ok(hero.maxHp > 0)
  assert.equal(game.saveSlots[0].meta.maxHp, hero.maxHp)

  const firstWorld = game.world
  for (const slotId of [null, '', 'bad', 0, 5, true]) {
    assert.equal(prepareNewRun(slotId), false)
    assert.equal(startRun('99', slotId), false)
    assert.equal(await resumeRun(slotId), false)
  }
  assert.equal(game.screen, 'title')
  assert.equal(game.pendingSaveSlot, null)
  assert.equal(game.activeSaveId, 1)
  assert.equal(game.world, firstWorld)
  assert.equal(prepareNewRun(1), false)
  assert.equal(startRun('99', 1), false)
  assert.equal(prepareNewRun(), true)
  assert.equal(game.pendingSaveSlot, 2)
  assert.equal(startRun('22'), true)
  assert.equal(game.activeSaveId, 2)
  game.world.gold = 222
  assert.equal(await saveNow(), true)
  backToTitle()
  assert.equal(game.saveSlots[1].meta.gold, 222)
  assert.deepEqual(JSON.parse(storage.get(quickSlotsKey(2))), Array(game.quickSlots.length).fill(null))

  assert.equal(await resumeRun(1), true)
  assert.equal(game.activeSaveId, 1)
  assert.equal(game.world.gold, 111)
  assert.equal(heroOf(game.world).maxHp, hero.maxHp)
  assert.equal(game.quickSlots[0], itemId)
  backToTitle()

  assert.equal(await deleteSave(2), true)
  assert.equal(game.saveSlots[1].meta, null)
  assert.equal(storage.has(quickSlotsKey(2)), false)
  assert.equal(await loadSave(2), null)
  assert.ok((await loadSave(1)).gold === 111)

  assert.equal(await deleteSave(1), true)
  assert.equal(game.activeSaveId, null)
  assert.equal(game.saveSlots[0].meta, null)
  assert.equal(await loadSave(1), null)
  for (const [key, value] of oldSlots) assert.equal(storage.get(key), value)
})
