import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble, traceGeneration } from '../index.js'
import { definePack, Packs } from '../../packs/index.js'
import { ROOMS, LAYOUTS, DECORATES, registerRoom } from '../../world/map/gen/registry.js'
import { T, defineTerrain } from '../../world/map/terrain.js'

test('原版追踪逐阶段快照与正式建图一致，不影响正在运行的世界与房型闭包', () => {
  const runtime = assemble().newRun({ seed: 4, hero: true })
  const before = runtime.toSnapshot()
  const nursery = ROOMS.get('room.nursery')
  for (const depth of [1, 5, 6, 10]) {
    const { frames, width, height, regionId } = traceGeneration({ seed: 1, depth })
    assert.equal(ROOMS.get('room.nursery'), nursery)
    assert.equal(runtime.toSnapshot(), before)
    assert.equal(regionId, 'original-dungeon')
    assert.deepEqual(frames.slice(0, 4).map(f => f.stage), ['rooms', 'layout', 'paint', 'markers'])
    assert.ok(frames[0].grid.every(tile => tile === T.WALL))
    assert.match(frames[0].params, /standard \d+×\d+/)
    assert.ok(frames.every(f => f.grid.length === width * height && f.rooms.length === frames[1].rooms.length))
    const last = frames.at(-1)
    if (depth === 6) {
      assert.ok(frames.filter(f => f.stage === 'fill').length >= 2)
      assert.ok(last.objects.some(obj => obj.category === 'char' && obj.kind === 'npc.shopkeeper'))
    }
    assert.deepEqual(JSON.parse(JSON.stringify(frames)), frames)
    const map = runtime.newRun({ seed: 1, depth }).world.curLevel
    assert.deepEqual(last.grid, map.grid)
    assert.equal(last.entrance, map.entrance)
    assert.equal(last.exit, map.exit)
    assert.deepEqual(last.rooms, map.rooms.map(({ x, y, w, h, type, index }) => ({ x, y, w, h, type, index })))
    runtime.resumeRun(before)
  }
})

test('隐式房间、无法落位、连续 fill 和纯 fn 都只执行一次', t => {
  const id = 'trace-examples'
  let count = 0
  const step = name => ({ name, fn(ctx) { ctx.map.grid[0] = ++count } })
  const cases = [
    [{ layout: 'rooms', count: 2 }],
    [{ room: 'standard', size: { w: 500, h: 1 } }, { room: 'standard', fill: [step('甲'), step('乙')] }, { layout: 'rooms' }],
    [step('自定义地图')]
  ]
  Packs.set(id, definePack({ id, load: () => ({ regions: [{ id, steps: world => cases[world.depth - 1] }] }) }))
  t.after(() => Packs.delete(id))
  const trace = depth => traceGeneration({ manifest: [id], depth }).frames
  assert.equal(trace(1)[0].rooms.length, 2)
  const frames = trace(2)
  assert.match(frames[0].params, /未落位/)
  assert.deepEqual(frames.filter(f => f.stage === 'fill').map(f => f.grid[0]), [1, 2])
  const custom = trace(3)
  assert.equal(custom.length, 1)
  assert.equal(custom[0].name, '自定义地图')
  assert.equal(count, 3)
})

test('生成中断也恢复地图注册表', t => {
  const id = 'trace-failure'
  Packs.set(id, definePack({ id, load() {
    registerRoom('standard', {})
    defineTerrain('TRACE_TEST')
    LAYOUTS.clear()
    DECORATES.clear()
    return { regions: [{ id, steps: [() => { throw new Error('生成中断') }] }] }
  } }))
  t.after(() => Packs.delete(id))
  const before = [ROOMS, LAYOUTS, DECORATES].map(table => new Map(table))
  assert.throws(() => traceGeneration({ manifest: [id] }), /生成中断/)
  assert.deepEqual([ROOMS, LAYOUTS, DECORATES], before)
  assert.equal(T.TRACE_TEST, undefined)
})
