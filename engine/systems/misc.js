/*
  杂物：投掷落点与传送。

  类型：
    async throwEffect(world: World, source: Char, item: Item, targetPos: Pos): Promise<boolean>
    teleport(world: World, char: Char, rng: Rng): boolean
*/

import { inCells, ray } from '../world/map/index.js'
import { tilePropsAt } from '../world/map/terrain.js'
import { vfxEmit } from '../runtime/vfxqueue.js'
import { moveEntity } from './move.js'

import { defineSystem } from '../runtime/system.js'
import { STOP } from '../../lib/pipeline.js'

const misc = defineSystem({
  name: 'misc',
  asyncActions: ['throw'],
  actions: {
    throw: [['throw:flight', flight], ['throw:impact', impact]],
    teleport: [['teleport:move', teleportToFreeCell]]
  }
})
export default misc

// async throwEffect(world: World, source: Char, item: Item, targetPos: Pos): Promise<boolean>
export const throwEffect = (world, source, item, targetPos) =>
  misc.run('throw', world, { source, item, targetPos })

function flight(ctx) {
  const { world, source, item, targetPos } = ctx
  if (!inCells(world.curLevel, targetPos)) return STOP
  let impact = source.pos
  const path = []
  for (const pos of ray(world.curLevel, source.pos, targetPos)) {
    if (tilePropsAt(world.curLevel, pos).solid) break
    impact = pos
    path.push(pos)
    if (world.curLevel.entities[pos]) break
  }
  // 飞行轨迹先发出去，落点再结算：表现层据此画一条从手边飞到落点的弹道，
  // 命中特效跟着弹道到达的时刻出场（见 web/render/animation.js）。
  // 颜色优先取 item.projectile，其次退回物品自己 display 的颜色。
  vfxEmit(world, 'shot', {
    sourceId: source.id,
    itemId: item?.id,
    from: source.pos,
    to: impact,
    path,
    color: item?.projectile?.color ?? item?.display?.color ?? '#f2f2f2'
  })
  ctx.impact = impact
}

async function impact(ctx) {
  const { world, source, item, impact } = ctx
  ctx.result = (await item?.on_impact?.(item, world, { char: source, pos: impact })) === true
}

// teleport(world: World, char: Char, rng: Rng): boolean
export const teleport = (world, char, rng) => misc.run('teleport', world, { char, rng })

function teleportToFreeCell(ctx) {
  const { world, char, rng } = ctx
  const free = world.curLevel.grid.map((_, pos) => pos)
    .filter((pos) => tilePropsAt(world.curLevel, pos).passable && !world.curLevel.entities[pos])
  if (!free.length) return
  const to = rng.oneOf(free)
  ctx.result = ctx.actions ? ctx.actions.move.step({ entity: char, to }) : moveEntity(world, char, to)
}
