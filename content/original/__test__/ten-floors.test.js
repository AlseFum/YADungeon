// 十层扩展回归：全部常规敌人清单、Boss 层与商店、生存成长、敌人机制。
import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble } from '../../../engine/api/index.js'
import { heroOf, statusesOf, passable, canSee, neighbours, damageRange, T } from '../../../engine/api/query.js'
import { SPAWN_POOL, mobCountAt, mobFields, poolAt } from '../spawn.js'
import { hungerTick } from '../survival.js'

const skipEnemies = new Set(['mob.goo', 'mob.tengu', 'npc.shopkeeper'])
const expectedEnemies = [
  'mob.rat', 'mob.albino', 'mob.snake', 'mob.gnoll', 'mob.gnoll-exile', 'mob.swarm', 'mob.crab',
  'mob.hermit-crab', 'mob.slime', 'mob.caustic-slime', 'mob.wraith',
  'mob.skeleton', 'mob.thief', 'mob.bandit', 'mob.dm100', 'mob.guard', 'mob.necromancer',
  'mob.spectral-necromancer', 'mob.bat', 'mob.brute', 'mob.armored-brute',
  'mob.shaman-red', 'mob.shaman-blue', 'mob.shaman-purple', 'mob.spinner',
  'mob.dm200', 'mob.dm201', 'mob.ghoul', 'mob.fire-elemental', 'mob.frost-elemental',
  'mob.shock-elemental', 'mob.chaos-elemental', 'mob.warlock', 'mob.monk', 'mob.senior',
  'mob.golem', 'mob.succubus', 'mob.eye', 'mob.scorpio', 'mob.acidic', 'mob.piranha'
]

const freeAdjacent = (rt, used = []) => {
  const map = rt.world.curLevel
  const hero = heroOf(rt.world)
  return neighbours(map, hero.pos).find(pos => {
    if (used.includes(pos) || pos === map.exit) return false
    return passable(map, pos) && !map.entities[pos] && !map.plants?.[pos] && !map.heaps?.[pos] && !map.ground?.[pos]
  })
}

async function travel(rt, dir) {
  return rt.actions.travel.travel({ dir })
}

async function killBoss(rt) {
  const boss = Object.values(rt.world.entities).find(entity => entity.kind === 'mob.goo' || entity.kind === 'mob.tengu')
  assert.ok(boss)
  await rt.command({ type: 'hurt', targetId: boss.id, amount: 9999 })
  return boss
}

test('常规敌人、稀有变体和两个 Boss 全部声明，刷怪池覆盖十层', () => {
  const rt = assemble().newRun({ seed: 2, hero: true })
  for (const kind of expectedEnemies) assert.ok(rt.content.arcts[kind], `缺少敌人 ${kind}`)
  assert.ok(rt.content.arcts['mob.goo'])
  assert.ok(rt.content.arcts['mob.tengu'])
  assert.equal(rt.content.arcts['npc.shopkeeper'].hostile, false)
  for (const entry of SPAWN_POOL) {
    assert.ok(rt.content.arcts[entry.kind], `刷怪池含未知敌人 ${entry.kind}`)
    assert.ok(entry.from >= 1 && entry.to <= 10 && entry.from <= entry.to && entry.weight > 0)
  }
  const kinds = new Set(SPAWN_POOL.map(entry => entry.kind))
  for (const kind of expectedEnemies) assert.ok(kinds.has(kind), `敌人 ${kind} 不在随机刷怪池`)
  for (const depth of [1, 4, 6, 9]) {
    assert.ok(poolAt(depth).length > 0)
    assert.ok(mobCountAt(depth) >= 2)
  }
  // 同一敌人的实例数值随深度上升。
  const arct = rt.content.arcts['mob.rat']
  assert.ok(mobFields('mob.rat', 3, arct).maxHp > mobFields('mob.rat', 1, arct).maxHp)
  assert.ok(poolAt(9).some(entry => entry.kind === 'mob.monk'))
  assert.equal(skipEnemies.size, 3)
})

test('敌人使用生命上限和物理减伤，魔法伤害不受减伤影响', async () => {
  const rt = assemble().newRun({ seed: 2, hero: true })
  const { result } = await rt.command({ type: 'spawn', kind: 'mob.goo', pos: freeAdjacent(rt) })
  const mob = rt.world.entities[result.id]
  assert.equal(mob.hp, mob.maxHp)
  assert.equal(mob.damageReduction, 1)
  await rt.command({ type: 'hurt', targetId: mob.id, amount: 3 })
  assert.equal(mob.hp, mob.maxHp - 2)
  await rt.command({ type: 'hurt', targetId: mob.id, amount: 3, damageType: 'magic' })
  assert.equal(mob.hp, mob.maxHp - 5)
})

test('十层：Boss 层封印、第六层商店和天狗之后的护符', async () => {
  const rt = assemble().newRun({ seed: 3, hero: true })
  const hint = rt.queries.originalEscape.stairsHint
  for (let depth = 2; depth <= 10; depth++) {
    await travel(rt, 1)
    assert.equal(rt.world.depth, depth)
    if (depth === 5) {
      assert.equal(rt.world.sealed, true)
      assert.equal(hint(1).visible, false)
      const goo = await killBoss(rt)
      assert.equal(goo.kind, 'mob.goo')
      assert.equal(rt.world.sealed, false)
    }
    if (depth === 6) {
      assert.ok(rt.world.curLevel.rooms.some(room => room.type === 'shop'), '第六层必须有商店房')
      const merchant = Object.values(rt.world.entities).find(entity => entity.kind === 'npc.shopkeeper')
      assert.ok(merchant)
      assert.equal(merchant.hostile, false)
      assert.ok(rt.content.ui.views['original.shop'])
    }
    if (depth === 10) {
      assert.equal(rt.world.sealed, true)
      assert.ok(Object.values(rt.world.entities).some(entity => entity.kind === 'mob.tengu'))
      await killBoss(rt)
      assert.equal(rt.world.sealed, false)
    }
  }
  assert.deepEqual(hint(1), { label: '取走护符', visible: true })
  await travel(rt, 1)
  assert.equal(rt.world.amulet, true)
})

test('商店：取消不扣钱，金币不足不成交，购买扣款并出货', async () => {
  let answer = { ok: false }
  const requests = []
  const rt = assemble({ app: { modal: async (request) => { requests.push(request); return answer } } }).newRun({ seed: 4, hero: true })
  for (let depth = 2; depth <= 6; depth++) {
    await travel(rt, 1)
    if (depth === 5) await killBoss(rt)
  }
  const merchant = Object.values(rt.world.entities).find(entity => entity.kind === 'npc.shopkeeper')
  // 隔离测试：清掉第六层的普通怪，避免它们在同一回合偷走交易金币。
  for (const entity of Object.values(rt.world.entities)) {
    if (entity.category === 'char' && entity.id !== rt.world.heroId && entity.hostile !== false) {
      await rt.command({ type: 'remove', id: entity.id })
    }
  }
  rt.world.gold = 300
  const best = merchant.goods.find(row => !row.sold)
  assert.ok(best)
  const goldBefore = rt.world.gold
  await rt.command({ type: 'talk', id: merchant.id })
  assert.equal(requests.at(-1).view, 'original.shop')
  assert.ok(Array.isArray(requests.at(-1).props.sell), '货单应提供可卖出的背包物品')
  assert.equal(rt.world.gold, goldBefore, '取消不扣款')
  rt.world.gold = 0
  answer = { ok: true, value: 0 }
  const index = merchant.goods.findIndex(row => !row.sold)
  answer.value = index
  await rt.command({ type: 'talk', id: merchant.id })
  assert.equal(merchant.goods[index].sold, false, '金币不足不成交')
  rt.world.gold = 300
  const before = rt.world.gold
  await rt.command({ type: 'talk', id: merchant.id })
  assert.equal(merchant.goods[index].sold, true)
  assert.equal(rt.world.gold, before - merchant.goods[index].price)
  assert.equal(merchant.goods[index].kind, best.kind)

  // 卖出背包里的物品，金币增加、物品消失。
  const sell = requests.at(-1).props.sell.find(row => rt.world.items[row.id])
  assert.ok(sell)
  answer = { ok: true, value: `sell:${sell.id}` }
  const sellBefore = rt.world.gold
  await rt.command({ type: 'talk', id: merchant.id })
  assert.equal(rt.world.gold, sellBefore + sell.price)
  assert.equal(rt.world.items[sell.id], undefined)
})

test('饱食条在饥饿、进食和吃满后都显示当前饱食度', async () => {
  const rt = assemble().newRun({ seed: 5, hero: true })
  const meter = rt.content.ui.slots['hud.meters'].find(entry => entry.id === 'original.hunger')
  const food = await rt.command({ type: 'give', kind: 'item.ration' })
  rt.world.satiety = 0
  rt.world.hungerClock = 4
  assert.equal(meter.render(rt).value, 0)
  assert.equal((await rt.command({ type: 'use', usage: 'eat', itemId: food.result.id })).status, 'completed')
  assert.equal(meter.render(rt).value, 149)
  rt.world.satiety = 300
  assert.ok(meter.visible(rt))
  assert.equal(meter.render(rt).value, meter.render(rt).max)
})

test('生存成长：饥饿、进食、药水、戒指、护甲和升级卷轴', async () => {
  const rt = assemble().newRun({ seed: 5, hero: true })
  const world = rt.world
  const hero = heroOf(world)
  assert.equal(hero.level, 1)
  assert.equal(hero.maxHp, 30)
  assert.ok(statusesOf(world, hero).some(status => status.kind === 'status.hunger'))
  const beforeSatiety = world.satiety
  const pasty = await rt.command({ type: 'give', kind: 'item.pasty' })
  assert.equal((await rt.command({ type: 'use', usage: 'eat', itemId: pasty.result.id })).status, 'completed')
  assert.ok(world.satiety > beforeSatiety)

  const potion = await rt.command({ type: 'give', kind: 'item.strength-potion' })
  await rt.command({ type: 'use', usage: 'use', itemId: potion.result.id })
  assert.equal(hero.baseStr, 13)
  assert.equal(hero.str, 13)
  const ring = await rt.command({ type: 'give', kind: 'item.ring-might' })
  assert.equal((await rt.command({ type: 'equip', itemId: ring.result.id })).status, 'completed')
  assert.equal(hero.str, 14)
  assert.equal((await rt.command({ type: 'unequip', slot: 'ring' })).status, 'completed')
  assert.equal(hero.str, 13)

  const armor = await rt.command({ type: 'give', kind: 'item.armor' })
  await rt.command({ type: 'equip', itemId: armor.result.id })
  const scroll = await rt.command({ type: 'give', kind: 'item.scroll-upgrade' })
  const upgraded = await rt.command({ type: 'use', usage: 'use', itemId: scroll.result.id, targetId: armor.result.id })
  assert.equal(upgraded.status, 'completed')
  assert.equal(world.items[armor.result.id].level, 1)
  hero.hp = hero.maxHp
  await rt.command({ type: 'hurt', amount: 8 })
  assert.equal(hero.hp, hero.maxHp - 3, '8 点物理伤害被强化的皮甲挡下 5 点')

  const xp = await rt.command({ type: 'give', kind: 'item.experience-potion' })
  await rt.command({ type: 'use', usage: 'use', itemId: xp.result.id })
  assert.equal(hero.level, 2)
  assert.equal(hero.maxHp, 38)

  const horn = await rt.command({ type: 'give', kind: 'item.horn-of-plenty' })
  await rt.command({ type: 'equip', itemId: horn.result.id })
  const relic = world.items[horn.result.id]
  relic.charges = 1
  world.satiety = 100
  const eaten = await rt.command({ type: 'use', usage: 'use', itemId: relic.id })
  assert.equal(eaten.status, 'completed')
  assert.equal(relic.charges, 0)
  assert.ok(world.satiety > 100)
})

test('每根法杖都有独立贴图，且帧都存在于法杖图集', () => {
  const rt = assemble().newRun({ seed: 7, hero: true })
  const wands = Object.values(rt.content.arcts).filter(arct =>
    arct.category === 'item' && (arct.kind.endsWith('-wand') || arct.kind === 'item.stun-staff'))
  assert.ok(wands.length >= 12)
  const textures = wands.map(arct => typeof arct.display.texture === 'function'
    ? arct.display.texture({ item: { charges: 1 } })
    : arct.display.texture)
  assert.equal(new Set(textures).size, wands.length, '不同法杖不能共用贴图')
  const frames = rt.content.assets['original.wands'].frames
  for (const texture of textures) {
    assert.ok(texture.startsWith('original.wands#'), `${texture} 应指向法杖图集`)
    assert.notEqual(frames[texture.split('#')[1]], undefined, `法杖图集缺少帧 ${texture}`)
  }
})

test('法杖与戒指：解离、棱光、冲击波、生长、武力之戒和能量之戒', async () => {
  const rt = assemble().newRun({ seed: 8, hero: true })
  const world = rt.world
  const hero = heroOf(world)
  const map = world.curLevel
  const spawnGuard = async () => {
    const pos = freeAdjacent(rt)
    assert.ok(pos != null)
    return world.entities[(await rt.command({ type: 'spawn', kind: 'mob.guard', pos })).result.id]
  }
  const wand = async (kind, targetCell) => {
    const given = await rt.command({ type: 'give', kind })
    return rt.command({ type: 'use', usage: 'use', itemId: given.result.id, targetCell })
  }

  const guard = await spawnGuard()
  const hp = guard.hp
  assert.equal((await wand('item.disintegration-wand', guard.pos)).status, 'completed')
  assert.equal(guard.hp, hp - 5, '解离光束造成 5 点魔法伤害')
  assert.equal((await wand('item.prismatic-wand', guard.pos)).status, 'completed')
  assert.ok(statusesOf(world, guard).some(status => status.kind === 'status.blind'))

  const guard2 = await spawnGuard()
  const hp2 = guard2.hp
  assert.equal((await wand('item.blast-wave-wand', guard2.pos)).status, 'completed')
  assert.equal(guard2.hp, hp2 - 2)
  assert.ok(statusesOf(world, guard2).some(status => status.kind === 'status.stun'))

  const grass = freeAdjacent(rt)
  assert.ok(grass != null)
  assert.equal((await wand('item.regrowth-wand', grass)).status, 'completed')
  assert.equal(map.grid[grass], T.TALL_GRASS)

  assert.equal((await rt.command({ type: 'unequip', slot: 'weapon' })).status, 'completed')
  const force = await rt.command({ type: 'give', kind: 'item.ring-force' })
  await rt.command({ type: 'equip', itemId: force.result.id })
  assert.deepEqual(damageRange(world, hero), [3, 7], '武力之戒提高空手伤害')

  const energy = await rt.command({ type: 'give', kind: 'item.ring-energy' })
  await rt.command({ type: 'equip', itemId: energy.result.id })
  const wandItem = world.items[(await rt.command({ type: 'give', kind: 'item.magic-missile-wand' })).result.id]
  wandItem.charges = 0
  for (const entity of Object.values(world.entities)) {
    if (entity.category === 'char' && entity.id !== world.heroId && entity.hostile !== false) {
      await rt.command({ type: 'remove', id: entity.id })
    }
  }
  world.hungerClock = 5
  hungerTick(null, world, { char: hero })
  assert.equal(wandItem.charges, 1, '能量之戒应恢复 1 发充能')
})

test('敌人机制：骷髅死亡爆炸、死灵法师召唤和植物陷阱', async () => {
  const rt = assemble().newRun({ seed: 6, hero: true })
  assert.equal((await rt.command({ type: 'unequip', slot: 'body' })).status, 'completed')
  const world = rt.world
  const hero = heroOf(world)
  const map = world.curLevel
  const skeletonCell = freeAdjacent(rt)
  assert.ok(skeletonCell != null)
  const skeleton = await rt.command({ type: 'spawn', kind: 'mob.skeleton', pos: skeletonCell })
  hero.hp = hero.maxHp
  await rt.command({ type: 'hurt', targetId: skeleton.result.id, amount: 999 })
  assert.ok(hero.hp < hero.maxHp, '骷髅死亡爆炸应伤到相邻英雄')

  const candidates = []
  for (let pos = 0; pos < map.grid.length; pos++) {
    if (pos === hero.pos || map.entities[pos] || map.plants?.[pos] || map.heaps?.[pos] || map.ground?.[pos]) continue
    if (!passable(map, pos)) continue
    const dx = Math.abs((pos % map.width) - (hero.pos % map.width))
    const dy = Math.abs(Math.floor(pos / map.width) - Math.floor(hero.pos / map.width))
    if (dx + dy === 2 && canSee(map, pos, hero.pos, 7)) candidates.push(pos)
  }
  assert.ok(candidates.length)
  const necro = await rt.command({ type: 'spawn', kind: 'mob.necromancer', pos: candidates[0] })
  world.entities[necro.result.id].turn = 3
  await rt.command({ type: 'tick', n: 1 })
  assert.ok(Object.values(world.entities).some(entity => entity.kind === 'mob.necro-skeleton'
    && entity.ownerSummonerId === necro.result.id), '死灵法师应召唤骷髅')

  const blindCell = freeAdjacent(rt)
  assert.ok(blindCell != null)
  await rt.command({ type: 'spawn', kind: 'plant.blindweed', pos: blindCell })
  await rt.command({ type: 'move', to: blindCell })
  assert.ok(statusesOf(world, hero).some(status => status.kind === 'status.blind'))

  const teleportCell = freeAdjacent(rt)
  assert.ok(teleportCell != null)
  await rt.command({ type: 'spawn', kind: 'trap.teleporting', pos: teleportCell })
  const at = hero.pos
  // 植物测试后英雄可能在地图另一处，选它旁边的空格重放陷阱。
  if (map.grid[hero.pos] === map.exit) return
  const trapCell = neighbours(map, hero.pos).find(pos => passable(map, pos) && !map.entities[pos] && !map.plants?.[pos] && !map.ground?.[pos] && !map.heaps?.[pos] && pos !== map.exit)
  if (trapCell == null) return
  await rt.command({ type: 'spawn', kind: 'trap.teleporting', pos: trapCell })
  await rt.command({ type: 'move', to: trapCell })
  assert.notEqual(hero.pos, at)
  assert.equal(map.ground[trapCell], undefined)
})
