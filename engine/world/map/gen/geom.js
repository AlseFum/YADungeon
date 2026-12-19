// 基础几何：坐标/邻接基元 + 房间居中、相交判定、挖地、连廊、地板格收集、连接口归一化。
import { T, passable } from '../terrain.js'
import { isNumber, isObject, isString } from '../../../../lib/type.js'

/* 类型：
  idx(map: LevelMap, x: number, y: number): Pos
  xOf(g: LevelMap | number, pos: Pos): number
  yOf(g: LevelMap | number, pos: Pos): number
  inBounds(map: LevelMap, x: number, y: number): boolean
  neighbours(map: LevelMap, pos: Pos, diagonal?: boolean): Pos[]
  center(r: Room): { x: number, y: number }
  overlap(a: Room, b: Room, pad: number): boolean
  carve(map: LevelMap, r: Room): void
  connect(map: LevelMap, a: { x: number, y: number }, b: { x: number, y: number }, style?: string): void
  floorCells(map: LevelMap, room: Room): Pos[]
  normalizePort(map: LevelMap, room: Room, spec: PortSpec | null): Port | null
  outsideCell(map: LevelMap, port: Port): Pos | null
  markRoom(ctx: GenerationCtx, index: number, tile: number): Pos | null
  Port = { pos: Pos, x: number, y: number, dir: 'n' | 's' | 'e' | 'w' }
  PortSpec = 'n' | 's' | 'e' | 'w' | { side: string, at?: number } | { x: number, y: number } | Pos
*/

// ---------------------------------------------------------------- 坐标与邻接

// idx / xOf / yOf 既接受 map，也接受纯 width，便于没有完整地图时换算坐标。
// idx(map: LevelMap, x: number, y: number): Pos
export const idx = (map, x, y) => y * map.width + x
const widthOf = (g) => (isNumber(g) ? g : g.width)
// xOf(g: LevelMap | number, pos: Pos): number
export const xOf = (g, pos) => pos % widthOf(g)
// yOf(g: LevelMap | number, pos: Pos): number
export const yOf = (g, pos) => Math.floor(pos / widthOf(g))
// inBounds(map: LevelMap, x: number, y: number): boolean
export const inBounds = (map, x, y) => x >= 0 && y >= 0 && x < map.width && y < map.height

// 四方向排在前面，因此 DIRS8 同时保留稳定的正交邻格顺序。
// DIRS4: ReadonlyArray<[number, number]>
export const DIRS4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
]
// DIRS8: ReadonlyArray<[number, number]>
export const DIRS8 = [...DIRS4, [1, 1], [1, -1], [-1, 1], [-1, -1]]

// 返回边界内的邻格；diagonal=true 时包含四个斜向邻格。
// neighbours(map: LevelMap, pos: Pos, diagonal?: boolean): Pos[]
export function neighbours(map, pos, diagonal = false) {
  const x = xOf(map, pos)
  const y = yOf(map, pos)
  const out = []
  for (const [dx, dy] of diagonal ? DIRS8 : DIRS4) {
    const nx = x + dx
    const ny = y + dy
    if (inBounds(map, nx, ny)) out.push(idx(map, nx, ny))
  }
  return out
}

// ---------------------------------------------------------------- 房间几何


// center(r: Room): { x: number, y: number }
export const center = (r) => ({ x: Math.floor(r.x + r.w / 2), y: Math.floor(r.y + r.h / 2) })

// overlap(a: Room, b: Room, pad: number): boolean
export function overlap(a, b, pad) {
  return !(
    a.x - pad >= b.x + b.w ||
    a.x + a.w + pad <= b.x ||
    a.y - pad >= b.y + b.h ||
    a.y + a.h + pad <= b.y
  )
}

// carve(map: LevelMap, r: Room): void
export function carve(map, r) {
  for (let y = r.y; y < r.y + r.h; y++) {
    for (let x = r.x; x < r.x + r.w; x++) map.grid[idx(map, x, y)] = T.EMPTY
  }
}

// 连廊：挖成 EMPTY，但不覆盖上下楼梯标记（入口/出口是结构性的）。
// connect(map: LevelMap, a: { x: number, y: number }, b: { x: number, y: number }, style?: string): void
export function connect(map, a, b, style) {
  let { x, y } = a
  const set = () => {
    const pos = idx(map, x, y)
    if (map.grid[pos] !== T.ENTRANCE && map.grid[pos] !== T.EXIT) map.grid[pos] = T.EMPTY
  }
  const horizontalFirst = style !== 'vertical'
  const moveX = () => { while (x !== b.x) { x += x < b.x ? 1 : -1; set() } }
  const moveY = () => { while (y !== b.y) { y += y < b.y ? 1 : -1; set() } }
  if (horizontalFirst) { moveX(); moveY() } else { moveY(); moveX() }
}

// floorCells(map: LevelMap, room: Room): Pos[]
export function floorCells(map, room) {
  const cells = []
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      const pos = idx(map, x, y)
      if (map.grid[pos] === T.EMPTY) cells.push(pos)
    }
  }
  return cells
}

// ---------------------------------------------------------------- 连接口（port）

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

// 把任意 (x,y) 夹到房间边界，推出朝外方向，返回 { pos, x, y, dir }。
// edgePort(map: LevelMap, room: Room, x: number, y: number): Port
function edgePort(map, room, x, y) {
  const l = room.x, r = room.x + room.w - 1, t = room.y, b = room.y + room.h - 1
  const cx = clamp(x, l, r)
  const cy = clamp(y, t, b)
  const dl = cx - l, dr = r - cx, dt = cy - t, db = b - cy
  const m = Math.min(dl, dr, dt, db)
  let ex = cx, ey = cy, dir = 'n'
  if (m === dt) { ey = t; dir = 'n' }
  else if (m === db) { ey = b; dir = 's' }
  else if (m === dl) { ex = l; dir = 'w' }
  else { ex = r; dir = 'e' }
  return { pos: idx(map, ex, ey), x: ex, y: ey, dir }
}

function sidePort(map, room, side, at) {
  const t = clamp(Number(at) || 0, 0, 1)
  const w = Math.max(1, room.w - 1)
  const h = Math.max(1, room.h - 1)
  if (side === 's') return edgePort(map, room, room.x + Math.round(t * w), room.y + room.h - 1)
  if (side === 'w') return edgePort(map, room, room.x, room.y + Math.round(t * h))
  if (side === 'e') return edgePort(map, room, room.x + room.w - 1, room.y + Math.round(t * h))
  return edgePort(map, room, room.x + Math.round(t * w), room.y)
}

// 归一化一个 port 描述：'n'|{side,at}|{x,y}|cell 号 -> { pos, x, y, dir } | null。
// normalizePort(map: LevelMap, room: Room, spec: PortSpec | null): Port | null
export function normalizePort(map, room, spec) {
  if (spec == null) return null
  if (isString(spec)) return ['n', 's', 'e', 'w'].includes(spec) ? sidePort(map, room, spec, 0.5) : null
  if (isNumber(spec)) return edgePort(map, room, spec % map.width, Math.floor(spec / map.width))
  if (isObject(spec)) {
    if (isString(spec.side)) return sidePort(map, room, spec.side, spec.at)
    if (Number.isInteger(spec.x) && Number.isInteger(spec.y)) return edgePort(map, room, spec.x, spec.y)
  }
  return null
}

// 连接口朝外的那一格：门应放在这里（走廊尽头、房间墙线上），而不是房间内的边界格。
// outsideCell(map: LevelMap, port: Port): Pos | null
export function outsideCell(map, port) {
  const dx = port.dir === 'w' ? -1 : port.dir === 'e' ? 1 : 0
  const dy = port.dir === 'n' ? -1 : port.dir === 's' ? 1 : 0
  const x = port.x + dx
  const y = port.y + dy
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return null
  return idx(map, x, y)
}

// 在第 index 个房间（负数从末尾数）打一个标记格。
// 优先房间中心；若中心被占、或被结构围死（邻格都不可通行，例如 chasm 环），
// 退到房内离中心最近、且旁边有可通行邻格的空格，保证落点在可达区域。
// markRoom(ctx: GenerationCtx, index: number, tile: number): Pos | null
export function markRoom(ctx, index, tile) {
  const rooms = ctx.rooms
  if (!rooms.length) return null
  const i = index < 0 ? rooms.length + index : index
  const room = rooms[Math.max(0, Math.min(rooms.length - 1, i))]
  const spot = center(room)
  const base = idx(ctx.map, spot.x, spot.y)
  const free = (pos) => !ctx.map.entities?.[pos] && !ctx.map.heaps?.[pos]
  const open = (pos) => ctx.map.grid[pos] === T.EMPTY && free(pos) && neighbours(ctx.map, pos).some((next) => passable(ctx.map, next))
  let pos = base
  if (!open(base)) {
    const cells = floorCells(ctx.map, room)
      .filter((p) => p !== base && open(p))
      .sort((a, b) => {
        const da = Math.abs(xOf(ctx.map, a) - spot.x) + Math.abs(yOf(ctx.map, a) - spot.y)
        const db = Math.abs(xOf(ctx.map, b) - spot.x) + Math.abs(yOf(ctx.map, b) - spot.y)
        return da - db
      })
    if (cells.length) pos = cells[0]
    else if (!free(base)) pos = floorCells(ctx.map, room).find(free) ?? base
  }
  ctx.map.grid[pos] = tile
  return pos
}
