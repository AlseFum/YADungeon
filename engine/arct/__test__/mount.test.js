import test from 'node:test'
import assert from 'node:assert/strict'
import { ArctScope, Category, createChar, declareCategory, removeEntity } from '../index.js'
import { $mount, $unmount } from '../../world/ref.js'
import { attachInstances } from '../../world/world.js'
import { createRuntime } from '../../runtime/runtime.js'
import { defineJsonPack } from '../../packs/json.js'
import { T } from '../../world/map/terrain.js'

const char = { maxHp: 3, purposeAction: () => null, doAction: () => true }
const setup = () => createRuntime({ content: { arcts: new ArctScope() }, packs: [] })
  .newRun({ fill: T.EMPTY })

test('声明时固定默认挂载，显式 null 禁用，非法值在声明时拒绝', () => {
  const runtime = setup()
  const { arcts } = runtime.content
  const normal = arcts.declare('char', 'normal', char)
  assert.equal(Object.hasOwn(normal, 'mount'), true)
  assert.equal(normal.mount, Category.get('char').mount)
  assert.equal(normal.defaultMount, normal.mount)
  assert.equal(Object.keys(normal).includes('mount'), false)
  const idle = arcts.declare('char', 'idle', { ...char, mount: null })
  const instance = createChar(runtime.world, idle)
  attachInstances(runtime.world, runtime)
  assert.equal($mount(arcts, idle.kind, instance, runtime), null)
  assert.equal(runtime.scheduler.all.size, 0)
  assert.throws(() => arcts.declare('item', 'bad', { mount: true }), /mount must/)
  assert.throws(() => arcts.declare('char', 'bad', { ...char, unmount: 1 }), /unmount must/)
})

test('spawn 放置后只挂一次，支持显式复用类别默认，移除前清理一次', async () => {
  const runtime = setup()
  const { arcts } = runtime.content
  const calls = []
  arcts.declare('char', 'base', {
    ...char,
    mount(arct, instance, rt) {
      calls.push(['mount', instance.pos])
      return arct.defaultMount(arct, instance, rt)
    },
    unmount(arct, instance, rt) {
      calls.push(['unmount', rt.scheduler.all.has(instance.id)])
    }
  })
  arcts.declare('char', 'child', { ...char, original: 'base' })
  const { result } = await runtime.command({ type: 'spawn', kind: 'child', pos: 5 })
  const entity = runtime.world.entities[result.id]
  attachInstances(runtime.world, runtime)
  assert.equal(runtime.scheduler.all.size, 1)
  assert.deepEqual(calls, [['mount', 5]])
  await assert.rejects(runtime.command({ type: 'spawn', kind: 'child', pos: 5 }), /放不下/)
  removeEntity(runtime.world, entity)
  $unmount(entity, runtime)
  assert.equal(runtime.scheduler.all.size, 0)
  assert.deepEqual(calls, [['mount', 5], ['unmount', true]])
})

test('不注册 actor 的挂载也有生命周期，换层、读档和重开均配对释放', async () => {
  const runtime = setup()
  const events = []
  const { arcts } = runtime.content
  arcts.declare('char', 'hero', char)
  arcts.declare('plant', 'herb', {
    on_activate() {},
    mount(arct, instance, rt) { events.push(`+${rt.world.depth}`) },
    unmount(arct, instance, rt) { events.push(`-${rt.world.depth}`) }
  })
  runtime.newRun({ hero: true, seed: 3 })
  const map = runtime.world.curLevel
  const pos = map.grid.indexOf(T.EMPTY)
  await runtime.command({ type: 'spawn', kind: 'herb', pos })
  assert.deepEqual(events, ['+1'])
  await runtime.command({ type: 'travel', dir: 1 })
  await runtime.command({ type: 'travel', dir: -1 })
  assert.deepEqual(events, ['+1', '-1', '+1'])
  runtime.resumeRun(runtime.toSnapshot())
  runtime.newRun({ fill: T.EMPTY })
  assert.deepEqual(events, ['+1', '-1', '+1', '-1', '+1', '-1'])
})

test('替换类别默认函数只影响之后声明的 arct', () => {
  const scope = new ArctScope()
  const category = declareCategory({ category: 'mount-test', base: 'entity', mount: () => null })
  const first = category.mount
  const before = scope.declare(category.category, 'before', {})
  category.mount = () => null
  const after = scope.declare(category.category, 'after', {})
  assert.equal(before.mount, first)
  assert.equal(before.defaultMount, first)
  assert.equal(after.mount, category.mount)
  assert.notEqual(before.mount, after.mount)
})

test('挂载失败会释放已注册的 actor，之后可以重试', () => {
  const runtime = setup()
  let attempts = 0
  let releases = 0
  const arct = runtime.content.arcts.declare('char', 'retry', {
    ...char,
    mount(arct, instance, rt) {
      const actor = arct.defaultMount(arct, instance, rt)
      if (++attempts === 1) throw new Error('mount failed')
      return actor
    },
    unmount() { releases++ }
  })
  const mob = createChar(runtime.world, arct)
  assert.throws(() => $mount(runtime, mob.kind, mob, runtime), /mount failed/)
  assert.equal(runtime.scheduler.all.size, 0)
  assert.equal(releases, 1)
  const actor = $mount(runtime, mob.kind, mob, runtime)
  assert.equal(runtime.scheduler.all.get(mob.id), actor)
  removeEntity(runtime.world, mob)
  assert.equal(releases, 2)
})

test('JSON extends 保留模板的自定义挂载，也能用 null 关闭', () => {
  const arcts = new ArctScope()
  const base = arcts.declare('char', 'base', { ...char, mount: () => null })
  const pack = defineJsonPack({ id: 'variants', char: {
    variant: { extends: 'base' }, idle: { extends: 'base', mount: null }
  } })
  const variant = pack.load({ arcts }).char.variant
  assert.equal(arcts.declare('char', 'variant', variant).mount, base.mount)
  const idle = pack.load({ arcts }).char.idle
  assert.equal(arcts.declare('char', 'idle', idle).mount, null)
})
