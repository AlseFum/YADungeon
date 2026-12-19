import test from 'node:test'
import assert from 'node:assert/strict'

import { ArctScope, Category, declareCategory, traitsOf, hasTrait, traitValue, addTrait, removeTrait, normalizeTraits } from '../index.js'
import { assemble } from '../../api/index.js'
import { passable } from '../../world/map/terrain.js'

// 一个只有标签的测试类别；和 item 一样没有 base，但可以声明 traits。
const tagCategory = declareCategory({
  category: 'tagged',
  base: null,
  create: (arct, fields = {}) => {
    const instance = { ...fields, traits: normalizeTraits(fields.traits, 'tagged: traits') ?? [], kind: arct.kind }
    Object.setPrototypeOf(instance, arct)
    return instance
  },
  norm: (spec) => spec,
  mount: () => null,
  meta: () => null,
  traits: ['tagged'],
  display: { glyph: '?' }
})

test('traits 合并实例、arct、original、category 四层', () => {
  const scope = new ArctScope()
  const base = scope.declare('tagged', 'tag.base', {
    traits: ['flammable', 'throwable'],
    burnTo: 'ash'
  })
  const derived = scope.declare('tagged', 'tag.derived', {
    original: 'tag.base',
    traits: ['fleshy'],
    burnTo: 'steam'
  })
  const instance = scope.create('tag.derived', { traits: ['blessed'], pos: 3 })

  assert.deepEqual([...traitsOf(instance)].sort(), ['blessed', 'flammable', 'fleshy', 'tagged', 'throwable'])
  assert.equal(hasTrait(instance, 'fleshy'), true)
  assert.equal(hasTrait(instance, 'blessed'), true)
  assert.equal(hasTrait(instance, 'missing'), false)
  assert.equal(traitValue(instance, 'burnTo'), 'steam', 'arct 自己的字段覆盖 original')
  assert.equal(traitValue(instance, 'missing', 'fallback'), 'fallback')
  assert.equal(instance.traits.length, 1, '实例只保存自己新增的标签')
  assert.deepEqual(base.traits, ['flammable', 'throwable'])
  assert.equal(Object.isFrozen(derived.traits), true)
  assert.throws(() => addTrait(derived, 'late'), /immutable/)
  assert.throws(() => removeTrait(derived, 'fleshy'), /immutable/)
})

test('traitValue 在 original 链上取值，实例自身字段优先', () => {
  const scope = new ArctScope()
  scope.declare('tagged', 'tag.root', { traits: ['root'], burnTo: 'ash', nested: { color: 'red' } })
  scope.declare('tagged', 'tag.mid', { original: 'tag.root', traits: ['mid'] })
  const leaf = scope.declare('tagged', 'tag.leaf', { original: 'tag.mid', traits: ['leaf'] })
  const instance = scope.create('tag.leaf', { pos: 1 })
  assert.equal(traitValue(instance, 'burnTo'), 'ash')
  instance.burnTo = 'spark'
  assert.equal(traitValue(instance, 'burnTo'), 'spark')
  assert.equal(traitValue(leaf, 'burnTo'), 'ash')
})

test('traitsOf 返回副本，不会污染 arct 或实例', () => {
  const scope = new ArctScope()
  scope.declare('tagged', 'tag.copy', { traits: ['a'] })
  const instance = scope.create('tag.copy', { pos: 1 })
  const set = traitsOf(instance)
  set.add('b')
  assert.deepEqual([...traitsOf(instance)].sort(), ['a', 'tagged'])
})

test('非法 traits 在声明、实例创建和 normalizer 处被拒绝', () => {
  assert.throws(() => normalizeTraits('nope'), /array/)
  assert.throws(() => normalizeTraits(['ok', 'ok']), /duplicates/)
  assert.throws(() => normalizeTraits(['']), /non-empty/)
  assert.throws(() => normalizeTraits([' padded']), /whitespace/)

  const scope = new ArctScope()
  assert.throws(() => scope.declare('tagged', 'tag.bad', { traits: 'nope' }), /array/)
  assert.throws(() => scope.declare('tagged', 'tag.dup', { traits: ['a', 'a'] }), /duplicates/)
  scope.declare('tagged', 'tag.good', { traits: ['a'] })
  assert.throws(() => scope.create('tag.good', { traits: [''] }), /non-empty/)
})

test('category 的 traits 也会冻结并进入有效标签', () => {
  assert.equal(Object.isFrozen(Category.get('tagged').traits), true)
  const scope = new ArctScope()
  scope.declare('tagged', 'tag.category', { traits: ['own'] })
  const instance = scope.create('tag.category', {})
  assert.equal(hasTrait(instance, 'tagged'), true)
  assert.equal(hasTrait(instance, 'own'), true)
})

test('实例没有自有 traits 时，不会把 arct 的数组当成自己的', () => {
  const scope = new ArctScope()
  const arct = scope.declare('tagged', 'tag.bare', { traits: ['base'] })
  const bare = Object.create(arct)
  assert.equal(hasTrait(bare, 'base'), true)
  addTrait(bare, 'extra')
  assert.deepEqual(bare.traits, ['extra'], '新增只写自己新增的那一个')
  assert.equal(hasTrait(bare, 'base'), true)
  assert.equal(hasTrait(bare, 'extra'), true)
})

test('addTrait / removeTrait 只改实例自己的标签', () => {
  const scope = new ArctScope()
  scope.declare('tagged', 'tag.edit', { traits: ['base'] })
  const instance = scope.create('tag.edit', { traits: ['own'] })
  addTrait(instance, 'extra')
  assert.deepEqual(instance.traits, ['own', 'extra'])
  assert.equal(hasTrait(instance, 'base'), true)
  assert.equal(removeTrait(instance, 'base'), false, '继承标签不能从实例上删')
  assert.equal(removeTrait(instance, 'extra'), true)
  assert.deepEqual(instance.traits, ['own'])
  assert.equal(hasTrait(instance, 'extra'), false)
})

test('traits 随存档保存，读档后仍按 arct 继承解析', () => {
  const runtime = assemble()
  runtime.newRun({ seed: 5, hero: true })
  const hero = runtime.world.entities[runtime.world.heroId]
  addTrait(hero, 'test_marked')
  const snapshot = runtime.toSnapshot()

  const restored = assemble()
  restored.resumeRun(JSON.parse(snapshot))
  const next = restored.world.entities[restored.world.heroId]
  assert.equal(hasTrait(next, 'test_marked'), true)
  assert.ok(Array.isArray(next.traits))
  assert.notEqual(next, hero)
})

test('读档保留实例的空标签数组和原型标签', () => {
  const runtime = assemble()
  runtime.newRun({ seed: 5, hero: true })
  const raw = JSON.parse(runtime.toSnapshot())
  assert.deepEqual(raw.entities[raw.heroId].traits, [])
  const restored = assemble()
  restored.resumeRun(raw)
  const hero = restored.world.entities[restored.world.heroId]
  assert.deepEqual(hero.traits, [])
  assert.equal(hasTrait(hero, 'humanoid'), true)
})

test('派生类别不把 base 的 traits 抄成自有字段', () => {
  const child = declareCategory({
    category: 'tagged.child',
    base: 'tagged',
    create: (arct, fields = {}) => Object.assign(Object.create(arct), fields),
    norm: (spec) => spec,
    mount: () => null,
    meta: (arct, require) => (require === 'intro' ? { traits: [...traitsOf(arct)] } : null),
    display: { glyph: '!' }
  })
  assert.equal(Object.hasOwn(child, 'traits'), false)
  const scope = new ArctScope()
  const arct = scope.declare('tagged.child', 'tag.child', { display: { name: 'child' } })
  assert.equal(Object.hasOwn(arct, 'traits'), false)
  assert.equal(hasTrait(arct, 'tagged'), true)
  assert.equal(scope.meta('tag.child', 'intro').traits.includes('tagged'), true)
})

test('核心内容把 traits 写在 arct 上，真实实体能查到', async () => {
  const runtime = assemble()
  runtime.newRun({ seed: 5, hero: true })
  const hero = runtime.world.entities[runtime.world.heroId]
  assert.equal(hasTrait(hero, 'humanoid'), true)
  assert.equal(hasTrait(hero, 'playable'), true)
  assert.equal(runtime.content.arcts.meta('hero', 'intro').traits.includes('humanoid'), true)

  const level = runtime.world.curLevel
  const pos = Array.from({ length: level.width * level.height }, (_, cell) => cell)
    .find((cell) => passable(level, cell) && !level.entities[cell] && !level.heaps[cell] && !level.plants[cell])
  await runtime.command({ type: 'spawn', kind: 'mob.rat', pos })
  const rat = Object.values(runtime.world.entities).find((entity) => entity.kind === 'mob.rat')
  assert.equal(hasTrait(rat, 'beast'), true)
  assert.equal(rat.traits.includes('beast'), false, '实例只存自己新增的标签')

  const armor = Object.values(runtime.world.items).find((item) => item.kind === 'item.armor')
  assert.equal(hasTrait(armor, 'flammable'), true)
  assert.equal(runtime.content.arcts.meta('item.armor', 'intro').traits.includes('flammable'), true)
})
