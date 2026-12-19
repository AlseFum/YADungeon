import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble, query } from '../index.js'
import { applyDamage, T } from '../content.js'
import { equip, unequip } from '../../arct/item.js'

const start = { hero: true, fill: T.EMPTY, width: 9, height: 9 }

test('英雄的击杀只计一次，读档保留进度，重开清零', async () => {
  const notices = []
  const rt = assemble({ app: { achievement: entry => notices.push(entry.id) } }).newRun(start)
  const hero = query.heroOf(rt.world)
  hero.hp = 1
  const spawn = await rt.command({ type: 'spawn', kind: 'mob.rat', pos: 2 })
  const target = rt.world.entities[spawn.result.id]
  applyDamage(rt.world, target, 20, { source: hero })
  applyDamage(rt.world, target, 20, { source: hero })
  rt.resumeRun(rt.toSnapshot())
  assert.deepEqual(notices, ['core.firstBlood', 'core.lastStand'])
  assert.equal(rt.world.achievements['core.hunter'].progress, 1)
  rt.newRun(start)
  assert.deepEqual(rt.world.achievements, {})
})

test('单枚符石达到三名敌人才触发雷霆一击', async () => {
  const rt = assemble().newRun(start)
  const hero = query.heroOf(rt.world)
  for (const pos of [3, 12, 13]) await rt.command({ type: 'spawn', kind: 'mob.rat', pos })
  const stone = query.inventoryOf(rt.world).find(item => item.kind === 'item.stun-stone')
  await rt.command({ type: 'use', itemId: stone.id, usage: 'throw', targetCell: 5 })
  assert.equal(rt.world.achievements['core.thunder'].unlocked, true)
})

test('赤手空拳检查整局装备历史，卸下武器和读档不能重置', async () => {
  for (const armed of [false, true]) {
    const rt = assemble().newRun({ hero: true, seed: 3 })
    const hero = query.heroOf(rt.world)
    if (armed) {
      const sword = await rt.command({ type: 'give', kind: 'item.sword' })
      assert.ok(equip(rt.world, hero, rt.world.items[sword.result.id]))
      assert.ok(unequip(rt.world, hero, 'weapon'))
    }
    rt.world.amulet = true
    rt.resumeRun(rt.toSnapshot())
    assert.equal(rt.actions.stairs.stairs(), true)
    assert.equal(rt.world.achievements['core.victory'].unlocked, true)
    assert.equal(!!rt.world.achievements['core.unarmed'], !armed)
  }
})
