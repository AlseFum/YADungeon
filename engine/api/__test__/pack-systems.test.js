import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble, REASON } from '../index.js'
import { defineSystem } from '../content.js'
import { Packs } from '../../packs/registry.js'

function addPack(t, id, load) {
  Packs.set(id, { id, load })
  t.after(() => Packs.delete(id))
}

const counter = defineSystem({
  name: 'counter',
  fields: ['count'],
  queries: { total: world => world.count ?? 0 },
  commands: { count: [] },
  actions: {
    count: [['counter:add', ctx => {
      ctx.world.count = ctx.queries.counter.total() + 1
      ctx.result = true
    }]]
  }
})

test('多个包追加系统，缺省或空声明不影响内建系统和其他会话', async t => {
  addPack(t, 'counter', () => ({ systems: [null, counter] }))
  addPack(t, 'extra', () => ({ systems: [defineSystem({ name: 'extra', queries: { ok: () => true } })] }))
  addPack(t, 'empty', () => ({ systems: [false, {}] }))
  const manifest = ['core', 'counter', 'extra', 'empty']
  const rt = assemble({ manifest }).newRun({ hero: true, seed: 3 })
  const other = assemble().newRun({ hero: true, seed: 3 })
  assert.equal(rt.queries.extra.ok(), true)
  assert.equal(typeof rt.actions.combat.attack, 'function')
  assert.equal((await rt.command({ type: 'count' })).turn.cost, 1)
  assert.equal(rt.queries.counter.total(), 1)
  assert.equal(other.actions.counter, undefined)
  assert.equal((await other.command({ type: 'count' })).reason, REASON.UNKNOWN_COMMAND)
  const snapshot = rt.toSnapshot()
  const old = rt.content
  rt.resumeRun(snapshot)
  assert.equal(rt.content, old)
  assert.equal(rt.actions.counter.count(), true)
  assert.equal(rt.world.count, 2)
  other.resumeRun(snapshot, { manifest })
  assert.equal(other.queries.counter.total(), 1)
  other.newRun({ manifest: ['core'], hero: true })
  assert.equal(other.actions.counter, undefined)
  assert.equal(other.bus.has('counter:add'), false)
  assert.equal((await other.command({ type: 'count' })).reason, REASON.UNKNOWN_COMMAND)
})

test('开局和读档按顺序和包引用重组，旧监听器卸载，同一选择复用装配', async t => {
  const seen = []
  const listener = tag => () => ({ listeners: { 'wait:rest': () => { seen.push(tag) } } })
  addPack(t, 'first', listener(1))
  addPack(t, 'second', listener(2))
  const rt = assemble({ manifest: ['core', 'first', 'second'] }).newRun({ hero: true })
  const snapshot = rt.toSnapshot()
  await rt.command({ type: 'wait' })
  rt.newRun({ hero: true, manifest: ['core', 'second', 'first'] })
  await rt.command({ type: 'wait' })
  Packs.set('first', { id: 'first', load: listener(3) })
  rt.resumeRun(snapshot)
  await rt.command({ type: 'wait' })
  assert.deepEqual(seen, [1, 2, 2, 1, 2, 3])
  const { bus } = rt
  rt.newRun({ hero: true })
  assert.equal(rt.bus, bus)
})

test('系统冲突不覆盖旧会话', t => {
  addPack(t, 'conflict', () => ({ systems: [defineSystem({ name: 'move' })] }))
  const rt = assemble().newRun({ hero: true })
  const { world, bus } = rt
  assert.throws(() => rt.newRun({ manifest: ['core', 'conflict'] }), /duplicate system/)
  assert.equal(rt.world, world)
  assert.equal(rt.bus, bus)
})

test('追加系统不能占用工具命令或持久化运行期句柄', t => {
  addPack(t, 'bad-tool', () => ({ systems: [defineSystem({
    name: 'tool', commands: { spawn: [] }, actions: { spawn: [['tool:create']] }
  })] }))
  addPack(t, 'bad-field', () => ({ systems: [defineSystem({ name: 'bad', fields: ['runtime'] })] }))
  assert.throws(() => assemble({ manifest: ['bad-tool'] }), /duplicate tool command/)
  assert.throws(() => assemble({ manifest: ['bad-field'] }), /invalid system field/)
})
