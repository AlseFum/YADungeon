import test from 'node:test'
import assert from 'node:assert/strict'

import { assemble } from '../../../engine/api/index.js'
import {
  bagContentsOf, bagLimitOf, carriedBagsOf, heroOf, isBagItem
} from '../../../engine/api/query.js'
import { dumpWorld, loadWorld } from '../../../engine/world/world.js'
import { bagCount, consumeMaterials } from '../actions.js'
import { hungerTick } from '../survival.js'

const BAG_KINDS = [
  'item.velvet-pouch', 'item.scroll-holder', 'item.potion-bandolier', 'item.magical-holster'
]

const bagOfKind = (world, kind) => Object.values(world.items).find((item) => item.kind === kind)

test('四种背包有独立实例内容、容量、允许类别和贴图', async () => {
  const rt = assemble().newRun({ seed: 1, hero: true })
  const frames = rt.content.assets['original.items'].frames
  const textures = []
  for (const kind of BAG_KINDS) {
    const arct = rt.content.arcts[kind]
    assert.ok(arct?.bag, `${kind} 应声明 bag`)
    assert.equal(arct.bag.capacity, 19)
    assert.ok(arct.display?.texture?.startsWith('original.items#'))
    assert.notEqual(frames[arct.display.texture.split('#')[1]], undefined, `${kind} 的图集帧应存在`)
    textures.push(arct.display.texture)
  }
  assert.equal(new Set(textures).size, BAG_KINDS.length, '四种背包不能共用贴图')

  const accepts = (kind, itemKind) => rt.content.arcts[kind].bag.accepts({ kind: itemKind })
  assert.equal(accepts('item.velvet-pouch', 'item.seed-dewheart'), true)
  assert.equal(accepts('item.velvet-pouch', 'item.stun-stone'), true)
  assert.equal(accepts('item.velvet-pouch', 'item.potion'), false)
  assert.equal(accepts('item.scroll-holder', 'item.scroll-upgrade'), true)
  assert.equal(accepts('item.scroll-holder', 'item.potion'), false)
  assert.equal(accepts('item.potion-bandolier', 'item.potion'), true)
  assert.equal(accepts('item.potion-bandolier', 'item.fire-dew'), true)
  assert.equal(accepts('item.potion-bandolier', 'item.scroll-upgrade'), false)
  assert.equal(accepts('item.magical-holster', 'item.fireblast-wand'), true)
  assert.equal(accepts('item.magical-holster', 'item.stun-staff'), true)
  assert.equal(accepts('item.magical-holster', 'item.bomb'), true)
  assert.equal(accepts('item.magical-holster', 'item.potion'), false)

  for (const kind of BAG_KINDS) await rt.command({ type: 'give', kind })
  const bags = BAG_KINDS.map((kind) => bagOfKind(rt.world, kind))
  for (const bag of bags) {
    assert.ok(Object.hasOwn(bag, 'contents'), 'contents 应是实例自己的字段')
    assert.ok(Array.isArray(bag.contents))
    assert.ok(isBagItem(bag))
  }
  assert.equal(new Set(bags.map((bag) => bag.contents)).size, bags.length, '每个背包的 contents 不能共用数组')
})

test('拾取自动进背包；新背包吸走普通背包里已有的匹配物品', async () => {
  const rt = assemble().newRun({ seed: 2, hero: true })
  const world = rt.world
  const hero = heroOf(world)

  // 先拿卷轴，再拿卷轴筒：已有卷轴应该被吸进去。
  const scroll = await rt.command({ type: 'give', kind: 'item.scroll-teleport' })
  const holder = await rt.command({ type: 'give', kind: 'item.scroll-holder' })
  const pouch = world.items[holder.result.id]
  assert.deepEqual(pouch.contents, [scroll.result.id])
  assert.equal(hero.belongings.backpack.includes(scroll.result.id), false)

  // 地图上的卷轴拾取后自动进背包，不占普通背包格。
  const spawned = await rt.command({ type: 'spawn', kind: 'item.scroll-mapping', pos: hero.pos })
  const pickup = await rt.command({ type: 'pickup', pos: hero.pos })
  assert.equal(pickup.status, 'completed')
  assert.ok(pouch.contents.includes(spawned.result.id))
  assert.equal(hero.belongings.backpack.includes(spawned.result.id), false)
  assert.equal(world.curLevel.ground?.[hero.pos], undefined)

  // 不接受的东西不会被塞进错背包。
  const potion = await rt.command({ type: 'give', kind: 'item.potion' })
  assert.equal(pouch.contents.includes(potion.result.id), false)
})

test('背包里的物品可以直接使用；取出、放入、丢弃都不丢东西', async () => {
  const rt = assemble().newRun({ seed: 3, hero: true })
  const world = rt.world
  const hero = heroOf(world)
  const bandolier = world.items[(await rt.command({ type: 'give', kind: 'item.potion-bandolier' })).result.id]

  const xp = await rt.command({ type: 'give', kind: 'item.experience-potion' })
  assert.ok(bandolier.contents.includes(xp.result.id))
  assert.equal(hero.level, 1)

  const used = await rt.command({ type: 'use', usage: 'use', itemId: xp.result.id })
  assert.equal(used.status, 'completed')
  assert.equal(hero.level, 2, '装在背包里的药水也能直接使用')
  assert.equal(bandolier.contents.includes(xp.result.id), false)
  assert.equal(world.items[xp.result.id], undefined)

  const antidote = await rt.command({ type: 'give', kind: 'item.antidote' })
  assert.ok(bandolier.contents.includes(antidote.result.id))
  const taken = await rt.command({ type: 'bagTake', itemId: antidote.result.id, containerId: bandolier.id })
  assert.equal(taken.status, 'completed')
  assert.ok(hero.belongings.backpack.includes(antidote.result.id))
  const stored = await rt.command({ type: 'bagStore', itemId: antidote.result.id })
  assert.equal(stored.status, 'completed')
  assert.ok(bandolier.contents.includes(antidote.result.id))
  assert.equal(hero.belongings.backpack.includes(antidote.result.id), false)

  const dropped = await rt.command({ type: 'drop', itemId: antidote.result.id })
  assert.equal(dropped.status, 'completed')
  assert.equal(bandolier.contents.includes(antidote.result.id), false)
  const heap = world.curLevel.heaps?.[hero.pos]
  assert.ok(heap?.items?.includes(antidote.result.id), '从背包里丢弃也应落到地上')
})

test('背包容量 19；背包给普通背包 +1 格，净普通物品容量不变', async () => {
  const rt = assemble().newRun({ seed: 4, hero: true })
  const world = rt.world
  const hero = heroOf(world)
  const holster = world.items[(await rt.command({ type: 'give', kind: 'item.magical-holster' })).result.id]

  // 先把魔法筒袋填到 19 件法杖。
  while (holster.contents.length < holster.bag.capacity) {
    const given = await rt.command({ type: 'give', kind: 'item.magic-missile-wand' })
    assert.ok(holster.contents.includes(given.result.id), '未满时应自动进背包')
  }
  const overflow = await rt.command({ type: 'give', kind: 'item.magic-missile-wand' })
  assert.equal(holster.contents.length, holster.bag.capacity)
  assert.ok(hero.belongings.backpack.includes(overflow.result.id), '满了以后新法杖应回普通背包')

  // 另一个种子：普通背包正好到基础容量 20 时，仍能捡起一个新背包（它自带 +1 容量）。
  const rt2 = assemble().newRun({ seed: 5, hero: true })
  const world2 = rt2.world
  const hero2 = heroOf(world2)
  while (hero2.belongings.backpack.length < bagLimitOf(world2, hero2)) {
    await rt2.command({ type: 'give', kind: 'item.ration' })
  }
  const base = hero2.belongings.backpack.length
  await rt2.command({ type: 'spawn', kind: 'item.scroll-holder', pos: hero2.pos })
  const picked = await rt2.command({ type: 'pickup', pos: hero2.pos })
  assert.equal(picked.status, 'completed')
  assert.ok(hero2.belongings.backpack.some((id) => world2.items[id]?.kind === 'item.scroll-holder'))
  assert.equal(hero2.belongings.backpack.length, base + 1)
  assert.equal(bagLimitOf(world2, hero2), base + 1)

  // 但普通背包只净增 0：满容量时再捡一件不接受的非堆叠物品，会留在原地。
  await rt2.command({ type: 'spawn', kind: 'item.sword', pos: hero2.pos })
  await rt2.command({ type: 'pickup', pos: hero2.pos })
  assert.equal(world2.curLevel.ground?.[hero2.pos]?.kind, 'item.sword', '满容量时额外普通物品应留在原地')
})

test('背包内容随存档往返；炼金材料统计也看得到背包里的种子', async () => {
  const rt = assemble().newRun({ seed: 6, hero: true })
  const world = rt.world
  const hero = heroOf(world)
  await rt.command({ type: 'give', kind: 'item.velvet-pouch' })
  const pouch = carriedBagsOf(world, hero)[0]
  await rt.command({ type: 'give', kind: 'item.seed-dewheart', quantity: 2 })
  assert.equal(bagCount(world, hero, 'item.seed-dewheart'), 2)
  assert.equal(consumeMaterials(world, hero, 'item.seed-dewheart', 1), true)
  assert.equal(bagCount(world, hero, 'item.seed-dewheart'), 1)

  const snapshot = JSON.parse(JSON.stringify(dumpWorld(world, ['hero.belongings', 'gold'])))
  const loaded = loadWorld(snapshot, rt)
  const loadedHero = heroOf(loaded.world)
  const loadedPouch = carriedBagsOf(loaded.world, loadedHero)[0]
  assert.ok(loadedPouch)
  assert.deepEqual(loadedPouch.contents, pouch.contents)
  assert.ok(bagContentsOf(loaded.world, loadedPouch).some((item) => item.kind === 'item.seed-dewheart'))
})

test('卷轴和能量之戒都能找到专用背包里的法杖', async () => {
  const rt = assemble().newRun({ seed: 7, hero: true })
  const world = rt.world
  const hero = heroOf(world)
  await rt.command({ type: 'give', kind: 'item.magical-holster' })
  const holster = carriedBagsOf(world, hero).find((bag) => bag.kind === 'item.magical-holster')
  const staff = holster.contents.map((id) => world.items[id]).find((item) => item.kind === 'item.stun-staff')
  assert.ok(staff, '开局法杖应被魔法筒袋收进去')
  staff.charges = 0

  const recharge = await rt.command({ type: 'give', kind: 'item.scroll-recharge' })
  await rt.command({ type: 'use', usage: 'use', itemId: recharge.result.id })
  assert.equal(staff.charges, staff.maxCharges, '充能卷轴应看到背包里的法杖')

  const ring = await rt.command({ type: 'give', kind: 'item.ring-energy' })
  await rt.command({ type: 'equip', itemId: ring.result.id })
  staff.charges = 0
  world.hungerClock = 5
  hungerTick(null, world, { char: hero })
  assert.equal(staff.charges, 1, '能量之戒应看到背包里的法杖')
})
