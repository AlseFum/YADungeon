import { registerRoom } from '../registry.js'
import { idx } from '../geom.js'
import { T } from '../../terrain.js'

/* 类型：
  paintStandard(ctx: GenerationCtx, room: Room): void —— 房内填 EMPTY，保留门 / 入口 / 出口
  注册：registerRoom('standard', { size: 'medium', paint: paintStandard }): RoomDef
*/

// 普通房：把内部填成 EMPTY；门/入口/出口（由 layout/decorate 放的）保留。
// paintStandard(ctx: GenerationCtx, room: Room): void
export function paintStandard(ctx, room) {
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      const pos = idx(ctx.map, x, y)
      const tile = ctx.map.grid[pos]
      if (tile === T.DOOR || tile === T.OPEN_DOOR || tile === T.ENTRANCE || tile === T.EXIT) continue
      ctx.map.grid[pos] = T.EMPTY
    }
  }
}

registerRoom('standard', { size: 'medium', paint: paintStandard })
