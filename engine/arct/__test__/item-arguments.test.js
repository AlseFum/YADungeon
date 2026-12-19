import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble } from '../../api/index.js'
import { $hero } from '../../world/ref.js'
import { drop } from '../../systems/inventory.js'
import {
  acquireItem, createItem, equip, findBagContaining, findBagForItem, give, grabBagItems,
  removeFromBag, storeInBag, takeFromBag, unequip, use
} from '../item.js'

test('携带操作优先接受角色与实例，旧参数顺序和 ID 仍可用', () => {
  const { world, content } = assemble().newRun({ hero: true, seed: 3 })
  const other = { belongings: { backpack: [] } }
  const hero = $hero(world)
  const before = [...hero.belongings.backpack]
  const arct = content.arcts['item.seed-dewheart']
  const seed = give(world, arct, { quantity: 2 }, other)
  const pouch = give(world, other, content.arcts['item.velvet-pouch'])
  assert.equal(seed.quantity, 2)
  assert.equal(findBagForItem(world, other, arct), pouch)
  assert.equal(findBagForItem(world, arct, other), pouch)
  assert.equal(findBagContaining(world, other, seed), pouch)
  assert.equal(findBagContaining(world, seed.id, other), pouch)
  assert.ok(takeFromBag(world, other, pouch, seed))
  assert.ok(storeInBag(world, pouch.id, seed.id, other))
  assert.ok(takeFromBag(world, pouch.id, seed.id, other))
  assert.ok(storeInBag(world, other, pouch, seed))
  assert.ok(takeFromBag(world, other, pouch, seed))
  assert.equal(grabBagItems(world, pouch, other), 1)
  assert.ok(takeFromBag(world, other, pouch, seed))
  removeFromBag(world, other, seed)
  assert.ok(acquireItem(world, other, seed))
  assert.ok(takeFromBag(world, other, pouch, seed))
  removeFromBag(world, seed.id, other)
  assert.ok(acquireItem(world, seed, other))
  assert.deepEqual(other.belongings.backpack, [pouch.id])
  assert.deepEqual(pouch.contents, [seed.id])
  assert.deepEqual(hero.belongings.backpack, before)
  assert.ok(hero.belongings.backpack.includes(give(world, arct).id))
  assert.ok(acquireItem(world, createItem(world, arct)))
})

test('物品使用支持 options 和旧目标位置参数，保留 0 号格', async () => {
  const { world } = assemble().newRun({ hero: true, seed: 3 })
  const hero = $hero(world)
  const calls = []
  const item = give(world, hero, {
    kind: 'test.tool', usage: ['aim'], consumable: false,
    on_aim(self, world, { char, targetId, targetCell }) {
      assert.equal(char, hero)
      calls.push([targetId, targetCell])
      return true
    }
  })
  assert.ok(await use(world, hero, item, { targetId: 5, targetCell: 0, usage: 'aim' }))
  assert.ok(await use(world, hero, item.id, undefined, 0, 'aim'))
  assert.deepEqual(calls, [[5, 0], [undefined, 0]])
})

test('读档后拒绝旧实例，ID 仍指向当前物品', () => {
  const rt = assemble().newRun({ hero: true, seed: 3 })
  const old = give(rt.world, $hero(rt.world), rt.content.arcts['item.sword'])
  rt.resumeRun(rt.toSnapshot())
  const { world } = rt
  const hero = $hero(world)
  assert.equal(equip(world, hero, old), false)
  assert.equal(drop(world, hero, old), false)
  assert.ok(equip(world, hero, old.id))
  assert.ok(unequip(world, hero, 'weapon'))
  assert.ok(drop(world, hero, old.id))
})
