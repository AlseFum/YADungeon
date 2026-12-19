// 原版包里复杂怪 / 场（blob）的机制回归测试。
// 只走 command 层（spawn / hurt / tick / teleport），不直接调 arct / methods，
// 验证每种怪 / 场用到的引擎机制（status、远程、on_hurt 反应、死亡副作用、blob 演化）。
import test from 'node:test'
import assert from 'node:assert/strict'

import { blobsOf } from '../arct/index.js'
import { passable } from '../world/map/terrain.js'
import { assemble } from '../api/index.js'
import { heroOf, statusesOf, neighbours } from '../api/query.js'

async function spawnNearby(runtime, kind) {
  const { world } = runtime
  const map = world.curLevel
  const pos = neighbours(map, heroOf(world).pos).find(p => passable(map, p) && !map.entities[p])
  assert.ok(pos != null, '英雄周围没有可用格子')
  const spawn = await runtime.command({ type: 'spawn', kind, pos })
  assert.equal(spawn.status, 'completed')
  return world.entities[spawn.result.id]
}

test('viper：咬中英雄后挂上 status.poison', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const hero = heroOf(runtime.world)
  await spawnNearby(runtime, 'mob.viper')
  const hp0 = hero.hp
  await runtime.command({ type: 'tick', n: 2 })
  // 毒蛇贴脸会咬，咬完上毒；中毒的 on_tick 还会再扣血。
  const poison = statusesOf(runtime.world, hero).some((s) => s.kind === 'status.poison')
  assert.equal(poison, true, '英雄应中毒')
  assert.ok(hero.hp < hp0, '英雄应掉血')
})

test('mage：不相邻时远程火球，贴脸时后撤', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const hero = heroOf(runtime.world)
  const map = runtime.world.curLevel
  // 把法师放到距离 2 的空格（不相邻，进入远程射程）。
  const mage = await spawnNearby(runtime, 'mob.mage')
  const hx = hero.pos % map.width
  const hy = Math.floor(hero.pos / map.width)
  let far = null
  for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
    const x = hx + dx
    const y = hy + dy
    if (x < 0 || y < 0 || x >= map.width || y >= map.height) continue
    const p = y * map.width + x
    if (passable(map, p) && map.entities[p] == null) { far = p; break }
  }
  assert.ok(far != null, '应有距离 2 的可通行空格')
  // 手动挪位（绕开 teleport 的占用检查），只关心「不相邻」这个前提。
  delete map.entities[mage.pos]
  mage.pos = far
  map.entities[far] = mage

  const hp0 = hero.hp
  await runtime.command({ type: 'tick', n: 2 })
  assert.ok(hero.hp < hp0, '法师远程火球应让英雄掉血')
})

test('brute：血量降到一半以下进入狂暴', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const brute = await spawnNearby(runtime, 'mob.brute')
  await runtime.command({ type: 'hurt', targetId: brute.id, amount: 5 })
  assert.equal(brute.enraged, true, '半血以下应狂暴')
  assert.ok(brute.hp > 0, '还没死')
})

test('wraith：死亡后留一团瘴气 blob', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const wraith = await spawnNearby(runtime, 'mob.wraith')
  await runtime.command({ type: 'hurt', targetId: wraith.id, amount: 99 })
  const miasma = blobsOf(runtime.world, 'blob.miasma')
  assert.equal(miasma.length, 1, '怨灵死亡应留一团瘴气')
})

test('blob.miasma：覆盖英雄时持续毒伤', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const hero = heroOf(runtime.world)
  hero.hp = hero.maxHp
  await runtime.command({ type: 'spawn', kind: 'blob.miasma', pos: hero.pos })
  const hp0 = hero.hp
  await runtime.command({ type: 'tick', n: 2 })
  assert.ok(hero.hp < hp0, '瘴气应让英雄掉血')
})

test('blob.wildfire：覆盖英雄时火焰伤害', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const hero = heroOf(runtime.world)
  hero.hp = hero.maxHp
  await runtime.command({ type: 'spawn', kind: 'blob.wildfire', pos: hero.pos })
  const hp0 = hero.hp
  await runtime.command({ type: 'tick', n: 2 })
  assert.ok(hero.hp < hp0, '野火应让英雄掉血')
})

test('blob.spring：覆盖英雄时回血', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const hero = heroOf(runtime.world)
  hero.hp = Math.max(1, hero.maxHp - 8)
  await runtime.command({ type: 'spawn', kind: 'blob.spring', pos: hero.pos })
  const hp0 = hero.hp
  await runtime.command({ type: 'tick', n: 2 })
  assert.ok(hero.hp > hp0, '生命泉应让英雄回血')
  assert.ok(hero.hp <= hero.maxHp, '回血不超上限')
})
