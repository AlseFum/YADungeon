import test from 'node:test'
import assert from 'node:assert/strict'
import { on, STOP } from '../../lib/pipeline.js'
import { assemble, query } from '../api/index.js'

const start = () => assemble().newRun({ seed: 3, hero: true })

test('插入改道规则：同深度不同分支独立保存，按出口和指定格落位', () => {
  const rt = start()
  const { world } = rt
  const hero = query.heroOf(world)
  const home = hero.pos
  const events = []
  on(rt.bus, 'stairs:resolve', ctx => {
    assert.ok(Object.isFrozen(ctx.from))
    ctx.target = world.branch === 0
      ? { branch: 'secret', depth: 1, landing: 'exit' }
      : { branch: 0, depth: 1, landing: home }
  })
  on(rt.bus, 'stairs:enter', () => {
    assert.equal(world.curLevel.entities[hero.pos], hero)
    events.push(world.branch)
  })
  assert.equal(rt.actions.stairs.stairs(), true)
  assert.equal(hero.pos, world.curLevel.exit)
  assert.ok(world.levels['0:1'])
  assert.equal(rt.actions.stairs.stairs(), true)
  assert.equal(hero.pos, home)
  assert.deepEqual(Object.keys(world.levels), ['secret:1'])
  assert.deepEqual(events, ['secret', 0])
})

test('生成异常向外传播，原楼层仍可继续换层', () => {
  const rt = start()
  const region = rt.content.regions[0]
  const before = JSON.parse(rt.toSnapshot())
  on(rt.bus, 'stairs:resolve', ctx => { ctx.target.depth = 2 })
  rt.content.regions[0] = { ...region, steps() { throw new Error('生成失败') } }
  assert.throws(() => rt.actions.stairs.stairs(), /生成失败/)
  assert.deepEqual(JSON.parse(rt.toSnapshot()), before)
  rt.content.regions[0] = region
  assert.equal(rt.actions.stairs.stairs(), true)
})

test('leave 可取消；新层和旧层落点无效都保留原层、调度和快照', () => {
  const rt = start()
  const { world } = rt
  let cancel = true
  let invalid = true
  on(rt.bus, 'stairs:resolve', ctx => {
    ctx.target.depth = world.depth === 1 ? 2 : 1
    ctx.target.landing = invalid ? 999999 : 'entrance'
  })
  on(rt.bus, 'stairs:leave', () => cancel ? STOP : undefined)
  const unchanged = () => {
    const before = JSON.parse(rt.toSnapshot())
    const map = world.curLevel
    assert.equal(rt.actions.stairs.stairs(), false)
    assert.equal(world.curLevel, map)
    assert.deepEqual(JSON.parse(rt.toSnapshot()), before)
  }
  unchanged()
  cancel = false
  unchanged()
  invalid = false
  assert.equal(rt.actions.stairs.stairs(), true)
  invalid = true
  unchanged()
  invalid = false
  assert.equal(rt.actions.stairs.stairs(), true)
  assert.equal(world.depth, 1)
})
