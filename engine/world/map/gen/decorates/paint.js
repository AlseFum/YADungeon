import { selectRooms } from '../select.js'
import { floorCells } from '../geom.js'
import { registerDecorate } from '../registry.js'
import { tileCode } from './_shared.js'

/* 类型：
  registerDecorate('paint', fn): void
  fn(ctx: GenerationCtx, args: any): void —— 把选中房间的地板刷成 args.tile
    args.every 给定则每 N 格刷一格，否则按 args.chance 逐格随机。
*/

registerDecorate('paint', (ctx, args) => {
  const rng = ctx.stream('paint')
  const tile = tileCode(args.tile)
  const rooms = selectRooms(args.rooms ?? 'all', ctx)
  for (const room of rooms) {
    const cells = floorCells(ctx.map, room)
    for (let i = 0; i < cells.length; i++) {
      if (args.every) { if (i % args.every === 0) ctx.map.grid[cells[i]] = tile }
      else if (rng.chance(args.chance ?? 0)) ctx.map.grid[cells[i]] = tile
    }
  }
})
