import { registerRoom } from '../registry.js'
import { idx } from '../geom.js'
import { T } from '../../terrain.js'

/* 类型：本文件无导出，import 即向 ROOMS 注册 'maze'。
  connectDoorToMaze(map: LevelMap, room: Room, x: number, y: number): void
  paintMaze(ctx: GenerationCtx, room: Room): void
  RoomDef = { size: 'medium', paint: paintMaze }
*/

// 把门向房内直走，直到接上迷宫通路。
// connectDoorToMaze(map: LevelMap, room: Room, x: number, y: number): void
function connectDoorToMaze(map, room, x, y) {
  const tile = map.grid[idx(map, x, y)]
  if (tile !== T.DOOR && tile !== T.OPEN_DOOR) return
  let dx = 0, dy = 0
  if (x === room.x) dx = 1
  else if (x === room.x + room.w - 1) dx = -1
  else if (y === room.y) dy = 1
  else if (y === room.y + room.h - 1) dy = -1
  else return
  let cx = x + dx, cy = y + dy
  let guard = 0
  while (cx > room.x && cx < room.x + room.w - 1 && cy > room.y && cy < room.y + room.h - 1 && guard++ < 200) {
    const p = idx(map, cx, cy)
    if (map.grid[p] === T.EMPTY) break
    map.grid[p] = T.EMPTY
    cx += dx; cy += dy
  }
}

// 迷宫房：内部填墙后用回溯法挖完美迷宫，再把门接进来。
// paintMaze(ctx: GenerationCtx, room: Room): void
function paintMaze(ctx, room) {
  const map = ctx.map
  const rng = ctx.stream(`maze:${room.x}:${room.y}`)
  const x0 = room.x + 1, y0 = room.y + 1
  const x1 = room.x + room.w - 2, y1 = room.y + room.h - 2
  if (x1 - x0 < 2 || y1 - y0 < 2) return
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) map.grid[idx(map, x, y)] = T.WALL
  const nx = Math.floor((x1 - x0) / 2) + 1
  const ny = Math.floor((y1 - y0) / 2) + 1
  const gx = (i) => x0 + 2 * i
  const gy = (j) => y0 + 2 * j
  const visited = new Set(['0,0'])
  const stack = [[0, 0]]
  map.grid[idx(map, gx(0), gy(0))] = T.EMPTY
  while (stack.length) {
    const [i, j] = stack[stack.length - 1]
    const opts = []
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di, nj = j + dj
      if (ni < 0 || nj < 0 || ni >= nx || nj >= ny || visited.has(`${ni},${nj}`)) continue
      opts.push([ni, nj, di, dj])
    }
    if (!opts.length) { stack.pop(); continue }
    const [ni, nj, di, dj] = opts[rng.int(opts.length)]
    map.grid[idx(map, gx(i) + di, gy(j) + dj)] = T.EMPTY
    map.grid[idx(map, gx(ni), gy(nj))] = T.EMPTY
    visited.add(`${ni},${nj}`)
    stack.push([ni, nj])
  }
  for (let x = room.x; x < room.x + room.w; x++) {
    connectDoorToMaze(map, room, x, room.y)
    connectDoorToMaze(map, room, x, room.y + room.h - 1)
  }
  for (let y = room.y; y < room.y + room.h; y++) {
    connectDoorToMaze(map, room, room.x, y)
    connectDoorToMaze(map, room, room.x + room.w - 1, y)
  }
}

registerRoom('maze', { size: 'medium', paint: paintMaze })
