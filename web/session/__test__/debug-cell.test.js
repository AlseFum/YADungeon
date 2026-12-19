import test from 'node:test'
import assert from 'node:assert/strict'
import { parseDebugCommand, commandSignature } from '../debug-command.js'

test('调试选格只替换整数参数，位置和选项均支持', () => {
  const cell = { x: 0, y: 2, pos: 90 }
  assert.deepEqual(parseDebugCommand('teleport $x $y', cell).payload, { x: 0, y: 2 })
  assert.equal(parseDebugCommand('spawn mob.rat --pos=$cell', cell).payload.pos, 90)
  assert.equal(parseDebugCommand('name $x', cell).payload.name, '$x')
  assert.throws(() => parseDebugCommand('pickup $cell'), /选择地图格子/)
  assert.match(commandSignature('spawn'), /kind.*文本.*pos.*整数/)
  assert.equal(commandSignature('custom'), '')
})
