import test from 'node:test'
import assert from 'node:assert/strict'
import { plan, draw } from '../pool.js'

const rng = { pickWeighted: entries => entries.find(entry => entry.weight > 0) }
const pool = { categories: { a: { reset: 2, entries: [
  { kind: 'x', weight: ctx => ctx.n, reduce: 4 }, { kind: 'y' }
] } } }
const options = { ctx: { n: 3 } }

test('动态权重按次数递减至零，重置时保留旧状态', () => {
  const first = draw(pool, {}, rng, options)
  assert.equal(first.kind, 'x')
  assert.equal(plan(pool, first.state, options).categories[0].weight, 1)
  const next = draw(pool, first.state, rng, options)
  assert.equal(next.kind, 'y')
  assert.deepEqual(next.state.a, { count: 0, drew: {} })
  assert.deepEqual(first.state.a, { count: 1, drew: { x: 1 } })
})

test('自定义权重接管递减，按类别总权重再按条目权重抽取', () => {
  const calls = []
  const last = { pickWeighted(entries) {
    calls.push(entries.map(e => e.weight))
    return entries.at(-1)
  } }
  const state = { a: { count: 1, drew: { x: 1 } } }
  const table = { categories: { b: { entries: [{ kind: 'z' }] }, ...pool.categories } }
  draw(table, state, last, { ...options, weightAt: (_, drew, ctx) => ctx.n - drew })
  assert.deepEqual(calls, [[3, 5], [2, 3]])
})

test('空池不改状态，非法权重在抽取前报错', () => {
  const state = {}
  assert.equal(draw({}, state, rng).state, state)
  assert.throws(() => plan(pool, state, { weightAt: () => NaN }), RangeError)
})
