import test from 'node:test'
import assert from 'node:assert/strict'
import { draw, plan } from '../loot.js'

const rng = { pickWeighted: entries => entries.find(entry => entry.weight > 0) }
const entries = [{ kind: 'coin', base: 2, reduce: 1, treasure: 0 }]
const loot = {
  alias: { chest: 'rare', common: 'rare' },
  categories: {
    common: { entries, reset: 2 },
    rare: { entries, inPool: false, reset: 0, fallback: 'dust' }
  }
}

test('公共池排除隐藏类别，真实名称优先于别名', () => {
  assert.deepEqual(plan(loot).categories.map(c => c.name), ['common'])
  assert.equal(plan(loot, {}, { category: 'common' }).alias, 'common')
  assert.deepEqual(plan(loot, {}, { category: '' }).categories, [])
})

test('别名共享耗尽记录，保底和 defaults 不消耗状态', () => {
  const state = { rare: { count: 2, drew: { coin: 2 } } }
  const options = { category: 'chest' }
  const result = draw(loot, state, rng, options)
  assert.equal(result.kind, 'dust')
  assert.equal(result.state, state)
  const fresh = draw(loot, state, rng, { ...options, defaults: true })
  assert.equal(fresh.kind, 'coin')
  assert.equal(fresh.state, state)
})

test('达到重置次数时清空计数，保留旧状态', () => {
  const { state } = draw(loot, {}, rng)
  assert.equal(plan(loot, state).categories[0].weight, 1)
  assert.deepEqual(draw(loot, state, rng).state.common, { count: 0, drew: {} })
  assert.deepEqual(state.common, { count: 1, drew: { coin: 1 } })
})

test('类别和条目可以与原型属性同名', () => {
  const table = { categories: { constructor: { entries: [{ ...entries[0], kind: 'toString' }] } } }
  const { state } = draw(table, {}, rng, { category: 'constructor' })
  assert.deepEqual(state.constructor, { count: 1, drew: { toString: 1 } })
})
