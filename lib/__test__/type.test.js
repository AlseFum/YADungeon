import test from 'node:test'
import assert from 'node:assert/strict'
import { isBoolean, isFunction, isNonEmptyString, isNumber, isObject, isPromise, isString } from '../type.js'

test('type predicates answer only yes/no', () => {
  assert.equal(isString('x'), true)
  assert.equal(isString(1), false)
  assert.equal(isNonEmptyString('  '), false)
  assert.equal(isNonEmptyString(' x '), true)
  assert.equal(isFunction(() => {}), true)
  assert.equal(isFunction(class {}), true)
  assert.equal(isFunction('x'), false)
  assert.equal(isObject({}), true)
  assert.equal(isObject([]), false)
  assert.equal(isObject(null), false)
  assert.equal(isBoolean(false), true)
  assert.equal(isBoolean(0), false)
  assert.equal(isNumber(NaN), true)
  assert.equal(isNumber('1'), false)
  assert.equal(isPromise(Promise.resolve()), true)
  assert.equal(isPromise({ then() {} }), true)
  assert.equal(isPromise({}), false)
})
