import test from 'node:test'
import assert from 'node:assert/strict'
import { boot, startRun, game, heroOf, debugClearMobs, debugExecute, debugTeleport } from '../game.js'
import { settings } from '../settings.js'
import { neighbours, passable, T } from '../engine.js'
import { walkTo, stopWalk } from '../walk.js'

await boot()
async function setup() {
  startRun('42')
  await debugClearMobs()
  settings.autoInteract = true
  return game.world.curLevel
}

test('关闭时只移动，开启后点击脚下拾取，途中取消不追加动作', async () => {
  const map = await setup()
  const start = heroOf().pos
  const dest = neighbours(map, start).find(p => passable(map, p) && !map.entities[p])
  await debugExecute({ type: 'place', kind: 'item.potion', pos: dest })
  settings.autoInteract = false
  await walkTo(dest)
  assert.equal(heroOf().pos, dest)
  assert.ok(map.ground[dest])
  await walkTo(start)
  settings.autoInteract = true
  const moving = walkTo(dest)
  stopWalk()
  await moving
  assert.ok(map.ground[dest])
  await walkTo(dest)
  assert.ok(!map.ground[dest])
})

test('点击斜向物品，移动到目标后自动拾取', async () => {
  const map = await setup()
  const start = heroOf().pos
  const dest = neighbours(map, start, true).find(p => !neighbours(map, start).includes(p) && passable(map, p) && !map.entities[p])
  await debugExecute({ type: 'place', kind: 'item.potion', pos: dest })
  assert.ok(map.ground[dest])
  await walkTo(dest)
  assert.equal(heroOf().pos, dest)
  assert.ok(!map.ground[dest])
})

test('点击相邻炼金台打开工坊，不移动；视野内有敌人时不打开', async () => {
  const map = await setup()
  const start = heroOf().pos
  const [table, enemy] = neighbours(map, start).filter(p => passable(map, p) && !map.entities[p])
  map.grid[table] = T.ALCHEMY
  await walkTo(table)
  assert.equal(game.view?.view, 'original.workshop')
  assert.equal(heroOf().pos, start)
  game.view = null
  await debugExecute({ type: 'spawn', kind: 'mob.rat', pos: enemy })
  assert.ok(map.entities[enemy] && map.visible[enemy])
  await walkTo(table)
  assert.equal(game.view, null)
})

test('走到点击的楼梯自动下楼，点击脚下入口自动上楼', async () => {
  const map = await setup()
  const from = neighbours(map, map.exit).find(p => passable(map, p) && !map.entities[p])
  await debugTeleport(from % map.width, Math.floor(from / map.width))
  await walkTo(map.exit)
  assert.equal(game.world.depth, 2)
  await debugClearMobs()
  await walkTo(game.world.curLevel.entrance)
  assert.equal(game.world.depth, 1)
})
