// 每个阶段处理整张图。房间中心线留给干道，水系和遗迹在两侧生长。
import { definePack, registerRoom, registerLayout, registerDecorate, neighbours, tilePropsAt, T } from '../../../engine/api/content.js'

const columns = 4
const rows = 3
const count = columns * rows
const center = (room, width) => (room.y + (room.h >> 1)) * width + room.x + (room.w >> 1)

const layout = ctx => {
  const { width, height, map } = ctx
  const dx = Math.floor(width / columns), dy = Math.floor(height / rows)
  if (dx < 13 || dy < 13) throw new Error('潮汐庭院至少需要 52 × 39 格')
  const rng = ctx.stream('tides:layout')
  ctx.rooms = ctx.roomSpecs.map((spec, i) => {
    const w = rng.oneOf([9, 11]), h = rng.oneOf([9, 11])
    const x = (i % columns) * dx + (dx >> 1) - (w >> 1)
    const y = Math.floor(i / columns) * dy + (dy >> 1) - (h >> 1)
    for (let row = y; row < y + h; row++) map.grid.fill(T.EMPTY, row * width + x, row * width + x + w)
    return { x, y, w, h, type: spec.type, spec, flags: [] }
  })

  const edges = []
  for (let i = 0; i < count; i++) {
    if (i % columns < columns - 1) edges.push([i, i + 1])
    if (i + columns < count) edges.push([i, i + columns])
  }
  rng.shuffle(edges)
  const reached = new Set([0])
  ctx.edges = []
  while (reached.size < count) {
    const index = edges.findIndex(([a, b]) => reached.has(a) !== reached.has(b))
    const [edge] = edges.splice(index, 1)
    reached.add(edge[0]).add(edge[1])
    ctx.edges.push(edge)
  }
  ctx.shortcuts = edges
  const courts = Array.from({ length: count }, (_, i) => i)
  rng.shuffle(courts)
  ctx.ruins = new Set(courts.slice(0, 4))
  ctx.cold = new Set(courts.slice(4, 7))
}

const paint = ({ map, width }, { x, y, w, h }) => {
  for (const row of [y, y + h - 1]) {
    for (const col of [x, x + w - 1]) map.grid[row * width + col] = T.WALL
  }
}

// 每加一条边就重算绕行距离，避免相邻的捷径重复解决同一段绕路。
const detour = (edges, [from, to]) => {
  const distance = new Map([[from, 0]])
  for (const [at, cost] of distance) {
    if (at === to) return cost
    for (const [a, b] of edges) {
      if (a !== at && b !== at) continue
      const next = at === a ? b : a
      if (!distance.has(next)) distance.set(next, cost + 1)
    }
  }
}

const loops = ({ map, width, rooms, edges, shortcuts }, { extra }) => {
  for (let i = 0; i < extra; i++) {
    shortcuts.sort((a, b) => detour(edges, b) - detour(edges, a))
    const [a, b] = shortcuts.shift()
    edges.push([a, b])
    const step = b - a === 1 ? 1 : width
    const end = center(rooms[b], width)
    for (let pos = center(rooms[a], width) + step; pos < end; pos += step) map.grid[pos] = T.EMPTY
  }
}

const gates = ({ map, width, rooms, edges }) => {
  for (const [a, b] of edges) {
    const room = rooms[a]
    const offset = b - a === 1 ? (room.w + 1) / 2 : width * (room.h + 1) / 2
    map.grid[center(room, width) + offset] = T.DOOR
  }
}

// 局部坐标从庭院中心起算。只选非主路的地板，后续风化不会堵住出口。
const beds = function * ({ map, width, rooms }) {
  for (const room of rooms) {
    const rx = room.w >> 1, ry = room.h >> 1
    for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) {
      if (!x || !y) continue
      const pos = center(room, width) + x + y * width
      if (map.grid[pos] !== T.EMPTY) continue
      yield { pos, x, y, rx, ry, court: room.index }
    }
  }
}

// 邻域规则先读完整上一阶段，统一落笔，避免从左到右扫描产生方向偏差。
const spread = (ctx, source, tile, match) => {
  const { map } = ctx
  const next = []
  map.grid.forEach((value, pos) => {
    if (value === source && match(pos, neighbours(map, pos))) next.push(pos)
  })
  for (const pos of next) map.grid[pos] = tile
}
const wet = (map, pos) => tilePropsAt(map, pos).liquid
const land = ctx => new Set(Array.from(beds(ctx), cell => cell.pos))

const phases = [
  ['loops', '按绕行距离打通环路', loops, { extra: 4 }],
  ['gates', '在廊道狭口安装水闸', gates],
  ['columns', '修建遗迹柱廊', ctx => {
    for (const { pos, court, x, y } of beds(ctx)) {
      if (ctx.ruins.has(court) && Math.abs(x) === 2 && Math.abs(y) === 2) ctx.map.grid[pos] = T.WALL
    }
  }],
  ['collapse', '风化柱脚形成碎石堆', ctx => {
    const rng = ctx.stream('tides:collapse')
    for (const { pos, court, x, y } of beds(ctx)) {
      if (ctx.ruins.has(court) && Math.abs(Math.abs(x) - 2) + Math.abs(Math.abs(y) - 2) === 1 && rng.chance(0.55)) ctx.map.grid[pos] = T.RUBBLE
    }
  }],
  ['springs', '在低地开泉', ctx => {
    const rng = ctx.stream('tides:springs')
    for (const room of ctx.rooms) {
      const mid = center(room, ctx.width)
      const slope = rng.oneOf([-1, 1])
      for (const sign of [-1, 1]) ctx.map.grid[mid + sign * (3 + 3 * slope * ctx.width)] = T.WATER
    }
  }],
  ['channels', '从泉眼引渠至中轴', ctx => {
    const rng = ctx.stream('tides:channels')
    for (const { pos, x, y } of beds(ctx)) {
      if (Math.abs(x) !== 1 || Math.abs(y) !== 3) continue
      const step = Math.sign(x)
      if (wet(ctx.map, pos + 2 * step) && ctx.map.grid[pos + step] === T.EMPTY && rng.chance(0.75)) {
        ctx.map.grid[pos] = T.WATER
        ctx.map.grid[pos + step] = T.WATER
      }
    }
  }],
  ['flood', '涨潮淹没相邻低地', ctx => {
    const low = land(ctx)
    spread(ctx, T.EMPTY, T.WATER, (p, ns) => low.has(p) && ns.some(n => wet(ctx.map, n)))
  }],
  ['inlets', '潮水填平凹岸', ctx => {
    const low = land(ctx)
    spread(ctx, T.EMPTY, T.WATER, (p, ns) => low.has(p) && ns.filter(n => wet(ctx.map, n)).length >= 2)
  }],
  ['ice', '寒庭水面结冰', ctx => {
    const { map, width, rooms, cold } = ctx
    spread(ctx, T.WATER, T.ICE, p => [...cold].some(i => {
      const { x, y, w, h } = rooms[i]
      return p % width >= x && p % width < x + w && p >= y * width && p < (y + h) * width
    }))
  }],
  ['beach', '沿水际沉积沙岸', ctx => {
    const low = land(ctx)
    spread(ctx, T.EMPTY, T.SAND, (p, ns) => low.has(p) && ns.some(n => wet(ctx.map, n)))
  }],
  ['ford', '狭水处铺设汀步', ({ map, width, rooms }) => {
    // 从十字干道向对岸找最短的水道，每座庭院最多铺一处。
    for (const room of rooms) {
      const mid = center(room, width)
      const crossings = []
      for (const [step, side, span] of [[1, width, room.h], [width, 1, room.w]]) {
        for (let i = -(span >> 1); i <= (span >> 1); i++) {
          for (const d of [step, -step]) {
            let p = mid + i * side + d
            const stones = []
            while (map.grid[p] === T.WATER) {
              stones.push(p)
              p += d
            }
            if (stones.length && map.grid[p] === T.SAND) crossings.push(stones)
          }
        }
      }
      const shortest = crossings.sort((a, b) => a.length - b.length)[0]
      for (const p of shortest ?? []) map.grid[p] = T.RUBBLE
    }
  }],
  ['moss', '背阴墙脚长苔', ctx => {
    const low = land(ctx)
    spread(ctx, T.EMPTY, T.GRASS, (p, ns) => low.has(p) && ns.some(n => ctx.map.grid[n] === T.WALL))
  }],
  ['meadow', '草甸向空地蔓延', ctx => {
    const low = land(ctx), rng = ctx.stream('tides:meadow')
    spread(ctx, T.EMPTY, T.GRASS, (p, ns) => low.has(p) && ns.some(n => ctx.map.grid[n] === T.GRASS) && rng.chance(0.7))
  }],
  ['reeds', '湿沙滩生出芦苇', ctx => {
    const rng = ctx.stream('tides:reeds')
    spread(ctx, T.SAND, T.GRASS, (_, ns) => ns.some(n => wet(ctx.map, n)) && rng.chance(0.35))
  }],
  ['trail', '踩出通往泉眼的小径', ctx => {
    spread(ctx, T.GRASS, T.WORN_GRASS, (pos, ns) => ns.some(n => ctx.map.grid[n] === T.EMPTY) &&
      ns.some(n => ctx.map.grid[n] === T.SAND || wet(ctx.map, n)))
  }]
]

const steps = [
  { room: 'tides.court', count },
  { layout: 'tides.courts', entrance: 0, exit: -1 },
  ...phases.map(([id, name, , params]) => ({ decorate: `tides.${id}`, name, ...params }))
]

export const tides = definePack({
  id: 'tides', label: '潮汐庭院', requires: ['core'], conflicts: ['original', 'demo'],
  description: '地图生成示例。十二座庭院由主廊和捷径连接，泉水、潮汐、冰面与植被按地形演化。单独搭配地牢核心使用。',
  load() {
    registerRoom('tides.court', { paint })
    registerLayout('tides.courts', layout)
    for (const [id, , apply] of phases) registerDecorate(`tides.${id}`, apply)
    return { regions: [{ id: 'tides.courts', material: 'core.sewers', size: { width: 56, height: 42 }, steps }] }
  }
})
