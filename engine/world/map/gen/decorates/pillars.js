import { idx } from '../geom.js'
import { T } from '../../terrain.js'
import { num } from '../../../../../lib/expr.js'
import { selectRooms } from '../select.js'
import { registerDecorate } from '../registry.js'
import { tileCode } from './_shared.js'

/* 类型：
  registerDecorate('pillars', fn): void
  fn(ctx: GenerationCtx, args: any): void —— 在房间内按 args.spacing 的网格撒 args.tile（默认 WALL）柱子
    args.chance 控制每个格位的命中概率；只落在地板（EMPTY）上。
*/

registerDecorate('pillars', (ctx, args) => {
  const rng = ctx.stream('pillars')
  const tile = tileCode(args.tile ?? 'WALL')
  const rooms = selectRooms(args.rooms ?? '1..', ctx)
  const spacing = Math.max(2, Math.floor(num(args.spacing, ctx, 3, rng)))
  const chance = args.chance ?? 1
  for (const room of rooms) {
    for (let y = room.y + 1; y < room.y + room.h - 1; y++) {
      for (let x = room.x + 1; x < room.x + room.w - 1; x++) {
        if ((x - room.x) % spacing !== 0 || (y - room.y) % spacing !== 0) continue
        const pos = idx(ctx.map, x, y)
        if (ctx.map.grid[pos] === T.EMPTY && rng.chance(chance)) ctx.map.grid[pos] = tile
      }
    }
  }
})
