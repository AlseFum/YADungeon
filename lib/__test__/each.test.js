import test from 'node:test'
import assert from 'node:assert/strict'
import { each } from '../each.js'

test('each passes value first, key second', () => {
  const fromArray = []
  each(['a', 'b'], (value, key) => { fromArray.push([value, key]) })
  assert.deepEqual(fromArray, [['a', 0], ['b', 1]])

  const fromObject = []
  each({ x: 1, y: 2 }, (value, key) => { fromObject.push([value, key]) })
  assert.deepEqual(fromObject, [[1, 'x'], [2, 'y']])

  const fromMap = []
  each(new Map([['k', 'v']]), (value, key) => { fromMap.push([value, key]) })
  assert.deepEqual(fromMap, [['v', 'k']])

  const fromSet = []
  each(new Set(['v']), (value, key) => { fromSet.push([value, key]) })
  assert.deepEqual(fromSet, [['v', 'v']])
})

test('each passes a bare value for non-collections', () => {
  const seen = []
  const out = each(42, (value, key) => { seen.push([value, key]); return 'done' })
  assert.deepEqual(seen, [[42, undefined]])
  assert.equal(out, 'done')
})

test('each stops on false and returns the collection', () => {
  const seen = []
  const arr = [1, 2, 3]
  assert.equal(each(arr, (value) => {
    seen.push(value)
    return value !== 2
  }), arr)
  assert.deepEqual(seen, [1, 2])
})

test('each leaves null and undefined untouched', () => {
  let called = false
  assert.equal(each(null, () => { called = true }), null)
  assert.equal(each(undefined, () => { called = true }), undefined)
  assert.equal(called, false)
})
