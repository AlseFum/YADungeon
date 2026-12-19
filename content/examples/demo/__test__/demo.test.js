import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble, query } from '../../../../engine/api/index.js'

const manifest = ['core', 'demo']
const inventory = r => query.inventoryOf(r.world).filter(item => item.kind.startsWith('item.demo-'))
const use = (r, kind) => r.command({ type: 'use', usage: 'use', itemId: inventory(r).find(item => item.kind === kind).id })

test('独立示例包不加载原版，自带地图、药箱与深层道具', async () => {
  const rt = assemble({ manifest }).newRun({ hero: true, seed: 1, options: { 'demo.role': 'alchemist', 'demo.charges': 4 } })
  assert.equal(rt.actions.alchemy, undefined)
  assert.equal(rt.content.arcts['item.potion'], undefined)
  assert.equal(rt.world.options['original.experimentMode'], undefined)
  assert.equal(rt.world.demoCharges, 4)
  assert.deepEqual(inventory(rt).map(item => item.kind).sort(), ['item.demo-compass', 'item.demo-potion', 'item.demo-seal'])
  assert.ok(rt.world.curLevel.rooms.length > 1)
  assert.ok(rt.world.curLevel.entrance >= 0)
  assert.ok(rt.world.curLevel.exit >= 0)
  assert.equal((await rt.command({ type: 'demoDistill' })).reason, 'cancel')
  assert.equal((await rt.command({ type: 'demoDistill', effect: 'gold' })).turn.cost, 1)
  assert.equal(rt.world.demoCharges, 3)
  assert.equal(rt.world.gold, 2)
  assert.equal(inventory(rt).filter(item => item.kind === 'item.demo-potion').length, 1)
})

test('探索者没有药箱，但仍有深层工具', async () => {
  const rt = assemble({ manifest }).newRun({ hero: true, seed: 1 })
  assert.equal(rt.world.options['demo.role'], 'wanderer')
  assert.deepEqual(inventory(rt).map(item => item.kind).sort(), ['item.demo-compass', 'item.demo-seal'])
  assert.equal((await rt.command({ type: 'demoDistill', effect: 'gold' })).status, 'rejected')
})

test('罗盘可取消、跳层、读档返回原地图', async () => {
  let answer
  const app = { modal: async () => answer ? { ok: true, value: answer } : { ok: false } }
  const rt = assemble({ manifest, app }).newRun({ hero: true, seed: 1 })
  const grid = Array.from(rt.world.curLevel.grid)
  await use(rt, 'item.demo-compass')
  assert.equal(rt.world.now, 0)
  assert.equal(rt.world.depth, 1)
  answer = 10000
  await use(rt, 'item.demo-compass')
  assert.equal(rt.world.depth, 10000)
  assert.deepEqual(Object.keys(rt.world.levels), ['0:1'])
  const resumed = assemble({ manifest, app }).resumeRun(rt.toSnapshot())
  answer = 1
  await use(resumed, 'item.demo-compass')
  assert.equal(resumed.world.depth, 1)
  assert.deepEqual(Array.from(resumed.world.curLevel.grid), grid)
})

for (const [value, outcome] of Object.entries({ summit: 'win', retreat: 'neutral', lost: 'loss' })) {
  test(`结局印章选择 ${value}`, async () => {
    const rt = assemble({ manifest, app: { modal: async () => ({ ok: true, value }) } }).newRun({ hero: true, seed: 1 })
    await use(rt, 'item.demo-seal')
    assert.equal(rt.world.ending.id, `demo.${value}`)
    assert.equal(rt.world.ending.outcome, outcome)
  })
}
