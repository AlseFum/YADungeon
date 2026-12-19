import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble, COMMAND, REASON } from '../api/index.js'
import { defineSystem } from '../runtime/system.js'
import { handle } from '../runtime/action.js'
import { attack, talk, drop, systems } from '../systems/index.js'
import { dumpWorld } from '../world/world.js'
import { $hero } from '../world/ref.js'
import { on, STOP } from '../../lib/pipeline.js'

test('系统动作只有步骤数组，默认步骤在会话 bus 上只装一次', () => {
  const rt = assemble()
  assert.equal(rt.bus, rt.content.hooks)
  for (const system of systems) {
    for (const steps of Object.values(system.actions)) {
      assert.ok(Array.isArray(steps) && steps.length)
      for (const [point, fn] of steps) {
        if (fn) assert.equal(rt.bus.get(point).filter(entry => entry.fn === fn).length, 1)
      }
    }
  }
})

test('攻击按步骤运行，掷值后可改伤害，命中前可拦截，另一局不受影响', () => {
  const rt = assemble().newRun({ seed: 3, hero: true })
  const hero = $hero(rt.world)
  const target = { hp: 100, state: 'sleeping' }
  const trace = []
  on(rt.bus, 'attack:roll', ctx => {
    assert.ok(Number.isFinite(ctx.amount))
    ctx.amount = 7
    trace.push('roll')
  }, { order: 1 })
  on(rt.bus, 'attack:hit', ctx => {
    trace.push(ctx.amount)
    return STOP
  }, { order: -1 })
  assert.equal(attack(rt.world, hero, target), false)
  assert.deepEqual(trace, ['roll', 7])
  assert.equal(target.hp, 100)
  assert.equal(assemble().bus.get('attack:roll').length, 1)
})

test('单步丢弃也走管线，提前停止时物品留在背包', () => {
  const { bus, world } = assemble().newRun({ hero: true })
  const hero = $hero(world)
  const id = hero.belongings.backpack[0]
  on(bus, 'drop:place', () => STOP, { order: -1 })
  assert.equal(drop(world, hero, world.items[id]), false)
  assert.ok(hero.belongings.backpack.includes(id))
})

test('裁决之前被拦截也消费意图，异步交谈完成才触发行动结束', async () => {
  const { bus, world } = assemble().newRun({ hero: true })
  const trace = []
  const target = { async on_bump() { await Promise.resolve(); trace.push('talk') } }
  const char = { kind: 'hero', performAction: () => talk(world, char, target) }
  on(bus, 'action:adjudicate', ctx => ctx.action.cancel ? STOP : undefined, { order: -1 })
  on(bus, 'action:after', ctx => { trace.push(ctx.result) })
  world.pendingIntent = { cancel: true }
  assert.equal(await handle(null, char, world), false)
  assert.equal(world.pendingIntent, null)
  world.pendingIntent = { type: 'talk' }
  assert.equal(await handle(null, char, world), true)
  assert.deepEqual(trace, ['talk', true])
})

test('fields 仅用于持久化，保留英雄实例上的内容字段和原快照结构', () => {
  const rt = assemble().newRun({ hero: true })
  const hero = $hero(rt.world)
  rt.world.gold = 42
  hero.extra = 9
  Object.defineProperty(hero, 'belongings', { enumerable: false })
  const bare = dumpWorld(rt.world, [])
  assert.ok(!('gold' in bare))
  assert.ok(!('belongings' in bare.entities[hero.id]))
  const snapshot = rt.toSnapshot()
  const loaded = assemble().resumeRun(snapshot)
  assert.equal(loaded.world.gold, 42)
  assert.equal($hero(loaded.world).extra, 9)
  assert.deepEqual($hero(loaded.world).belongings, hero.belongings)
  assert.equal(JSON.parse(snapshot).pendingIntent, undefined)
})

test('仅公开声明的同名命令，内部动作不能从命令入口调用', async () => {
  const names = systems.flatMap(system => Object.keys(system.commands))
  assert.deepEqual(names.sort(), Object.values(COMMAND).sort())
  assert.throws(() => defineSystem({ name: 'test', commands: { missing: [] }, actions: {} }), /missing action/)
  const rt = assemble().newRun({ hero: true, seed: 3 })
  for (const type of ['step', 'wander', 'dropNear', 'handle']) {
    assert.equal((await rt.command({ type })).reason, REASON.UNKNOWN_COMMAND)
  }
})

test('命令监听可以异步拒绝，既不排意图也不推进调度', async () => {
  const rt = assemble().newRun({ hero: true, seed: 3 })
  const now = rt.scheduler.now
  on(rt.bus, 'move:destination', async ctx => {
    await Promise.resolve()
    ctx.reason = '无法移动'
    return STOP
  }, { order: -1 })
  assert.deepEqual(await rt.command({ type: 'move', dx: 1, dy: 0 }), {
    status: 'rejected', reason: '无法移动'
  })
  assert.equal(rt.scheduler.now, now)
  assert.equal(rt.world.pendingIntent, null)
})

test('裁决后按最终意图分派，空命令管线也能提交行动', async () => {
  const rt = assemble().newRun({ hero: true, seed: 3 })
  const hero = $hero(rt.world)
  let talked = false
  hero.on_bump = () => { talked = true }
  on(rt.bus, 'action:before', ctx => {
    if (ctx.actor === hero) ctx.action = { type: 'talk', id: hero.id }
  })
  const result = await rt.command({ type: 'wait' })
  assert.equal(result.turn.cost, 1)
  assert.equal(talked, true)
})

test('命令拒绝可以罚一回合，保留原因且不执行原动作或等待动作', async () => {
  const rt = assemble().newRun({ hero: true, seed: 3 })
  const hero = $hero(rt.world)
  const now = rt.scheduler.now
  const pos = hero.pos
  on(rt.bus, 'move:destination', ctx => ctx.reject('失足', { spendTurn: true }), { order: -1 })
  on(rt.bus, 'action:execute', ctx => {
    if (ctx.actor === hero) assert.fail('惩罚不能执行英雄动作')
  })
  const result = await rt.command({ type: 'move', dx: 1, dy: 0 })
  assert.equal(result.status, 'rejected')
  assert.equal(result.reason, '失足')
  assert.equal(result.turn.cost, 1)
  assert.equal(rt.scheduler.now, now + 1)
  assert.equal(hero.pos, pos)
  assert.equal(rt.world.pendingIntent, null)
})

test('会话接口按系统生成，读档后已取出的方法也访问新世界', () => {
  const rt = assemble().newRun({ hero: true, seed: 3 })
  const old = $hero(rt.world)
  const { entityAt } = rt.queries.move
  const { place } = rt.actions.move
  for (const system of systems) {
    assert.deepEqual(Object.keys(rt.actions[system.name]), Object.keys(system.actions))
    assert.deepEqual(Object.keys(rt.queries[system.name]), Object.keys(system.queries))
  }
  rt.resumeRun(rt.toSnapshot())
  const hero = $hero(rt.world)
  assert.notEqual(hero, old)
  assert.equal(place({ entity: hero, pos: hero.pos }), true)
  assert.equal(entityAt(hero.pos), hero)
})

test('跨系统调用经过监听器，等待异步动作，直接执行不排意图、不推进时间', async () => {
  const rt = assemble().newRun({ hero: true, seed: 3 })
  const hero = $hero(rt.world)
  const now = rt.scheduler.now
  const trace = []
  on(rt.bus, 'attack:check', ctx => {
    assert.equal(ctx.actions, rt.actions)
    assert.equal(ctx.queries.move.entityAt(hero.pos), hero)
    trace.push('attack')
    return STOP
  }, { order: -1 })
  on(rt.bus, 'talk:bump', async ctx => {
    await Promise.resolve()
    assert.equal(ctx.actions.combat.attack({ attacker: hero, defender: hero }), false)
    trace.push('talk')
  }, { order: -1 })
  const target = { on_bump() { trace.push('bump') } }
  assert.equal(await rt.actions.move.talk({ entity: hero, target }), true)
  assert.deepEqual(trace, ['attack', 'talk', 'bump'])
  assert.equal(rt.scheduler.now, now)
  assert.equal(rt.world.pendingIntent, null)
})
