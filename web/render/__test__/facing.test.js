import test from 'node:test'
import assert from 'node:assert/strict'
import { FACE_LEFT, FACE_RIGHT, applyFacing } from '../facing.js'

const map = { width: 10, height: 10 }

test('向左移动转为朝左，向右移动转为朝右', () => {
  const facing = new Map()
  applyFacing(facing, map, { type: 'moved', visible: true, entityId: 7, from: 12, to: 11 })
  assert.equal(facing.get(7), FACE_LEFT)
  applyFacing(facing, map, { type: 'moved', visible: true, entityId: 7, from: 11, to: 12 })
  assert.equal(facing.get(7), FACE_RIGHT)
})

test('纯上下移动保留原朝向', () => {
  const facing = new Map([[7, FACE_LEFT]])
  applyFacing(facing, map, { type: 'moved', visible: true, entityId: 7, from: 12, to: 2 })
  assert.equal(facing.get(7), FACE_LEFT)
})

test('攻击时面向目标', () => {
  const facing = new Map()
  applyFacing(facing, map, { type: 'attack', visible: true, actorId: 7, actorCell: 12, cell: 11 })
  assert.equal(facing.get(7), FACE_LEFT)
  applyFacing(facing, map, { type: 'attack', visible: true, actorId: 7, actorCell: 12, cell: 13 })
  assert.equal(facing.get(7), FACE_RIGHT)
})

test('不可见或非移动事件不改变朝向', () => {
  const facing = new Map([[7, FACE_RIGHT]])
  applyFacing(facing, map, { type: 'moved', visible: false, entityId: 7, from: 12, to: 11 })
  applyFacing(facing, map, { type: 'damage', visible: true, targetId: 7, cell: 11 })
  assert.equal(facing.get(7), FACE_RIGHT)
})
