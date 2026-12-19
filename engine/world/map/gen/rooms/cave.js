import { registerRoom } from '../registry.js'
import { idx } from '../geom.js'
import { T } from '../../terrain.js'

/* 类型：本文件无导出，import 即向 ROOMS 注册 'cave'。
  paintCave(ctx: GenerationCtx, room: Room): void —— 内部跑元胞自动机，再用十字保证与外圈连通
  RoomDef = { size: 'large', paint: paintCave }
*/

// crawl 洞穴：内部跑元胞自动机，再用十字保证与外圈连通。
// paintCave(ctx: GenerationCtx, room: Room): void
function paintCave(ctx, room) {
  const map = ctx.map
  const rng = ctx.stream(`cave:${room.x}:${room.y}`)
  const iw = room.w - 2
  const ih = room.h - 2
  if (iw < 3 || ih < 3) return
  let cells = new Array(iw * ih)
  for (let j = 0; j < ih; j++) for (let i = 0; i < iw; i++) cells[j * iw + i] = rng.chance(0.45) ? 1 : 0
  const at = (i, j) => (i < 0 || j < 0 || i >= iw || j >= ih) ? 1 : cells[j * iw + i]
  for (let iter = 0; iter < 4; iter++) {
    const next = new Array(iw * ih)
    for (let j = 0; j < ih; j++) {
      for (let i = 0; i < iw; i++) {
        let walls = 0
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (di || dj) walls += at(i + di, j + dj)
        next[j * iw + i] = walls >= 5 ? 1 : 0
      }
    }
    cells = next
  }
  for (let j = 0; j < ih; j++) for (let i = 0; i < iw; i++) if (cells[j * iw + i]) map.grid[idx(map, room.x + 1 + i, room.y + 1 + j)] = T.WALL
  const cx = room.x + Math.floor(room.w / 2)
  const cy = room.y + Math.floor(room.h / 2)
  for (let x = room.x; x < room.x + room.w; x++) { const p = idx(map, x, cy); if (map.grid[p] === T.WALL) map.grid[p] = T.EMPTY }
  for (let y = room.y; y < room.y + room.h; y++) { const p = idx(map, cx, y); if (map.grid[p] === T.WALL) map.grid[p] = T.EMPTY }
}

registerRoom('cave', { size: 'large', paint: paintCave })
