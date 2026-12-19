// usage 折叠：字段声明和 trait 贡献并成一份动词表。
// 只测这一层，不推进世界；最后一条走 createItem，确认实例能读到 arct 上的标签。
import test from 'node:test'
import assert from 'node:assert/strict'

import { createItem, itemCategory } from '../../arct/item.js'
import { declareUsage, usageFromTraits, usageOf } from '../usage.js'
import { assemble } from '../../api/index.js'
import { compileFacets } from '../compile.js'

const ITEMS = assemble().content.arcts
const withUsages = (...facets) => ({ content: { facets: compileFacets([{ facets }], []) } })

test('字段声明照旧：数组、函数、没有声明', () => {
  assert.deepEqual(usageOf({ usage: ['use'] }), ['use'])
  assert.deepEqual(usageOf({}, { world: {} }), [])
  assert.deepEqual(usageOf(null), [])

  const fn = (item, world, { char }) => [item.kind, world.tag, char?.kind]
  const item = { kind: 'k', usage: fn }
  assert.deepEqual(usageOf(item, { world: { tag: 'w' }, char: { kind: 'c' } }), ['k', 'w', 'c'])
})

test('函数式 usage 没有 world 时不调用（intro 那种静态元数据）', () => {
  let called = false
  const item = { usage: () => { called = true; return ['use'] } }
  assert.deepEqual(usageOf(item), [])
  assert.equal(called, false)
})

test('trait 贡献动词，和字段并集去重', () => {
  const ctx = withUsages(declareUsage('squeezable', 'squeeze'))
  const traits = ['squeezable']
  assert.deepEqual(usageOf({ traits }, ctx), ['squeeze'])
  assert.deepEqual(usageFromTraits({ traits }, ctx), ['squeeze'])
  assert.deepEqual(usageOf({ usage: ['use'], traits }, ctx), ['use', 'squeeze'])
  assert.deepEqual(usageOf({ usage: ['squeeze'], traits }, ctx), ['squeeze'])
  assert.deepEqual(usageOf({ traits: [...traits, 'nobody'] }, ctx), ['squeeze'])
  assert.deepEqual(usageOf({ traits }), [])
})

test('一个 trait 贡献多个动词', () => {
  const ctx = withUsages(declareUsage('multi', 'run', 'hide'))
  assert.deepEqual(usageFromTraits({ traits: ['multi'] }, ctx), ['run', 'hide'])
})

test('同名 trait 重复声明直接报错', () => {
  assert.throws(() => withUsages(declareUsage('once', 'x'), declareUsage('once', 'y')), /facet already defined: once/)
})

test('内容里手写的 usage 数组已经交给标签', () => {
  // 口粮只标 food，炸弹只标 throwable
  assert.equal(ITEMS['item.ration'].usage, undefined)
  assert.equal(ITEMS['item.bomb'].usage, undefined)
  assert.deepEqual(usageOf(ITEMS['item.ration']), ['eat'])
  assert.deepEqual(usageOf(ITEMS['item.bomb']), ['throw'])
  // 药水还得自己写 use（没有 usable 标签），扔是 throwable 给的
  assert.deepEqual(usageOf(ITEMS['item.potion']), ['use', 'throw'])
  assert.deepEqual(usageOf(ITEMS['item.gold']), [])
})

test('intro 元数据里的 usage 也走同一条路', () => {
  assert.deepEqual(itemCategory.meta(ITEMS['item.bomb'], 'intro').usage, ['throw'])
  assert.deepEqual(itemCategory.meta(ITEMS['item.ration'], 'intro').usage, ['eat'])
})

test('实例从 arct 继承标签，凑出同一份动词表', () => {
  const world = { nextId: () => 7, items: {} }
  const ration = createItem(world, ITEMS['item.ration'])
  assert.deepEqual(usageOf(ration), ['eat'])
  // 实例自己加的标签也算
  ration.traits = [...ration.traits, 'squeezable']
  const ctx = withUsages(declareUsage('food', 'eat'), declareUsage('squeezable', 'squeeze'))
  assert.deepEqual(usageOf(ration, ctx), ['eat', 'squeeze'])
})
test('默认动作写在 item 上，intro 原样透出', () => {
  // 药水声明了 action，避免以后动词顺序变了导致快捷栏打错动作
  assert.equal(ITEMS['item.potion'].action, 'use')
  assert.equal(itemCategory.meta(ITEMS['item.potion'], 'intro').action, 'use')
  // 没声明的保持 null，由使用方退回 usage[0]
  assert.equal(itemCategory.meta(ITEMS['item.ration'], 'intro').action, null)
})

test('action 必须是非空字符串', () => {
  assert.throws(() => itemCategory.norm({ kind: 'item.bad', action: '' }), /action/)
  assert.throws(() => itemCategory.norm({ kind: 'item.bad', action: 1 }), /action/)
  assert.equal(itemCategory.norm({ kind: 'item.ok', action: 'eat' }).action, 'eat')
})
