import { neighbours } from '../geom.js'
import { T } from '../../terrain.js'
import { num } from '../../../../../lib/expr.js'
import { selectRooms } from '../select.js'
import { floorCells } from '../geom.js'
import { registerDecorate } from '../registry.js'
import { tileCode } from './_shared.js'

/* 类型：
  registerDecorate('patch', fn): void
  fn(ctx: GenerationCtx, args: any): void —— 从 args.seeds（或 args.count）个种子格出发，
    按 EMPTY 邻格随机游走 args.size 步，把走过的格子刷成 args.tile。
*/

registerDecorate('patch', (ctx, args) => {
  const rng = ctx.stream('patch')
  const tile = tileCode(args.tile)
  const rooms = selectRooms(args.rooms ?? 'all', ctx)
  const cells = rooms.flatMap((room) => floorCells(ctx.map, room))
  const seeds = Math.max(1, Math.floor(num(args.seeds ?? args.count ?? 1, ctx, 1, rng)))
  const size = Math.max(1, Math.floor(num(args.size ?? 6, ctx, 6, rng)))
  for (let s = 0; s < seeds && cells.length; s++) {
    let pos = cells[rng.intRange(0, cells.length - 1)]
    if (ctx.map.grid[pos] !== T.EMPTY) continue
    for (let step = 0; step < size; step++) {
      ctx.map.grid[pos] = tile
      const around = neighbours(ctx.map, pos).filter((next) => ctx.map.grid[next] === T.EMPTY)
      if (!around.length) break
      pos = around[rng.intRange(0, around.length - 1)]
    }
  }
})
