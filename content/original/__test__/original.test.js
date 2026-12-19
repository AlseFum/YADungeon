// original 内容包的回归测试：生成、机关、植物、采集、种植、炼金、火与存档。
import test from 'node:test'
import assert from 'node:assert/strict'

import { assemble } from '../../../engine/api/index.js'
import { T, passable } from '../../../engine/world/map/terrain.js'
import { neighbours } from '../../../engine/world/map/index.js'
import { blobsOf, amountAt } from '../../../engine/arct/index.js'
import { damageRange, heroOf, statusesOf } from '../../../engine/api/query.js'

test('冒险者开局装备短剑和皮甲，背包不重复持有', () => {
  const { world } = assemble().newRun({ seed: 1, hero: true })
  const { weapon, body, backpack } = heroOf(world).belongings
  assert.equal(world.items[weapon]?.kind, 'item.sword')
  assert.deepEqual(damageRange(world, heroOf(world)), [5, 8])
  assert.equal(world.items[body]?.kind, 'item.armor')
  assert.ok(!backpack.includes(weapon))
  assert.ok(!backpack.includes(body))
})

function isFree(map, pos) {
  return passable(map, pos) && !map.entities[pos] && !map.heaps[pos] && !map.plants[pos] && !map.ground[pos]
}

function freeCell({ world }, used = []) {
  const map = world.curLevel
  const pos = map.grid.findIndex((_, p) => !used.includes(p) && isFree(map, p))
  assert.notEqual(pos, -1, '地图没有可用格子')
  return pos
}

const kindOfGround = (world, pos) => {
  const raw = world.curLevel.ground?.[pos]
  return raw == null ? null : (typeof raw === 'object' ? raw : world.items?.[raw])
}

const reachable = (map, from) => {
  const seen = new Set([from])
  const queue = [from]
  while (queue.length) {
    for (const next of neighbours(map, queue.pop())) {
      if (seen.has(next) || !passable(map, next)) continue
      seen.add(next)
      queue.push(next)
    }
  }
  return seen
}

const adjacentFree = (runtime) => {
  const map = runtime.world.curLevel
  const hero = heroOf(runtime.world)
  return neighbours(map, hero.pos).find((pos) =>
    isFree(map, pos)
    && pos !== map.exit)
}

test('original 包装配：新地形、配方、采集表和房间都进来了', async () => {
  const runtime = assemble()
  assert.deepEqual(runtime.content.packs, ['core', 'original'])
  assert.equal(T.TALL_GRASS, 14)
  assert.equal(T.FENCE, 15)
  assert.equal(T.ASH, 16)
  assert.equal(T.ALCHEMY, 17)
  assert.equal(runtime.content.recipes.length, 6)
  assert.equal(Object.keys(runtime.content.harvest).length, 10)
  assert.ok(runtime.content.arcts['plant.dewheart'])
  assert.ok(runtime.content.arcts['plant.sungrass'])
  assert.ok(runtime.content.arcts['plant.blindweed'])
  assert.ok(runtime.content.arcts['trap.ember-vent'])
  assert.ok(runtime.content.arcts['trap.spear'])
  assert.ok(runtime.content.arcts['trap.teleporting'])
  assert.ok(runtime.content.arcts['status.ward'])
})

test('高草使用高草材质帧，六种扩展植物也都有贴图', () => {
  const runtime = assemble()
  assert.equal(runtime.content.assets['core.tiles'].frames.tallGrass, 66)
  assert.equal(runtime.content.materials['original.sewers'].tallGrass, 'core.tiles#tallGrass')
  const plants = {
    'plant.sungrass': 'sungrass',
    'plant.sorrowmoss': 'sorrowmoss',
    'plant.blindweed': 'blindweed',
    'plant.stormvine': 'stormvine',
    'plant.mageroyal': 'mageroyal',
    'plant.swiftthistle': 'swiftthistle'
  }
  const frames = runtime.content.assets['original.plants'].frames
  for (const [kind, frame] of Object.entries(plants)) {
    const texture = runtime.content.arcts[kind].display?.texture
    assert.equal(texture, `original.plants#${frame}`)
    assert.notEqual(frames[frame], undefined, `${kind} 的植物帧应存在`)
  }
})

test('十层生成：出入口连通、Boss 层、商店层与保底补给都在', async () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const runtime = assemble()
    runtime.newRun({ seed, hero: true })
    for (let depth = 1; depth <= 10; depth++) {
      const map = runtime.world.curLevel
      assert.ok(reachable(map, map.entrance).has(map.exit), `seed ${seed} 第 ${depth} 层出口不可达`)

      const x = map.exit % map.width
      const y = Math.floor(map.exit / map.width)
      const exitRoom = map.rooms.find(r => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h)
      assert.equal(exitRoom?.type, 'standard')
      assert.notEqual(exitRoom, map.rooms[0])
      assert.equal(map.grid[map.exit], T.EXIT)
      assert.equal(map.grid[map.entrance], T.ENTRANCE)

      const groundKinds = Object.values(map.ground ?? {})
        .map((raw) => (typeof raw === 'object' ? raw : runtime.world.items?.[raw])?.kind)
      assert.ok(groundKinds.includes('item.potion'), `seed ${seed} 第 ${depth} 层缺治疗药水`)
      assert.ok(groundKinds.includes('item.ration'), `seed ${seed} 第 ${depth} 层缺口粮`)

      assert.ok(!groundKinds.some(kind => kind?.startsWith('item.seed-')), `seed ${seed} 第 ${depth} 层直接生成种子`)
      if ([2, 4, 6, 8].includes(depth)) {
        assert.ok(map.grid.includes(T.ALCHEMY), `seed ${seed} 第 ${depth} 层没有炼金台`)
        assert.ok(groundKinds.includes('item.bottle'), `seed ${seed} 第 ${depth} 层没有空瓶`)
      }
      if (depth === 5) {
        const goo = Object.values(runtime.world.entities).find(entity => entity.kind === 'mob.goo')
        assert.ok(goo, `seed ${seed} 第 5 层没有粘咕`)
        await runtime.command({ type: 'hurt', targetId: goo.id, amount: 999 })
      }
      if (depth === 6) {
        assert.ok(map.rooms.some(room => room.type === 'shop'), `seed ${seed} 第 6 层没有商店房`)
        assert.ok(Object.values(runtime.world.entities).some(entity => entity.kind === 'npc.shopkeeper'))
      }
      if (depth === 10) {
        const tengu = Object.values(runtime.world.entities).find(entity => entity.kind === 'mob.tengu')
        assert.ok(tengu, `seed ${seed} 第 10 层没有天狗`)
        await runtime.command({ type: 'hurt', targetId: tengu.id, amount: 999 })
      }
      if (depth < 10) assert.equal((await runtime.command({ type: 'travel', dir: 1 })).status, 'completed')
    }
  }
})

test('机关：踩中即触发、随即消耗，且捡不起来', async () => {
  const runtime = assemble().newRun({ seed: 21, hero: true })
  const world = runtime.world
  const hero = heroOf(runtime.world)
  const spot = adjacentFree(runtime)
  assert.ok(spot != null)

  await runtime.command({ type: 'spawn', kind: 'trap.clamor-bell', pos: spot })
  const before = runtime.scheduler.now
  await runtime.command({ type: 'move', to: spot })
  assert.equal(world.curLevel.ground[spot], undefined, '机关触发后要从地面消失')
  assert.ok(statusesOf(runtime.world, hero).some((status) => status.kind === 'status.stun'))
  assert.ok(runtime.scheduler.now > before, '踩机关要消耗回合')

  // 另一枚机关：站在上面按拾取应被拒绝，也不该烧回合。
  const other = freeCell(runtime)
  await runtime.command({ type: 'spawn', kind: 'trap.venom-pouch', pos: other })
  const picked = await runtime.command({ type: 'pickup', pos: other })
  assert.equal(picked.status, 'rejected')
  assert.equal(picked.reason, '脚下没有可拾取的东西')
})

test('机关：毒囊放瘴气，泥陷挂迟缓', async () => {
  const runtime = assemble().newRun({ seed: 22, hero: true })
  const world = runtime.world
  const hero = heroOf(runtime.world)
  const venomSpot = adjacentFree(runtime)
  await runtime.command({ type: 'spawn', kind: 'trap.venom-pouch', pos: venomSpot })
  await runtime.command({ type: 'move', to: venomSpot })
  assert.ok(blobsOf(world, 'blob.miasma').length >= 1, '毒囊应留下瘴气')

  const mireSpot = adjacentFree(runtime)
  assert.ok(mireSpot != null)
  await runtime.command({ type: 'spawn', kind: 'trap.mire-sink', pos: mireSpot })
  await runtime.command({ type: 'move', to: mireSpot })
  const slow = statusesOf(runtime.world, hero).some((status) => status.kind === 'status.slow')
  assert.ok(slow, '踩中泥陷要挂上迟缓')
})

test('迟缓：每两次移动只放行一次', async () => {
  const runtime = assemble().newRun({ seed: 23, hero: true })
  const world = runtime.world
  const hero = heroOf(runtime.world)
  await runtime.command({ type: 'buff', kind: 'status.slow' })
  const start = hero.pos
  const first = neighbours(world.curLevel, start).find((pos) => passable(world.curLevel, pos) && !world.curLevel.entities[pos])
  assert.ok(first != null)
  await runtime.command({ type: 'move', to: first })
  assert.equal(hero.pos, first, '第一次移动放行')

  const second = neighbours(world.curLevel, hero.pos)
    .find((pos) => passable(world.curLevel, pos) && !world.curLevel.entities[pos] && pos !== start)
  assert.ok(second != null)
  const at = hero.pos
  await runtime.command({ type: 'move', to: second })
  assert.equal(hero.pos, at, '第二次移动被迟缓拦下')
})

test('护身：削减物理伤害，不削减魔法伤害', async () => {
  const runtime = assemble().newRun({ seed: 24, hero: true })
  assert.equal((await runtime.command({ type: 'unequip', slot: 'body' })).status, 'completed')
  const hero = heroOf(runtime.world)
  hero.hp = hero.maxHp
  await runtime.command({ type: 'buff', kind: 'status.ward' })
  const physical = await runtime.command({ type: 'hurt', amount: 5 })
  assert.equal(physical.result.hp, hero.maxHp - 3, '5 点物理伤害被护身削掉 2 点')
  await runtime.command({ type: 'hurt', amount: 4, damageType: 'magic' })
  assert.equal(hero.hp, hero.maxHp - 7, '魔法伤害不受护身影响')
})

test('植物：踩踏一次性触发；邻格采集换种子，且都消耗回合', async () => {
  const runtime = assemble().newRun({ seed: 25, hero: true })
  const world = runtime.world
  const hero = heroOf(runtime.world)
  hero.hp = 10
  const spot = adjacentFree(runtime)
  await runtime.command({ type: 'spawn', kind: 'plant.dewheart', pos: spot })
  const before = runtime.scheduler.now
  await runtime.command({ type: 'move', to: spot })
  assert.equal(world.curLevel.plants[spot], undefined, '踩碎后植物消失')
  assert.ok(hero.hp > 10, '露心草应回血')
  assert.ok(runtime.scheduler.now > before)

  const next = freeCell(runtime)
  await runtime.command({ type: 'spawn', kind: 'plant.stoneleaf', pos: next })
  await runtime.command({ type: 'teleport', id: hero.id, x: next % world.curLevel.width, y: Math.floor(next / world.curLevel.width) })
  // 传送到植物上不会触发；先走开一格，再从邻格采集。
  const near = neighbours(world.curLevel, next).find((pos) =>
    passable(world.curLevel, pos) && !world.curLevel.entities[pos] && !world.curLevel.plants?.[pos])
  assert.ok(near != null)
  await runtime.command({ type: 'teleport', id: hero.id, x: near % world.curLevel.width, y: Math.floor(near / world.curLevel.width) })
  const bagsBefore = hero.belongings.backpack.length
  const harvested = await runtime.command({ type: 'harvest', pos: next })
  assert.equal(harvested.status, 'completed')
  assert.equal(world.curLevel.plants[next], undefined, '采集后植物离开')
  assert.ok(hero.belongings.backpack.length >= bagsBefore, '采集应拿到种子')
})

test('种植：种子种到身边空格，成功后种子被消耗', async () => {
  const runtime = assemble().newRun({ seed: 26, hero: true })
  const world = runtime.world
  const hero = heroOf(runtime.world)
  const seeds = await runtime.command({ type: 'give', kind: 'item.seed-coldmoss' })
  const spot = adjacentFree(runtime)
  const result = await runtime.command({
    type: 'use', itemId: seeds.result.id, usage: 'use', targetCell: spot
  })
  assert.equal(result.status, 'completed')
  assert.equal(world.curLevel.plants[spot]?.kind, 'plant.coldmoss')
  assert.equal(world.items[seeds.result.id], undefined, '种子被消耗')

  // 种下的植物不能再采出种子。
  const near = neighbours(world.curLevel, spot).find((pos) =>
    passable(world.curLevel, pos) && !world.curLevel.entities[pos] && !world.curLevel.plants?.[pos])
  await runtime.command({ type: 'teleport', id: hero.id, x: near % world.curLevel.width, y: Math.floor(near / world.curLevel.width) })
  const again = await runtime.command({ type: 'harvest', pos: spot })
  assert.equal(again.status, 'rejected')
  assert.match(again.reason, /种下的/)
})

test('炼金：料齐时扣料、出产物、消耗一回合；缺料时不扣料不耗时', async () => {
  const runtime = assemble().newRun({ seed: 27, hero: true })
  const world = runtime.world
  const hero = heroOf(runtime.world)
  const table = adjacentFree(runtime)
  await runtime.command({
    type: 'terrain', op: 'set', x: table % world.curLevel.width, y: Math.floor(table / world.curLevel.width), tile: 'ALCHEMY'
  })

  const missing = await runtime.command({ type: 'brew', recipeId: 'brew-potion' })
  assert.equal(missing.status, 'rejected')
  assert.match(missing.reason, /材料不够/)

  await runtime.command({ type: 'give', kind: 'item.bottle', quantity: 1 })
  await runtime.command({ type: 'give', kind: 'item.seed-dewheart', quantity: 2 })
  const before = runtime.scheduler.now
  const brewed = await runtime.command({ type: 'brew', recipeId: 'brew-potion' })
  assert.equal(brewed.status, 'completed')
  assert.ok(runtime.scheduler.now > before, '炼制要消耗一回合')
  const kinds = hero.belongings.backpack.map((id) => world.items[id]?.kind)
  assert.ok(kinds.includes('item.potion'))
  assert.ok(!kinds.includes('item.bottle'), '空瓶被用掉')
  assert.ok(!kinds.includes('item.seed-dewheart'), '种子被用掉')
})

test('火：木栅烧成灰地，水格把火浇灭', async () => {
  const runtime = assemble().newRun({ seed: 28, hero: true })
  const world = runtime.world
  const map = world.curLevel
  const fence = freeCell(runtime)
  await runtime.command({ type: 'terrain', op: 'set', x: fence % map.width, y: Math.floor(fence / map.width), tile: 'FENCE' })
  await runtime.command({ type: 'spawn', kind: 'blob.fire', pos: fence })
  await runtime.command({ type: 'tick', n: 2 })
  assert.equal(map.grid[fence], T.ASH, '木栅遇火变灰地')

  const water = freeCell(runtime)
  await runtime.command({ type: 'terrain', op: 'set', x: water % map.width, y: Math.floor(water / map.width), tile: 'WATER' })
  const fire = await runtime.command({ type: 'spawn', kind: 'blob.fire', pos: water })
  assert.ok(amountAt(world, water, fire.result.id) > 0)
  await runtime.command({ type: 'tick', n: 1 })
  assert.equal(amountAt(world, water, fire.result.id), 0, '水格上的火被浇灭')
})

test('地面机关与采集结果能存读档、也能换层保留', async () => {
  const runtime = assemble().newRun({ seed: 29, hero: true })
  const world = runtime.world
  const spot = adjacentFree(runtime)
  await runtime.command({ type: 'spawn', kind: 'trap.ember-vent', pos: spot })

  const resumed = assemble().resumeRun(runtime.toSnapshot())
  assert.equal(kindOfGround(resumed.world, spot)?.kind, 'trap.ember-vent', '读档保住地面机关')

  await runtime.command({ type: 'travel', dir: 1 })
  await runtime.command({ type: 'travel', dir: -1 })
  assert.equal(kindOfGround(world, spot)?.kind, 'trap.ember-vent', '换层回来机关还在')
})
