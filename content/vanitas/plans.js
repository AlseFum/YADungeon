import { idx, T } from '../../engine/api/content.js'

// 各布局都保留至少六个可放置内容的房间。首、末房分别用于楼梯和守门者。
const routes = [
  ['streets', 'cloister', 'grotto', 'streets', 'nave', 'cloister', 'grotto', 'nave', 'streets', 'grotto', 'cloister'],
  ['cloister', 'streets', 'nave', 'grotto', 'cloister', 'nave', 'streets', 'grotto', 'cloister', 'streets', 'nave'],
  ['streets', 'grotto', 'cloister', 'nave', 'streets', 'grotto', 'nave', 'cloister', 'grotto', 'nave', 'streets']
]
export const planAt = world => routes[(world.rng.seed >>> 0) % routes.length][world.depth - 1] ?? 'streets'
export const dimensions = {
  cloister: { width: 36, height: 29, count: 8 },
  nave: { width: 31, height: 35, count: 6 },
  grotto: { width: 38, height: 27, count: 7 }
}

const room = (ctx, x, y, w, h) => {
  const spec = ctx.roomSpecs[ctx.rooms.length]
  ctx.rooms.push({ spec, type: spec.type, x: x - (w >> 1), y: y - (h >> 1), w, h, flags: [] })
}

const pave = (map, x, y, w, h) => {
  for (let j = y; j < y + h; j++) map.grid.fill(T.EMPTY, idx(map, x, j), idx(map, x + w, j))
}

// 回廊中庭不贯通，两侧都能抵达对角的楼梯。旋转入口，偶尔开一条横穿中庭的桥。
export const cloister = ctx => {
  const { map } = ctx, rng = ctx.stream('vanitas:cloister')
  const x = rng.intRange(5, 6), y = 4, right = map.width - x - 1, bottom = map.height - y - 1
  const mid = rng.intRange(15, 20), cross = rng.intRange(12, 16)
  for (const edge of [y, bottom]) pave(map, x, edge, right - x + 1, 1)
  for (const edge of [x, right]) pave(map, edge, y, 1, bottom - y + 1)
  if (rng.chance(0.5)) pave(map, x, cross, right - x + 1, 1)
  const corners = [[x, y], [right, y], [right, bottom], [x, bottom]]
  const start = rng.int(4)
  ctx.rooms = []
  ctx.edges = []
  for (const offset of [0, 1, 3]) room(ctx, ...corners[(start + offset) % 4], 9, 7)
  for (const edge of [x, right]) room(ctx, edge, cross, 7, 7)
  for (const edge of [y, bottom]) room(ctx, mid, edge, 7, 5)
  room(ctx, ...corners[(start + 2) % 4], 9, 7)
  for (const edge of [x, right]) map.grid[idx(map, edge, y + 4)] = T.DOOR
}

// 长厅以双列石柱分隔出中殿、侧廊。四间耳室由侧门进入，不再是格子间串联。
export const nave = ctx => {
  const { map } = ctx, rng = ctx.stream('vanitas:nave')
  ctx.rooms = []
  ctx.edges = []
  pave(map, 10, 5, 11, 25)
  for (const x of [12, 18]) for (let y = 9; y <= 25; y += 4) map.grid[idx(map, x, y)] = T.WALL
  const ends = rng.shuffle([4, 30])
  room(ctx, 15, ends[0], 9, 7)
  for (const x of [4, 26]) for (const row of [11, 23]) {
    const y = row + rng.intRange(-2, 2)
    room(ctx, x, y, 7, 7)
    const door = x === 4 ? 8 : 21
    pave(map, door, y, 2, 1)
    map.grid[idx(map, door, y)] = T.DOOR
  }
  room(ctx, 15, ends[1], 13, 7)
}

// 从左至右开凿两条弯曲的岔路。每步只走一个轴，保证即使不斜走也能连通。
export const grotto = ctx => {
  const { map } = ctx, rng = ctx.stream('vanitas:grotto')
  const points = [[5, 13], [11, 5], [12, 21], [19, 13], [25, 5], [26, 21], [33, 13]]
  ctx.rooms = []
  ctx.edges = []
  for (const point of points) {
    point[0] += rng.intRange(-1, 1)
    point[1] += rng.intRange(-1, 1)
    room(ctx, ...point, 7, 5)
    // 围绕落点向外长出不齐的石岸，内圈留作敌人和掉落物的落点。
    for (let dy = -3; dy <= 3; dy++) {
      const r = Math.min(5 - Math.abs(dy), point[0] - 1, map.width - point[0] - 2)
      const left = rng.intRange(1, r), right = rng.intRange(1, r)
      pave(map, point[0] - left, point[1] + dy, left + right + 1, 1)
    }
  }
  for (const [a, b] of [[0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [3, 5], [4, 6], [5, 6]]) {
    let [x, y] = points[a]
    const [tx, ty] = points[b]
    while (x !== tx || y !== ty) {
      if (y === ty || (x !== tx && rng.chance(0.5))) x += Math.sign(tx - x)
      else y += Math.sign(ty - y)
      pave(map, x, y, 1 + rng.int(2), 1)
    }
  }
}
