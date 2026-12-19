import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble } from '../../../engine/api/index.js'

test('十层取护符：两个 Boss 解封、读档返程、回到入口触发结算并独立渲染数据', async () => {
  const rt = assemble().newRun({ seed: 3, hero: true })
  const hint = rt.queries.originalEscape.stairsHint
  const travel = dir => rt.actions.travel.travel({ dir })
  assert.equal(hint(-1).visible, false)
  assert.equal(travel(-1), false)
  for (let depth = 2; depth <= 10; depth++) {
    assert.equal(travel(1), true)
    assert.equal(rt.world.depth, depth)
    if (depth === 5) {
      assert.equal(rt.world.sealed, true)
      assert.equal(hint(1).visible, false)
      const goo = Object.values(rt.world.entities).find(entity => entity.kind === 'mob.goo')
      await rt.command({ type: 'hurt', targetId: goo.id, amount: 999 })
      assert.equal(rt.world.sealed, false)
    }
    if (depth === 10) {
      const tengu = Object.values(rt.world.entities).find(entity => entity.kind === 'mob.tengu')
      await rt.command({ type: 'hurt', targetId: tengu.id, amount: 999 })
    }
  }
  assert.deepEqual(hint(1), { label: '取走护符', visible: true })
  assert.equal(travel(1), true)
  assert.equal(rt.world.depth, 10)
  rt.resumeRun(rt.toSnapshot())
  assert.equal(rt.world.amulet, true)
  assert.equal(hint(1).visible, false)
  for (let depth = 10; depth > 1; depth--) assert.equal(travel(-1), true)
  assert.equal(hint(-1).visible, true)
  rt.world.gold = 17
  assert.equal(travel(-1), true)
  const ending = structuredClone(rt.world.ending)
  assert.equal(ending.id, 'original.escape')
  assert.equal(ending.outcome, 'win')
  assert.equal(rt.world.win, true)
  assert.equal(ending.data.gold, 17)
  const view = rt.content.ui.views[ending.ui.view]
  assert.equal(view.render({ props: { ending } })[1].children[0].value, '17 枚')
})
