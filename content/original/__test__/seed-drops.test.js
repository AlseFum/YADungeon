import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble } from '../../../engine/api/index.js'
import { $hero, generalRng, T } from '../../../engine/api/content.js'
import { createItem, createPlant } from '../../../engine/arct/index.js'

// 选一个下一次掷骰落入指定区间的状态，确保每个概率分支都能覆盖。
function roll(world, min, max) {
  for (let general = 1; general <= 1000; general++) {
    const n = generalRng({ rng: { ...world.rng, general } }).float()
    if (n >= min && n < max) {
      world.rng.general = general
      return
    }
  }
  assert.fail('没有找到所需随机区间')
}

function scene() {
  const rt = assemble().newRun({ seed: 1, hero: true })
  const { world } = rt
  const entity = $hero(world)
  const map = world.curLevel
  const to = entity.pos + 1
  map.grid[to] = T.TALL_GRASS
  return { rt, world, map, to, step: () => assert.ok(rt.actions.move.step({ entity, to })) }
}

test('草地首次踩踏按草高判定，未掉落的格子读档催生后也不能再抽', () => {
  for (const [tile, min, max, expect] of [
    [T.GRASS, 0, 0.1, true], [T.GRASS, 0.1, 0.2, false],
    [T.TALL_GRASS, 0.1, 0.2, true], [T.TALL_GRASS, 0.2, 0.5, false]
  ]) {
    const { rt, world, map, to, step } = scene()
    const from = $hero(world).pos
    map.grid[to] = tile
    roll(world, min, max)
    step()
    assert.equal(map.grid[to], T.WORN_GRASS)
    if (expect) {
      assert.match(map.ground[to].kind, /^item\.seed-/)
      continue
    }
    assert.equal(map.ground[to], undefined)
    const resumed = assemble().resumeRun(rt.toSnapshot())
    const entity = $hero(resumed.world)
    assert.ok(resumed.actions.move.step({ entity, to: from }))
    resumed.world.curLevel.grid[to] = T.TALL_GRASS
    roll(resumed.world, 0, 0.1)
    assert.ok(resumed.actions.move.step({ entity, to }))
    assert.equal(resumed.world.curLevel.ground[to], undefined)
  }
})

test('野生植物踩踏有半数机会掉对应种子，人工种植不返种，草底不重复判定', () => {
  for (const [planted, min, max, expected] of [
    [false, 0.2, 0.5, 'item.seed-dewheart'], [false, 0.5, 1, undefined], [true, 0, 0.1, undefined]
  ]) {
    const { rt, world, map, to, step } = scene()
    createPlant(world, rt.content.arcts['plant.dewheart'], to, { planted })
    roll(world, min, max)
    step()
    assert.equal(map.plants[to], undefined)
    assert.equal(map.ground[to]?.kind, expected)
  }
})

test('怪物踩过高草不掉种子，也不消耗玩家的抽取次数', () => {
  const { rt, world, map, to } = scene()
  const entity = Object.values(world.entities).find(e => e.kind.startsWith('mob.'))
  roll(world, 0, 0.1)
  assert.ok(rt.actions.move.step({ entity, to }))
  assert.equal(map.ground[to], undefined)
  assert.equal(world.seedChecked, undefined)
})

test('踩踏不会覆盖地面物品，也不会在宝箱下生成种子', () => {
  for (const slot of ['ground', 'heaps']) {
    const { rt, world, map, to, step } = scene()
    const occupied = slot === 'ground' ? createItem(world, rt.content.arcts['item.bottle'], { pos: to }) : { items: [] }
    map[slot][to] = occupied
    roll(world, 0, 0.1)
    step()
    assert.equal(map[slot][to], occupied)
    if (slot === 'heaps') assert.equal(map.ground[to], undefined)
  }
})
