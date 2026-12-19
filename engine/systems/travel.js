/*
  便捷换层：把英雄送到本层对应的楼梯格再立即使用。dir > 0 下楼（EXIT），dir < 0 上楼（ENTRANCE）。
  供调试器 / 无头脚本用；正常游玩仍应走到楼梯再 stairsHero。返回换层结果。

  类型：
    travelFloor(runtime: Runtime, dir: number): boolean
*/

import { $hero } from '../world/ref.js'
import { T } from '../world/map/terrain.js'

import { defineSystem } from '../runtime/system.js'

const travel = defineSystem({
  name: 'travel',
  asyncActions: (_, runtime) => !!runtime?.app?.loadLevel,
  actions: { travel: [['travel:stairs', travelToStairs]] }
})
export default travel

// travelFloor(runtime: Runtime, dir: number): boolean
export const travelFloor = (runtime, dir) => travel.run('travel', runtime.world, { runtime, dir })

function travelToStairs(ctx) {
  const { actions, queries, world, dir } = ctx
  const hero = $hero(world)
  if (!hero || world.gameOver || world.win || world.sealed) return
  const tile = dir > 0 ? T.EXIT : T.ENTRANCE
  const pos = world.curLevel.grid.indexOf(tile)
  if (pos < 0) return
  const occupant = queries.move.entityAt(pos)
  if (occupant && occupant !== hero && occupant.id !== hero.id) return
  if (!actions.move.place({ entity: hero, pos })) return
  const result = actions.stairs.stairs()
  if (result?.then) return result.then(ok => { ctx.result = ok })
  ctx.result = result
}
