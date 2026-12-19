import test from 'node:test'
import assert from 'node:assert/strict'
import { Scheduler } from '../runtime/scheduler.js'

const make = () => {
  const scheduler = new Scheduler()
  const world = { now: 0, gameOver: false, win: false }
  scheduler.attach(world)
  const acts = []
  for (const id of ['a', 'b']) {
    scheduler.add(id, async (actor) => {
      acts.push(`${id}@${scheduler.now}`)
      actor.spend(1)
    }, { due: 0 })
  }
  return { scheduler, world, acts }
}

test('scheduler.tick：推进固定时间，处理边界之前的 actor', async () => {
  const { scheduler, world, acts } = make()
  const result = await scheduler.tick(1)
  assert.equal(result.cost, 1)
  assert.equal(result.complete, true)
  assert.equal(scheduler.now, 1)
  assert.equal(world.now, 1)
  assert.deepEqual(acts, ['a@0', 'b@0'])

  await scheduler.tick(1)
  assert.deepEqual(acts, ['a@0', 'b@0', 'a@1', 'b@1'])
  assert.equal(scheduler.now, 2)
})

test('scheduler.until：跑到指定 actor 成为当前 actor', async () => {
  const { scheduler, acts } = make()
  // b 从 0 挪到 5，让 a 在 b 之前行动；until(b) 应停在 b 的 due。
  scheduler.all.get('b').due = 5
  const result = await scheduler.until('b')
  assert.equal(result.complete, true)
  assert.equal(scheduler.now, 5)
  assert.deepEqual(acts, ['a@0', 'a@1', 'a@2', 'a@3', 'a@4', 'a@5'])
})

test('scheduler.until：stop 不满足时让目标 actor 先行动', async () => {
  const { scheduler, acts } = make()
  // stop=false 时目标 actor 会先行动；之后再次轮到它时 stop 才会被再次调用。
  let calls = 0
  const result = await scheduler.until('a', {
    stop: () => { calls += 1; return false },
    budget: 3
  })
  assert.equal(result.complete, false)
  assert.equal(calls, 2)
  assert.equal(acts.length, 3)
})
