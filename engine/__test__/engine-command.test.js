// engine 命令层的回归测试：玩家意图 / 工具命令 / doaction / 英雄出生。
// 这里全部走 runtime.command，不直接调 arct / methods —— 命令层就是外部唯一入口。
import test from 'node:test'
import assert from 'node:assert/strict'

import { assemble } from '../api/index.js'
import { neighbours, idx, xOf, yOf } from '../world/map/index.js'
import { T, passable } from '../world/map/terrain.js'
import { createItem, dropIntoHeap } from '../arct/index.js'
import { vfxTake } from '../runtime/vfxqueue.js'
import { heroOf } from '../api/query.js'

function isFree(map, pos) {
  return passable(map, pos) && !map.entities[pos] && !map.heaps[pos] && !map.plants[pos] && !map.ground[pos]
}

function freeCell({ world }, used = []) {
  const map = world.curLevel
  const pos = map.grid.findIndex((_, p) => !used.includes(p) && isFree(map, p))
  assert.notEqual(pos, -1, '地图没有可用格子')
  return pos
}

test('newRun({ hero: true }) 在入口生成英雄并挂进调度', () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const world = runtime.world
  const hero = heroOf(runtime.world)
  assert.equal(hero.kind, 'hero')
  assert.equal(hero.pos, world.curLevel.entrance)
  assert.equal(world.entities[hero.id], hero)
  assert.ok(runtime.scheduler.all.has(hero.id), '英雄应该进入调度')

  const empty = assemble()
  empty.newRun({ seed: 3 })
  assert.equal(empty.world.heroId ?? null, null, '默认不建英雄')
})

test('玩家命令执行动作并推进一回合', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const world = runtime.world
  const hero = heroOf(runtime.world)
  const from = hero.pos
  const to = neighbours(world.curLevel, from)
    .find((pos) => passable(world.curLevel, pos) && !world.curLevel.entities[pos] && !world.curLevel.plants[pos])
  assert.ok(to != null, '入口附近应该有一格可走')

  const before = runtime.scheduler.now
  const moved = await runtime.command({ type: 'move', to })
  assert.equal(moved.status, 'completed')
  assert.deepEqual(moved.result, { type: 'move', to })
  assert.ok(moved.turn.cost > 0)
  assert.equal(hero.pos, to)
  assert.ok(runtime.scheduler.now > before)
  assert.equal(world.pendingIntent, null)
})

test('踩到草地上会把那一格踩平', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const world = runtime.world
  const hero = heroOf(runtime.world)
  const map = world.curLevel
  const to = neighbours(map, hero.pos).find((pos) => isFree(map, pos))
  assert.ok(to != null, '入口附近应该有一格可走')

  await runtime.command({ type: 'terrain', op: 'set', x: xOf(map, to), y: yOf(map, to), tile: 'GRASS' })
  assert.equal(map.grid[to], T.GRASS, '先铺一格草地')

  await runtime.command({ type: 'move', to })
  assert.equal(hero.pos, to)
  assert.equal(map.grid[to], T.WORN_GRASS, '踩过就变成被踩过的草')
  assert.ok(passable(map, to), '踩过的草照样能走')
})

test('穿过门后门自动关上', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const world = runtime.world
  const hero = heroOf(world)
  const map = world.curLevel
  const start = hero.pos
  const door = neighbours(map, start).find((pos) => isFree(map, pos))
  assert.ok(door != null)
  await runtime.command({ type: 'terrain', op: 'set', x: xOf(map, door), y: yOf(map, door), tile: 'DOOR' })
  await runtime.command({ type: 'move', to: door })
  assert.equal(hero.pos, door)
  assert.equal(map.grid[door], T.OPEN_DOOR)
  await runtime.command({ type: 'move', to: start })
  assert.equal(hero.pos, start)
  assert.equal(map.grid[door], T.DOOR, '离开门格后门应自动关上')
})

test('追兵关门后回到最后目击处，开门当回合被英雄突袭', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const world = runtime.world
  const hero = heroOf(world)
  const map = world.curLevel
  // 找三个横向连续空格：追兵 - 门 - 英雄。
  let line = null
  for (let y = 1; y < map.height - 1 && !line; y++) {
    for (let x = 1; x < map.width - 2; x++) {
      const s = y * map.width + x
      const c = s + 1
      const h = s + 2
      if ([s, c, h].every((pos) => isFree(map, pos))) {
        line = { s, c, h }
        break
      }
    }
  }
  assert.ok(line, '地图上应有可站立的三连格')
  delete map.entities[hero.pos]
  hero.pos = line.h
  map.entities[line.h] = hero
  map.grid[line.c] = T.DOOR
  const spawned = await runtime.command({ type: 'spawn', kind: 'mob.snake', pos: line.s })
  const snake = world.entities[spawned.result.id]
  snake.hp = 50
  snake.maxHp = 50
  snake.defenseSkill = 100000
  snake.state = 'hunting'
  snake.lastSeen = line.c

  await runtime.command({ type: 'tick', n: 1 })
  assert.equal(snake.pos, line.c, '追兵应走到最后目击的门格')
  assert.equal(map.grid[line.c], T.OPEN_DOOR, '追兵会打开挡路的门')
  assert.equal(snake.state, 'wandering', '开门这一回合它还没建立起对新视野的警觉')

  const before = snake.hp
  const attacked = await runtime.command({ type: 'attack', id: snake.id })
  assert.equal(attacked.status, 'completed')
  assert.ok(snake.hp < before, '突袭必定命中，即使蛇的闪避很高')
})

test('工具命令：spawn / give / hurt / heal / teleport / remove', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const world = runtime.world
  const hero = heroOf(runtime.world)

  const before = runtime.scheduler.now
  const cell = freeCell(runtime)
  const spawned = await runtime.command({ type: 'spawn', kind: 'mob.rat', pos: cell })
  assert.equal(spawned.status, 'completed')
  assert.equal(runtime.scheduler.now, before, '工具命令不推进时间')
  assert.equal(spawned.result.kind, 'mob.rat')
  const rat = world.entities[spawned.result.id]
  assert.equal(rat.pos, cell)
  assert.ok(runtime.scheduler.all.has(rat.id), '刷出来的怪要进调度')

  const given = await runtime.command({ type: 'give', kind: 'item.ration', quantity: 2 })
  assert.equal(given.status, 'completed')
  assert.equal(given.result.quantity, 2)
  assert.ok(hero.belongings.backpack.includes(given.result.id))

  const hurt = await runtime.command({ type: 'hurt', targetId: rat.id, amount: 2 })
  assert.equal(hurt.result.hp, 4)
  assert.equal(hurt.result.absorbed, 0)

  const heal = await runtime.command({ type: 'heal', targetId: rat.id, amount: 1 })
  assert.equal(heal.result.hp, 5)
  assert.equal(heal.result.max, 6)

  const to = freeCell(runtime, [cell])
  const moved = await runtime.command({ type: 'teleport', id: rat.id, x: to % world.curLevel.width, y: Math.floor(to / world.curLevel.width) })
  assert.equal(moved.result.pos, to)
  assert.equal(rat.pos, to)

  const removed = await runtime.command({ type: 'remove', id: rat.id })
  assert.equal(removed.result.kind, 'mob.rat')
  assert.equal(world.entities[rat.id], undefined)
  assert.ok(!runtime.scheduler.all.has(rat.id))
})

test('工具命令：buff / set / terrain / name', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const world = runtime.world
  const hero = heroOf(runtime.world)

  const buff = await runtime.command({ type: 'buff', kind: 'status.poison' })
  assert.equal(buff.result.targetId, hero.id)
  assert.ok(hero.statuses.includes(buff.result.id))
  assert.ok(runtime.scheduler.all.has(buff.result.id), '状态也要进调度')

  const item = await runtime.command({ type: 'give', kind: 'item.potion' })
  const set = await runtime.command({ type: 'set', what: 'item', id: item.result.id, fields: { quantity: 3 } })
  assert.deepEqual(set.result.fields, { quantity: 3 })
  assert.equal(world.items[item.result.id].quantity, 3)

  const map = world.curLevel
  const pos = freeCell(runtime)
  const x = pos % map.width
  const y = Math.floor(pos / map.width)
  const before = await runtime.command({ type: 'terrain', op: 'get', x, y })
  const painted = await runtime.command({ type: 'terrain', op: 'set', x, y, tile: 'LAVA' })
  assert.equal(painted.result.name, 'LAVA')
  assert.equal(map.grid[pos], T.LAVA)
  assert.notEqual(before.result.name, 'LAVA')

  const named = await runtime.command({ type: 'name', name: '命令测试' })
  assert.equal(named.result.name, '命令测试')
  assert.equal((await runtime.command({ type: 'name' })).result.name, '命令测试')
})

test('工具命令：equip / unequip 直接改装备槽，不推进时间', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const world = runtime.world
  const hero = heroOf(runtime.world)
  const now = runtime.scheduler.now

  const given = await runtime.command({ type: 'give', kind: 'item.sword' })
  const equipped = await runtime.command({ type: 'equip', itemId: given.result.id })
  assert.equal(equipped.result.ok, true)
  assert.equal(hero.belongings.weapon, given.result.id)
  assert.ok(!hero.belongings.backpack.includes(given.result.id))

  const unequipped = await runtime.command({ type: 'unequip', slot: 'weapon' })
  assert.equal(unequipped.result.ok, true)
  assert.equal(hero.belongings.weapon, null)
  assert.ok(hero.belongings.backpack.includes(given.result.id))
  assert.equal(runtime.scheduler.now, now)
})

test('箱子挡路，邻格撞箱取物后才能进入', async () => {
  const rt = assemble().newRun({ seed: 3, hero: true })
  const hero = heroOf(rt.world)
  const map = rt.world.curLevel
  const start = hero.pos
  const pos = neighbours(map, start).find(p => isFree(map, p))
  await rt.command({ type: 'spawn', kind: 'heap.chest', pos })
  const item = createItem(rt.world, rt.content.arcts['item.ration'], {})
  dropIntoHeap(rt.world, rt.content.arcts, map.heaps[pos], item)
  assert.equal(passable(map, pos), false)
  await rt.command({ type: 'move', to: pos })
  assert.equal(hero.pos, start)
  assert.equal(map.heaps[pos], undefined)
  assert.equal(passable(map, pos), true)
  await rt.command({ type: 'move', to: pos })
  assert.equal(hero.pos, pos)
})

test('工具命令：open 把箱子打开（走内容的 on_open）', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const world = runtime.world
  const cell = freeCell(runtime)
  const spawned = await runtime.command({ type: 'spawn', kind: 'heap.chest', pos: cell })
  const chest = world.entities[spawned.result.id]
  assert.equal(chest.kind, 'heap.chest')
  // 空箱子会 on_open → 立刻 on_exhaust 消失；放一件东西才能看到 open 后的箱子。
  const item = createItem(world, runtime.content.arcts['item.ration'], {})
  dropIntoHeap(world, runtime.content.arcts, chest, item)

  const opened = await runtime.command({ type: 'open', heapId: chest.id })
  assert.equal(opened.result.ok, true)
  const next = world.curLevel.heaps[cell]
  assert.equal(next.kind, 'heap.open')
  assert.deepEqual(next.items, [item.id])
})

test('拾取播报捡到了什么；箱子拿空后不再播报', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const logs = []
  runtime.app = { log: (text) => logs.push(text) }
  const world = runtime.world
  const hero = heroOf(runtime.world)
  const cell = freeCell(runtime)
  const spawned = await runtime.command({ type: 'spawn', kind: 'heap.chest', pos: cell })
  const chest = world.entities[spawned.result.id]
  const item = createItem(world, runtime.content.arcts['item.ration'], {})
  dropIntoHeap(world, runtime.content.arcts, chest, item)
  await runtime.command({ type: 'open', heapId: chest.id })

  await runtime.command({ type: 'pickup', pos: cell })
  assert.ok(hero.belongings.backpack.includes(item.id))
  assert.ok(logs.includes('捡到了口粮'), `logs: ${logs.join(' / ')}`)
  assert.ok(!logs.some((line) => line.includes('箱子空了')))
  assert.equal(world.curLevel.heaps[cell], undefined)   // 拿空照旧消失，只是不再播报

  // 本来就是空箱子：打开后静默消失。
  const emptyCell = freeCell(runtime)
  const empty = await runtime.command({ type: 'spawn', kind: 'heap.chest', pos: emptyCell })
  const before = logs.length
  await runtime.command({ type: 'open', heapId: empty.result.id })
  assert.equal(world.curLevel.heaps[emptyCell], undefined)
  assert.equal(logs.length, before)
})

test('doaction 直接调 performAction，不推进时间', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const hero = heroOf(runtime.world)
  const now = runtime.scheduler.now

  const result = await runtime.command({ type: 'doaction', actorId: hero.id, action: { type: 'wait' } })
  assert.equal(result.status, 'completed')
  assert.equal(result.result.actorId, hero.id)
  assert.deepEqual(result.result.action, { type: 'wait' })
  assert.equal(result.result.result, true)
  assert.equal(result.result.advanced, false)
  assert.equal(runtime.scheduler.now, now)
})

test('clear mobs / tick / travel 走命令层', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const world = runtime.world
  const hero = heroOf(runtime.world)

  const first = await runtime.command({ type: 'spawn', kind: 'mob.slime', pos: freeCell(runtime) })
  const second = await runtime.command({ type: 'spawn', kind: 'mob.slime', pos: freeCell(runtime, [first.result.pos]) })
  assert.ok(world.entities[first.result.id] && world.entities[second.result.id])

  const cleared = await runtime.command({ type: 'clear', what: 'mobs' })
  assert.ok(cleared.result.removed >= 2)
  assert.equal(world.entities[world.heroId], hero, '英雄不清理')
  assert.equal(Object.values(world.entities).filter((e) => e.category === 'char').length, 1)

  const before = runtime.scheduler.now
  const tick = await runtime.command({ type: 'tick', n: 1 })
  assert.equal(tick.result.cost, 1)
  assert.equal(tick.result.now, before + 1)
  assert.equal(world.now, tick.result.now)

  // 入口没有楼梯可下时也应该是 completed + ok=false，而不是抛错。
  const down = await runtime.command({ type: 'travel', dir: 1 })
  assert.equal(down.status, 'completed')
  assert.equal(typeof down.result.ok, 'boolean')
})

test('未知命令 / false 结果 / 处理器抛错的状态区分', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  assert.deepEqual((await runtime.command({ type: 'nope' })).status, 'rejected')
  assert.equal((await runtime.command({})).reason, 'unknown-command')
  assert.equal((await runtime.command({ type: 'remove', id: 999999 })).reason, 'invalid-action')
  await assert.rejects(() => runtime.command({ type: 'spawn', kind: 'nope', pos: 0 }), /未知 kind/)
  await assert.rejects(() => runtime.command({ type: 'terrain', op: 'set', x: 0, y: 0, tile: 'NOPE' }), /未知地形/)
})

test('status.stun：攻击在裁决被拦下，消耗一层并烧掉这一回合', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const world = runtime.world
  const hero = heroOf(runtime.world)

  const buff = await runtime.command({ type: 'buff', kind: 'status.stun' })
  const stun = world.entities[buff.result.id]
  assert.equal(stun.layers, 2, '默认两层')

  const at = neighbours(world.curLevel, hero.pos).find((pos) =>
    !world.curLevel.entities[pos] && passable(world.curLevel, pos))
  assert.ok(at != null, '入口旁边应该有空格')
  const spawned = await runtime.command({ type: 'spawn', kind: 'mob.rat', pos: at })
  const rat = world.entities[spawned.result.id]
  await runtime.command({ type: 'set', what: 'entity', id: rat.id, fields: { hp: 40 } })
  const hp = rat.hp

  const first = await runtime.command({ type: 'attack', id: rat.id })
  assert.equal(first.status, 'completed')
  assert.ok(first.turn.cost > 0, '被拦下的攻击也要消耗回合')
  assert.equal(rat.hp, hp, '攻击被裁决拦下，目标不掉血')
  assert.equal(stun.layers, 1, '消耗一层')
  assert.equal(world.pendingIntent, null, '意图要被消费，否则 turn() 停不下来')

  await runtime.command({ type: 'attack', id: rat.id })
  assert.equal(rat.hp, hp, '第二层同样拦下')
  assert.equal(world.entities[stun.id], undefined, '层数耗尽后状态摘掉')
  assert.ok(!hero.statuses.includes(stun.id))
  assert.ok(!runtime.scheduler.all.has(stun.id), '调度里也要摘干净')

  await runtime.command({ type: 'attack', id: rat.id })
  assert.ok(rat.hp < hp, '战栗解除后攻击恢复')
})

test('item.stun-staff：开局发一把，冷光造成魔法伤害', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const world = runtime.world
  const hero = heroOf(runtime.world)
  const map = world.curLevel

  const staff = hero.belongings.backpack
    .map((id) => world.items[id])
    .find((item) => item?.kind === 'item.stun-staff')
  assert.ok(staff, '开局背包里应该有普通法杖')
  assert.equal(staff.charges, 5, '五发')

  // 找一条从英雄出发、沿途全空的直线，把老鼠放在尽头（2~4 格远）。
  const hx = xOf(map, hero.pos)
  const hy = yOf(map, hero.pos)
  let target = null
  for (let distance = 2; distance <= 4 && target == null; distance++) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const cells = []
      for (let step = 1; step <= distance; step++) {
        const x = hx + dx * step
        const y = hy + dy * step
        if (x < 0 || y < 0 || x >= map.width || y >= map.height) break
        const pos = idx(map, x, y)
        if (!passable(map, pos) || map.entities[pos] || map.plants[pos] || map.heaps[pos] || map.ground[pos]) break
        cells.push(pos)
      }
      if (cells.length === distance) { target = cells.at(-1); break }
    }
  }
  assert.ok(target != null, '入口周围应该有一条空的直线')

  const spawned = await runtime.command({ type: 'spawn', kind: 'mob.rat', pos: target })
  const rat = world.entities[spawned.result.id]
  await runtime.command({ type: 'set', what: 'entity', id: rat.id, fields: { hp: 40 } })

  const fired = await runtime.command({ type: 'use', itemId: staff.id, usage: 'use', targetCell: target })
  assert.equal(fired.status, 'completed')
  assert.ok(fired.turn.cost > 0, '开一发要烧掉一回合')

  const stun = (rat.statuses ?? [])
    .map((id) => world.entities[id])
    .find((entry) => entry?.kind === 'status.stun')
  assert.equal(stun, undefined)
  assert.equal(rat.hp, 36)
  assert.equal(staff.charges, 4, '用掉一发')
  assert.ok(hero.belongings.backpack.includes(staff.id), '法杖不消耗，还留在背包里')

  // 表现层靠这条事件画弹道：起点英雄、落点命中格、颜色来自物品的 projectile。
  const events = vfxTake(world).flatMap((batch) => batch.events)
  const shots = events.filter((event) => event.type === 'shot')
  assert.equal(shots.length, 1, '开一枪只发一条弹道')
  assert.equal(shots[0].sourceId, hero.id)
  assert.equal(shots[0].from, hero.pos)
  assert.equal(shots[0].to, target)
  assert.ok(shots[0].path.includes(target), 'path 要含途中的格子')
  assert.equal(shots[0].color, '#a8e4ff')
  assert.equal(shots[0].visible, true, '英雄和目标都在视野里才播')

  assert.ok(!events.some(event => event.type === 'stunned'))
})

test('眩晕符石：在实际落点覆盖中心与斜角，范围外不受影响，投出后消耗', async () => {
  const rt = assemble().newRun({ hero: true, fill: T.EMPTY, width: 9, height: 9 })
  const { world } = rt
  const hero = heroOf(rt.world)
  const stone = hero.belongings.backpack.map(id => world.items[id]).find(item => item.kind === 'item.stun-stone')
  const spawn = async pos => world.entities[(await rt.command({ type: 'spawn', kind: 'mob.rat', pos })).result.id]
  const center = await spawn(3)
  const diagonal = await spawn(13)
  const far = await spawn(6)
  const result = await rt.command({ type: 'use', itemId: stone.id, usage: 'throw', targetCell: 6 })
  assert.equal(result.turn.cost, 1)
  assert.equal(world.items[stone.id], undefined)
  assert.ok(!hero.belongings.backpack.includes(stone.id))
  const events = vfxTake(world).flatMap(batch => batch.events).filter(event => event.type === 'stunned')
  assert.deepEqual(events.map(event => event.targetId).sort(), [center.id, diagonal.id].sort())
  assert.ok(!far.statuses?.length)
  for (const target of [center, diagonal]) {
    const status = world.entities[target.statuses[0]]
    assert.equal(status.kind, 'status.stun')
    assert.equal(status.layers, 2)
    assert.ok(rt.scheduler.all.has(status.id))
  }
})

test('run:beforeStart 只在建局时跑一次：读档不重发开局物品', () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const staffCount = (rt) => {
    const world = rt.world
    return heroOf(rt.world).belongings.backpack
      .map((id) => world.items[id])
      .filter((item) => item?.kind === 'item.stun-staff')
      .length
  }
  const bag0 = heroOf(runtime.world).belongings.backpack.length
  assert.equal(staffCount(runtime), 1, '开局一把')

  const resumed = assemble().resumeRun(runtime.toSnapshot())
  assert.equal(staffCount(resumed), 1, '读档还是那一把，不重跑监听器')
  assert.equal(heroOf(resumed.world).belongings.backpack.length, bag0, '背包不翻倍')
})

test('item.stun-staff：没次数时命令层直接拒绝，不烧回合', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const world = runtime.world
  const hero = heroOf(runtime.world)
  const staff = hero.belongings.backpack
    .map((id) => world.items[id])
    .find((item) => item?.kind === 'item.stun-staff')

  staff.charges = 0
  const before = runtime.scheduler.now
  const spent = await runtime.command({ type: 'use', itemId: staff.id, usage: 'use', targetCell: hero.pos })
  assert.equal(spent.status, 'rejected')
  assert.equal(spent.reason, '杖头没有冷光了')
  assert.equal(runtime.scheduler.now, before, '空按不推进时间')
})

test('调试工具：gold / clearstatus / reveal 直接改世界，不推进回合', async () => {
  const runtime = assemble().newRun({ seed: 3, hero: true })
  const world = runtime.world
  const hero = heroOf(runtime.world)
  const now = runtime.scheduler.now

  const gold = await runtime.command({ type: 'gold', amount: 42 })
  assert.equal(gold.result.gold, 42)
  assert.equal(world.gold, 42)

  await runtime.command({ type: 'buff', kind: 'status.poison' })
  assert.ok(hero.statuses.length > 0)
  const cleared = await runtime.command({ type: 'clearstatus' })
  assert.ok(cleared.result.removed > 0)
  assert.equal(hero.statuses.length, 0)
  assert.ok(!Object.values(world.entities).some((entity) => entity?.category === 'status'))

  const revealed = await runtime.command({ type: 'reveal' })
  assert.equal(revealed.result.what, 'map')
  assert.ok(world.curLevel.visited.every(Boolean), '整层应标为已探索')
  assert.equal(runtime.scheduler.now, now, '调试工具不推进回合')
})
