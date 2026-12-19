// layout 表共用件：连接口路由（link）、放门，以及 graph 布局的拓扑骨架。
import { idx, xOf, yOf } from '../geom.js'
import { T } from '../../terrain.js'
import { center, connect, outsideCell } from '../geom.js'

/* 类型：
  roomPairs(rooms: Room[], args: any): [Room, Room][]
  linkRooms(ctx: GenerationCtx, args: any): void
  topology(method: string, n: number, width: number, height: number, rng: Rng): { pos: { x: number, y: number }[], edges: [number, number][] }
  Port = { pos: Pos, x: number, y: number, dir: 'n' | 's' | 'e' | 'w' }
    room.ports 的元素，link 阶段据此选走廊落点与门的位置。
*/

// pos 是否落在任一房间矩形内。
const insideRoom = (ctx, pos) => {
  const x = xOf(ctx.map, pos)
  const y = yOf(ctx.map, pos)
  return ctx.rooms.some((room) => x >= room.x && x < room.x + room.w && y >= room.y && y < room.y + room.h)
}

// 房间连接对：顺序（默认）或 MST。返回 [roomA, roomB] 列表。
// roomPairs(rooms: Room[], args: any): [Room, Room][]
export function roomPairs(rooms, args) {
  const pairs = []
  if (args.order === 'mst') {
    const linked = new Set([0])
    while (linked.size < rooms.length) {
      let best = null
      for (const i of linked) {
        for (let j = 0; j < rooms.length; j++) {
          if (linked.has(j)) continue
          const distance = Math.abs(center(rooms[i]).x - center(rooms[j]).x) + Math.abs(center(rooms[i]).y - center(rooms[j]).y)
          if (!best || distance < best.distance) best = { i, j, distance }
        }
      }
      if (!best) break
      linked.add(best.j)
      pairs.push([rooms[best.i], rooms[best.j]])
    }
  } else {
    for (let i = 1; i < rooms.length; i++) pairs.push([rooms[i - 1], rooms[i]])
  }
  return pairs
}

// 选一个尽量朝 target 的连接口（port）。
// pickPort(room: Room, target: { x: number, y: number }): Port | null
function pickPort(room, target) {
  let best = null
  for (const port of room.ports ?? []) {
    const distance = Math.abs(port.x - target.x) + Math.abs(port.y - target.y)
    const facing = (port.dir === 'n' && target.y <= port.y) || (port.dir === 's' && target.y >= port.y) ||
      (port.dir === 'w' && target.x <= port.x) || (port.dir === 'e' && target.x >= port.x)
    const score = distance - (facing ? 0.5 : 0)
    if (!best || score < best.score) best = { port, score }
  }
  return best?.port ?? null
}

// 从 from 到 to 找一条不穿过任何房间内部的路并挖开；找不到就退回 L 形直连。
// 这样走廊不会把房间内部的结构（比如 chasm 环）挖坏。
// carveAvoidRooms(ctx: GenerationCtx, from: Pos, to: Pos): void
function carveAvoidRooms(ctx, from, to) {
  const map = ctx.map
  const w = map.width
  const prev = new Map([[from, -1]])
  const queue = [from]
  let found = from === to
  while (queue.length && !found) {
    const cur = queue.shift()
    const x = cur % w, y = Math.floor(cur / w)
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy
      if (nx < 0 || ny < 0 || nx >= w || ny >= map.height) continue
      const next = ny * w + nx
      if (prev.has(next)) continue
      if (next !== to && insideRoom(ctx, next)) continue
      prev.set(next, cur)
      if (next === to) { found = true; break }
      queue.push(next)
    }
  }
  if (!found) { connect(map, from, to, 'l'); return }
  let cur = to
  while (cur !== -1) {
    if (map.grid[cur] !== T.ENTRANCE && map.grid[cur] !== T.EXIT) map.grid[cur] = T.EMPTY
    cur = prev.get(cur)
  }
}

// J3：逐对用连接口相连，走廊允许交叉（交叉处即路口），并绕开房间内部。
function routePairs(ctx, args, pairs, used) {
  for (const [a, b] of pairs) {
    const pa = pickPort(a, center(b))
    const pb = pickPort(b, center(a))
    const from = pa ? outsideCell(ctx.map, pa) : null
    const to = pb ? outsideCell(ctx.map, pb) : null
    if (from != null && to != null) carveAvoidRooms(ctx, from, to)
    else connect(ctx.map, pa ?? center(a), pb ?? center(b), args.style ?? 'l')
    if (pa) used.push(pa)
    if (pb) used.push(pb)
  }
}

// J1：地图中央造十字主干，各房用连接口引支路接进去。
function routeCross(ctx, args, used) {
  const cx = Math.floor(ctx.width / 2)
  const cy = Math.floor(ctx.height / 2)
  for (let x = Math.max(1, cx - 1); x <= Math.min(ctx.width - 2, cx + 1); x++) ctx.map.grid[idx(ctx.map, x, cy)] = T.EMPTY
  for (let y = Math.max(1, cy - 1); y <= Math.min(ctx.height - 2, cy + 1); y++) ctx.map.grid[idx(ctx.map, cx, y)] = T.EMPTY
  const junction = { x: cx, y: cy }
  const junctionPos = idx(ctx.map, cx, cy)
  for (const room of ctx.rooms) {
    const port = pickPort(room, junction)
    const from = port ? outsideCell(ctx.map, port) : null
    if (from != null) carveAvoidRooms(ctx, from, junctionPos)
    else connect(ctx.map, center(room), junction, args.style ?? 'l')
    if (port) used.push(port)
  }
}

// link：连接 + 在连接口外侧放门。内部阶段（buildMap 在 fill 之后调用），不是 author step。
// pairs 优先用 graph 写下的 ctx.edges，否则按 args 自算（顺序 / MST）。
// 门的唯一来源是「被用到的 port」；没有 port 的房间只接走廊、不放门。
// linkRooms(ctx: GenerationCtx, args: any): void
export function linkRooms(ctx, args) {
  const used = []
  if (args.route === 'cross') {
    routeCross(ctx, args, used)
  } else {
    const pairs = ctx.edges
      ? ctx.edges.map(([a, b]) => [ctx.rooms[a], ctx.rooms[b]]).filter(([a, b]) => a && b)
      : roomPairs(ctx.rooms, args)
    routePairs(ctx, args, pairs, used)
  }
  // 门放在连接口外侧那格（走廊尽头、墙线上），不放房间内的边界格。
  for (const port of used) {
    const cell = outsideCell(ctx.map, port)
    if (cell != null && !insideRoom(ctx, cell)) ctx.map.grid[cell] = T.DOOR
  }
}

// 拓扑坐标与边：给 graph layout 用。
// topology(method: string, n: number, width: number, height: number, rng: Rng): { pos: { x: number, y: number }[], edges: [number, number][] }
export function topology(method, n, width, height, rng) {
  const pos = []
  const edges = []
  const insetX = 2, insetY = 2
  const spanX = width - 4, spanY = height - 4
  if (method === 'grid') {
    const cols = Math.max(1, Math.ceil(Math.sqrt(n)))
    const rows = Math.max(1, Math.ceil(n / cols))
    for (let i = 0; i < n; i++) {
      const c = i % cols, r = Math.floor(i / cols)
      pos.push({ x: Math.round(insetX + (c + 0.5) * spanX / cols), y: Math.round(insetY + (r + 0.5) * spanY / rows) })
    }
    for (let i = 0; i < n; i++) {
      const c = i % cols, r = Math.floor(i / cols)
      if (c + 1 < cols && i + 1 < n) edges.push([i, i + 1])
      if (i + cols < n && r + 1 < rows) edges.push([i, i + cols])
    }
  } else if (method === 'line') {
    const cols = Math.max(1, Math.min(n, Math.floor(spanX / 4)))
    const rows = Math.max(1, Math.ceil(n / cols))
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / cols)
      const c = r % 2 === 0 ? i % cols : cols - 1 - (i % cols)
      pos.push({ x: Math.round(insetX + (c + 0.5) * spanX / cols), y: Math.round(insetY + (r + 0.5) * spanY / rows) })
    }
    for (let i = 1; i < n; i++) edges.push([i - 1, i])
  } else if (method === 'branches') {
    const cols = Math.max(1, Math.ceil(Math.sqrt(n)))
    const rows = Math.max(1, Math.ceil(n / cols))
    for (let i = 0; i < n; i++) {
      const c = i % cols, r = Math.floor(i / cols)
      pos.push({ x: Math.round(insetX + (c + 0.5) * spanX / cols), y: Math.round(insetY + (r + 0.5) * spanY / rows) })
    }
    for (let i = 1; i < n; i++) edges.push([Math.floor((i - 1) / 2), i])
  } else if (method === 'figure8') {
    const n1 = Math.ceil(n / 2), n2 = n - n1
    const ring = (k, ox, rx, ry) => {
      for (let i = 0; i < k; i++) {
        const a = 2 * Math.PI * i / k
        pos.push({ x: Math.round(ox + rx * Math.cos(a)), y: Math.round(height / 2 + ry * Math.sin(a)) })
      }
    }
    ring(n1, width * 0.32, width * 0.22, height * 0.32)
    ring(n2, width * 0.68, width * 0.22, height * 0.32)
    for (let i = 1; i < n1; i++) edges.push([i - 1, i])
    if (n1 > 1) edges.push([n1 - 1, 0])
    for (let i = 1; i < n2; i++) edges.push([n1 + i - 1, n1 + i])
    if (n2 > 1) edges.push([n - 1, n1])
    if (n > 1) edges.push([0, n1])
  } else {
    for (let i = 0; i < n; i++) {
      const a = 2 * Math.PI * i / n
      pos.push({ x: Math.round(width / 2 + (width / 2 - 3) * Math.cos(a)), y: Math.round(height / 2 + (height / 2 - 3) * Math.sin(a)) })
    }
    for (let i = 1; i < n; i++) edges.push([i - 1, i])
    if (n > 2) edges.push([n - 1, 0])
  }
  return { pos, edges }
}
