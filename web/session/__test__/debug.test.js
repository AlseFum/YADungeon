// 页面内调试器的会话层：快照、内容目录、命令封装。
// 直接 boot + startRun，验证面板拿到的数据与按钮走的是同一条命令入口。
import test from 'node:test'
import assert from 'node:assert/strict'
import { passable } from '../../../engine/api/query.js'

import {
  boot,
  debugCatalog,
  debugExecute,
  debugGiveItem,
  debugReveal,
  debugRooms,
  debugSnapshot,
  debugTerrainNames,
  debugTeleport,
  game,
  startRun
} from '../game.js'

test('调试器：快照、目录、给物品、传送、揭示地图', async () => {
  await boot()
  startRun('42')

  const snap = debugSnapshot()
  assert.ok(snap)
  assert.equal(snap.seed, 42)
  assert.equal(snap.depth, 1)
  assert.ok(snap.rooms > 0)
  assert.ok(snap.tileName)
  assert.deepEqual(snap.packs, ['core', 'original'])
  assert.ok(snap.roomTypes.includes('room.meadow'), `首层应有草径：${snap.roomTypes.join(' · ')}`)
  assert.ok(snap.roomTypes.includes('room.pillars'), '首层应有折柱厅')
  assert.equal(debugRooms().length, snap.rooms)

  const chars = debugCatalog('char')
  assert.ok(chars.some((entry) => entry.kind === 'mob.rat'))
  assert.ok(chars.every((entry) => entry.kind !== 'hero'), '英雄不应出现在刷怪列表')
  assert.ok(debugCatalog('item').some((entry) => entry.kind === 'item.potion'))
  assert.ok(debugTerrainNames().some((entry) => entry.name === 'ALCHEMY'))

  const gold = await debugExecute({ type: 'gold', amount: 7 })
  assert.equal(gold.result.gold, 7)
  assert.equal(game.world.gold, 7)

  const given = await debugGiveItem('item.potion', 2)
  assert.equal(given.status, 'completed')
  assert.equal(given.result.quantity, 2)

  const map = game.world.curLevel
  const dest = map.grid.findIndex((_, p) => !map.visited[p] && passable(map, p) && !map.entities[p])
  assert.ok(dest >= 0)
  const moved = await debugTeleport(dest % map.width, Math.floor(dest / map.width))
  assert.equal(moved.status, 'completed')
  assert.ok(map.visible[dest], '传送后落脚点应立即可见')
  assert.ok(map.visited[dest])
  assert.equal(map.knownTiles[dest], map.grid[dest])
  assert.ok(!map.visible[snap.pos] && map.visited[snap.pos], '原位置离开视野但保留探索记录')

  await debugReveal()
  assert.ok(game.world.curLevel.visited.every(Boolean), '揭示后整层都已探索')

  // 无效目标在面板拿到结构化拒绝，而不是异常。
  const rejected = await debugExecute({ type: 'remove', id: 999999 })
  assert.equal(rejected.status, 'rejected')
})
