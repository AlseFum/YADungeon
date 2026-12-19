import test from 'node:test'
import assert from 'node:assert/strict'

import { createRuntime } from '../runtime/runtime.js'
import { ArctScope } from '../arct/scope.js'
import { createChar } from '../arct/char.js'
import { spawnEntity } from '../arct/entity.js'
import { attachInstances, buildLevel, restoreLevel, stashLevel } from '../world/world.js'
import { placeEntity } from '../systems/move.js'
import { passable } from '../world/map/terrain.js'
import { $mount } from '../world/ref.js'

/*
  存档 / 读档 / 换层的回归测试：存档只存数据，恢复要把「行为」重新接回去。
    · 原型：按 kind 查 arct 并挂回 __proto__；
    · 调度：按 kind 走 $mount，due / order 复原；
    · 时间：scheduler.now 是唯一真相源，world.now 只是镜像。
  这里全部用手写 arct，不经过 content 编译。
*/

const MOB = 'mob.test-rat'
const HERO = 'hero'

function makeContent() {
  const arcts = new ArctScope()
  arcts.declare('char', MOB, {
    maxHp: 5,
    display: { name: '测试鼠', glyph: 'r', color: '#fff' },
    purposeAction: () => ({ type: 'wander' }),
    doAction: () => true
  })
  arcts.declare('char', HERO, {
    maxHp: 10,
    display: { name: '英雄', glyph: '@', color: '#fff' },
    purposeAction: () => null,
    doAction: () => true
  })
  return { arcts, hooks: null, loot: {} }
}

// 造一局：一张空图 + 英雄 + 一只鼠，都进调度。
function makeRun(seed = 1) {
  const content = makeContent()
  const runtime = createRuntime({ content, packs: [] })
  runtime.newRun({ seed, width: 24, height: 14 })
  const world = runtime.world
  const freeCell = () => {
    for (let pos = 0; pos < world.curLevel.grid.length; pos++) {
      if (passable(world.curLevel, pos) && !world.curLevel.entities[pos]) return pos
    }
    throw new Error('no free cell')
  }
  const hero = createChar(world, content.arcts[HERO], { hp: 10 })
  world.heroId = hero.id
  placeEntity(world, hero, freeCell())
  $mount(content, HERO, hero, runtime)
  const rat = createChar(world, content.arcts[MOB], { hp: 5 })
  placeEntity(world, rat, freeCell())
  $mount(content, MOB, rat, runtime)
  return { runtime, world, content, hero, rat }
}

// 跑几步（英雄 doAction 返回 true，不会改变位置），让时间往前走。
async function tick(runtime, steps = 3) {
  await runtime.scheduler.process(null, steps)
}

test('读档：原型、调度、时间都复原', async () => {
  const { runtime, world, content, hero, rat } = makeRun()
  await tick(runtime, 3)
  assert.ok(runtime.scheduler.now > 0, '时间应该推进了')

  const before = {
    now: runtime.scheduler.now,
    worldNow: world.now,
    due: [hero.due, rat.due],
    order: [hero.order, rat.order]
  }
  const snapshot = JSON.parse(runtime.toSnapshot())

  const resumed = createRuntime({ content, packs: [] })
  resumed.resumeRun(snapshot)
  const world2 = resumed.world
  const hero2 = world2.entities[world2.heroId]
  const rat2 = Object.values(world2.entities).find((entity) => entity.kind === MOB)

  // 原型：实例重新指向 arct，钩子从 arct 读得到
  assert.equal(Object.getPrototypeOf(hero2)?.kind, HERO)
  assert.equal(typeof hero2.doAction, 'function')
  assert.equal(typeof rat2.doAction, 'function')

  // 调度：每个实体都有自己的 actor，due / order 与存档一致
  assert.equal(resumed.scheduler.all.size, 2)
  assert.deepEqual([hero2.due, rat2.due], before.due)
  assert.deepEqual([hero2.order, rat2.order], before.order)

  // 时间：scheduler.now 复原，world.now 是它的镜像
  assert.equal(resumed.scheduler.now, before.now)
  assert.equal(world2.now, before.now)

  // 读档后世界还能继续走
  const step = await resumed.scheduler.process(null, 2)
  assert.ok(step.steps > 0, '读档后调度器应该能继续推进')
  assert.equal(world2.now, resumed.scheduler.now, 'world.now 跟着 scheduler.now 走')
})

test('换层：离开的实体退出调度，回来时重新挂上并按暂停时长平移 due', async () => {
  const { runtime, world, hero, rat } = makeRun()
  await tick(runtime, 2)
  const leftAt = runtime.scheduler.now

  stashLevel(world)
  assert.equal(runtime.scheduler.all.size, 0, '暂停层里没有时间：调度器清空')
  assert.ok(!world.entities[rat.id], '留下层的实体不留在 world.entities')
  assert.ok(world.entities[hero.id], '英雄常驻')

  world.depth = 2
  buildLevel(runtime, world)
  attachInstances(world, runtime)
  assert.equal(runtime.scheduler.all.size, 1, '新层只有英雄在调度')

  // 时间往前走一点，回到第一层
  runtime.scheduler.now = leftAt + 5
  runtime.scheduler.syncNow()
  const stored = world.levels['0:1']
  const storedDue = stored.entities[rat.id].due
  world.depth = 1
  assert.equal(restoreLevel(world), true)
  attachInstances(world, runtime)

  const back = world.entities[rat.id]
  assert.equal(typeof back.doAction, 'function', '取回的实体要重新接上原型')
  assert.equal(runtime.scheduler.all.size, 2, '取回的实体要重新进调度')
  assert.equal(back.due, world.now + Math.max(0, storedDue - stored.now), 'due 按暂停时长平移')
  assert.ok(back.due >= world.now, '暂停期间的 due 不能停在过去')
})

test('自定义 mount 显式挂载，读档后走同一条路重挂', () => {
  const arcts = new ArctScope()
  const calls = []
  arcts.declare('char', 'mob.custom', {
    maxHp: 3,
    display: { name: '自定义', glyph: 'c', color: '#fff' },
    purposeAction: () => null,
    doAction: () => true,
    mount(arct, instance, runtime) {
      calls.push(instance.id)
      return runtime.scheduler.addEntity(instance, (actor) => actor.spend(1))
    },
    // 旧钩子：留着也不该再被任何路径调用
    make_actor() {
      throw new Error('make_actor 不应再被调用')
    }
  })
  const content = { arcts, hooks: null, loot: {} }
  const runtime = createRuntime({ content, packs: [] })
  runtime.newRun({ seed: 2, width: 16, height: 10 })
  const world = runtime.world

  const mob = spawnEntity(world, arcts['mob.custom'], { hp: 3 })
  assert.deepEqual(calls, [], '创建只写数据')
  const actor = $mount(content, mob.kind, mob, runtime)
  assert.equal($mount(content, mob.kind, mob, runtime), actor)
  assert.deepEqual(calls, [mob.id], '同一实例只挂一次')
  assert.ok(runtime.scheduler.all.has(mob.id), '自定义 mount 自己负责注册 actor')

  const resumed = createRuntime({ content, packs: [] })
  resumed.resumeRun(JSON.parse(runtime.toSnapshot()))
  assert.deepEqual(calls, [mob.id, mob.id], '读档后由同一条 mount 重挂')
  assert.ok(resumed.scheduler.all.has(mob.id), '重挂后 actor 存在')
})
