import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble } from '../../../engine/api/index.js'
import { T } from '../../../engine/world/map/terrain.js'
import { statusesOf } from '../../../engine/api/query.js'
import { ignite } from '../actions.js'
import { amountAt, blobsOf } from '../../../engine/arct/index.js'

for (const name of ['fireblast', 'frost', 'lightning']) {
  test(`${name} 法杖命中首个目标，触发元素效果，读档保留次数`, async () => {
    const rt = assemble().newRun({ seed: 1, hero: true, fill: T.EMPTY, width: 9, height: 9 })
    const world = rt.world
    const itemId = (await rt.command({ type: 'give', kind: `item.${name}-wand` })).result.id
    const spawn = async pos => world.entities[(await rt.command({ type: 'spawn', kind: 'mob.brute', pos })).result.id]
    const first = await spawn(3)
    const near = await spawn(13)
    world.curLevel.grid[12] = T.FENCE
    const fire = name === 'frost' && ignite(world, 4)
    const result = await rt.command({ type: 'use', usage: 'use', itemId, targetCell: 6 })
    assert.equal(result.turn.cost, 1)
    assert.equal(first.maxHp - first.hp, name === 'lightning' ? 5 : 3)
    assert.equal(near.maxHp - near.hp, name === 'lightning' ? 3 : 0)
    if (name === 'fireblast') {
      assert.equal(world.curLevel.grid[12], T.ASH)
      assert.ok(blobsOf(world).some(blob => blob.kind === 'blob.fire' && amountAt(world, 3, blob.id) > 0))
    }
    if (name === 'frost') {
      assert.ok(statusesOf(rt.world, first).some(status => status.kind === 'status.slow'))
      assert.equal(amountAt(world, 4, fire.id), 0)
    }
    rt.resumeRun(rt.toSnapshot())
    assert.equal(rt.world.items[itemId].charges, 3)
  })
}

test('哨卫独立储能，补能有上限，读档后仍能自动攻击', async () => {
  const rt = assemble().newRun({ seed: 1, hero: true, fill: T.EMPTY, width: 9, height: 9 })
  const itemId = (await rt.command({ type: 'give', kind: 'item.warding-wand' })).result.id
  const cast = targetCell => rt.command({ type: 'use', itemId, usage: 'use', targetCell })
  await cast(80)
  assert.equal(rt.world.items[itemId].charges, 4)
  await cast(2)
  await cast(2)
  await cast(2)
  assert.equal(rt.world.items[itemId].charges, 2)
  const wards = blobsOf(rt.world, 'blob.sentry')
  assert.equal(wards.length, 1)
  const id = wards[0].id
  assert.equal(amountAt(rt.world, 2, id), 6)
  rt.resumeRun(rt.toSnapshot())
  const mobId = (await rt.command({ type: 'spawn', kind: 'mob.brute', pos: 5 })).result.id
  await rt.command({ type: 'wait' })
  const mob = rt.world.entities[mobId]
  assert.equal(mob.maxHp - mob.hp, 3)
  assert.equal(amountAt(rt.world, 2, id), 5)
})
