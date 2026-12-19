import test from 'node:test'
import assert from 'node:assert/strict'
import { createGuard, guardFields } from '../guard.js'

test('strict guard passes declared fields and throws on the rest', () => {
  const strict = createGuard(true)
  const obj = strict(['a', 'b'], 'world')({ a: 1 })
  obj.b = 2
  assert.equal(obj.b, 2)
  assert.throws(() => { obj.c = 3 }, /\[world\] set undeclared field: c/)
  assert.equal(Object.hasOwn(obj, 'c'), false)
})

test('strict guard ignores symbol keys', () => {
  const strict = createGuard(true)
  const obj = strict([], 'map')({})
  const tag = Symbol('tag')
  obj[tag] = 1
  assert.equal(obj[tag], 1)
})

test('loose guard returns the object untouched', () => {
  const loose = createGuard(false)
  const raw = { a: 1 }
  const wrapped = loose(['a'], 'world')(raw)
  assert.equal(wrapped, raw)
  wrapped.anything = 2
  assert.equal(wrapped.anything, 2)
})

test('guardFields is strict outside a Vite build', () => {
  const world = guardFields(['a'], 'world')({ a: 1 })
  assert.throws(() => { world.b = 2 }, /\[world\] set undeclared field: b/)
})
