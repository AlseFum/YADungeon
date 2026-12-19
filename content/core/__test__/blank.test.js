import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble } from '../../../engine/api/index.js'

test('单独启用 core 只生成一间空房和空手英雄，读档仍可用', () => {
  const rt = assemble({ manifest: ['core'] }).newRun({ hero: true, seed: 1 })
  assert.deepEqual(Object.keys(rt.content.arcts), ['hero'])
  assert.equal(rt.content.config.maxDepth, 1)
  assert.equal(Object.keys(rt.world.items).length, 0)
  const map = rt.world.curLevel
  assert.equal(map.rooms.length, 1)
  assert.notEqual(map.entrance, map.exit)
  rt.resumeRun(rt.toSnapshot())
  assert.equal(rt.world.entities[rt.world.heroId].pos, map.entrance)
})
