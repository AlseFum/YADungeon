import test from 'node:test'
import assert from 'node:assert/strict'
import { query } from '../../../engine/api/index.js'
import { carried, floor, worn } from '../inventory.js'
import { act, hero, run, use } from './helpers.js'

// 全部状态变化都走普通玩家命令：拾取、采血、在炼金台做回复药、九成饱时进食升阶、
// 换武器、换层，第六层存读档。不传送、不生成道具、不改数值。
function bot(rt) {
  const taken = new Set()
  return async function step() {
    const { curLevel: map, depth, items } = rt.world
    const h = hero(rt), pack = carried(rt.world), sword = worn(rt.world, 'weapon')
    const better = pack.find(item => item.occupies?.includes('weapon') && item.max > sword.max)
    const enemies = Object.values(map.entities).filter(e => e.arcana != null && e.hp > 0)
    const adjacent = enemies.find(e => query.adjacent(map, h.pos, e.pos))
    const food = pack.filter(item => item.vp).sort((a, b) => b.vp - a.vp)
    const stain = rt.queries.vBlood.stains()[0]
    const vessel = pack.find(item => item.vessel)
    const blood = pack.find(item => item.blood != null)
    const bench = floor(rt.world).sites.find(s => s.type === 'bench')
    const atBench = rt.queries.vAlchemy.atBench()
    const heap = map.heaps[h.pos]
    if (better && !sword.cursed) return act(rt, 'equip', { itemId: better.id })
    if (h.hp <= h.maxHp * 0.7 && pack.some(item => item.key === 'salve')) return use(rt, 'salve')
    if (atBench && blood && rt.queries.vAlchemy.rows().some(row => row.id === 'salve' && row.ready)) {
      return act(rt, 'vBrew', { recipeId: 'salve', choice: blood.id })
    }
    if (food[0] && h.vp <= h.vt * 0.6) return use(rt, food[0].key)
    if (food[0] && h.vp >= h.vt * 0.9 && h.vStage < (depth >= 10 ? 6 : 2)) return use(rt, food[0].key)
    if (adjacent) return act(rt, 'attack', { id: adjacent.id })
    if (stain && vessel) return act(rt, 'vCollect', { ...stain, vesselId: vessel.id })
    if (heap && !taken.has(heap.id)) {
      taken.add(heap.id)
      return act(rt, 'pickup')
    }
    if (h.pos === map.exit && rt.queries.vanitas.stairsHint(1).visible) {
      await act(rt, 'stairs')
      if (depth === 5) rt.resumeRun(rt.toSnapshot())
      return
    }
    const path = to => query.findPath(map, h.pos, to, pos => query.passable(map, pos))
    const boss = enemies.find(e => e.arcana === 21)
    let walk = path(blood && bench && h.hp <= h.maxHp * 0.85 ? bench.pos : boss?.pos ?? map.exit)
    for (const pile of Object.values(map.heaps)) {
      if (taken.has(pile.id) || !map.visible[pile.pos]) continue
      if (!pile.items.some(id => items[id].vp || items[id].max || ['bone', 'salve'].includes(items[id].key))) continue
      const detour = path(pile.pos)
      if (!detour?.length || detour.length > 3) continue
      walk = detour
      break
    }
    assert.ok(walk?.length, `第 ${depth} 层没有通路`)
    return act(rt, 'move', { to: walk[0] })
  }
}

test('末班车 · 从第一层走完全程', async () => {
  const rt = run({ seed: 42 })
  await use(rt, 'fig')
  const step = bot(rt)
  const route = new Set()
  for (let n = 0; n < 1600 && !rt.world.ending; n++) {
    route.add(rt.world.depth)
    await step()
  }
  assert.equal(route.size, 11)
  assert.ok(hero(rt).samples > 0)
  assert.ok(hero(rt).brews > 0)
  assert.equal(hero(rt).defeated[21], 1)
  assert.equal(rt.world.ending?.id, 'vanitas.terminal')
})
