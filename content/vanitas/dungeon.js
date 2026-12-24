import { T, defineTerrain, idx, registerLayout } from '../../engine/api/content.js'
import { spawnFoe } from './foes.js'
import { scatter, setFate } from './inventory.js'
import { equipment, supplies } from './items.js'
import { spill } from './harvest.js'
import { planAt, dimensions, cloister, nave, grotto } from './plans.js'

export const names = [
  '没有时刻表的站台', '旧市场', '雨中的公寓', '废弃铸造厂', '无人礼拜堂', '白蔷薇庭院',
  '倒悬的墓园', '长明水廊', '钟表匠的家', '失火的天文台', '终点站'
]
export const omens = {
  silence: ['寂静', '连你的脚步都听不见。敌人的感知范围缩小。'],
  sleep: ['安息', '所有人都睡着了。敌人要等你靠近才会醒。'],
  harvest: ['丰收', '餐桌又摆好了。敌人必定留下肉块。'],
  night: ['长夜', '路灯逐盏熄灭。视野减至四格。'],
  famine: ['饥荒', '橱窗里只剩蜡做的苹果。VP 自然消耗增加四成。'],
  rain: ['血雨', '雨从天花板落下。地上多了几处可以采集的血迹。'],
  reflection: ['倒影', '所有的字都反了。这一层的敌人全部逆位。'],
  market: ['集市', '机器吐出一串零钱。贩售机的商品均只需一枚金币。']
}
export const facilities = {
  bench: '炼金台', well: '许愿井', phone: '电话', mirror: '忏悔镜', vendor: '自动贩售机'
}
// 暂停旧设施及其专属掉落和征兆，不改变已保存的地形或交互。
const activeOmens = Object.keys(omens).filter(key => key !== 'market')
const tile = type => `VANITAS_${type.toUpperCase()}`
const district = depth => depth <= 4 ? 'vestibule' : depth <= 8 ? 'vespers' : 'midnight'
const size = world => {
  const { depth } = world
  const plan = planAt(world)
  if (dimensions[plan]) return { plan, ...dimensions[plan] }
  const columns = depth % 3 === 0 ? 4 : 3, rows = depth % 3 === 2 ? 3 : 2
  return { plan, columns, rows, count: columns * rows, width: columns * 12, height: rows * 10 }
}

// 各区块内的房间有随机宽高和偏移。先生成连通的树，再接少量近路，末站放在距出发点最远的房间。
const streets = ctx => {
  const { depth, width, height, map } = ctx
  const { columns, rows } = size(ctx.world)
  const dx = Math.floor(width / columns), dy = Math.floor(height / rows)
  const rng = ctx.stream('vanitas:streets')
  const links = []
  ctx.rooms = ctx.roomSpecs.map((spec, i) => {
    const col = i % columns, row = Math.floor(i / columns)
    if (col) links.push([i - 1, i])
    if (row) links.push([i - columns, i])
    const w = rng.intRange(6, dx - 3), h = rng.intRange(5, dy - 3)
    const x = col * dx + rng.intRange(1, dx - w - 1), y = row * dy + rng.intRange(1, dy - h - 1)
    return { type: spec.type, spec, x, y, w, h, flags: [] }
  })
  rng.shuffle(links)
  const reached = new Set([0])
  ctx.edges = []
  while (reached.size < ctx.rooms.length) {
    const n = links.findIndex(([a, b]) => reached.has(a) !== reached.has(b))
    const [edge] = links.splice(n, 1)
    reached.add(edge[0]).add(edge[1])
    ctx.edges.push(edge)
  }
  ctx.edges.push(...links.slice(0, depth % 3))
  // 两端都留出一格门廊。同一行/列的两间屋必定有重叠的内沿。
  for (const [a, b] of ctx.edges) {
    const l = ctx.rooms[a], r = ctx.rooms[b]
    const horizontal = b - a === 1
    const line = horizontal ? rng.intRange(Math.max(l.y, r.y), Math.min(l.y + l.h, r.y + r.h) - 1)
      : rng.intRange(Math.max(l.x, r.x), Math.min(l.x + l.w, r.x + r.w) - 1)
    const start = horizontal ? idx(map, l.x + l.w, line) : idx(map, line, l.y + l.h)
    const end = horizontal ? idx(map, r.x, line) : idx(map, line, r.y)
    const step = horizontal ? 1 : width
    for (let p = start; p < end; p += step) map.grid[p] = T.EMPTY
    map.grid[rng.chance(0.5) ? start : end - step] = T.DOOR
  }
  // 已按相邻区块铺好走廊，不再让默认连接器穿过房间中央。
  ctx.edges = []
}

const weather = ctx => {
  const { map, depth, rooms, width } = ctx
  const rng = ctx.stream('vanitas:sky')
  const omen = depth === 1 ? 'silence' : rng.oneOf(activeOmens)
  const level = { type: 'vanitas', name: names[depth - 1], omen, sites: [], blood: [], stock: [], entered: false }
  map.specials.push(level)
  ctx.cells = rooms.map(room => {
    const cells = []
    for (let y = 0; y < room.h; y++) for (let x = 0; x < room.w; x++) {
      const p = (room.y + y) * width + room.x + x
      if (map.grid[p] !== T.EMPTY) continue
      if (x && y && x < room.w - 1 && y < room.h - 1) cells.push(p)
      if (depth === 8 && x % 3 === 0) map.grid[p] = T.WATER
      else if (depth === 6 && (x % 2 || y % 2)) map.grid[p] = T.GRASS
      else if (rng.chance(0.14)) map.grid[p] = rng.oneOf([T.RUBBLE, T.GRASS, T.WATER])
    }
    return rng.shuffle(cells)
  })
  ctx.level = level
}

const furnish = ctx => {
  const { depth, level, cells, map } = ctx
  const rng = ctx.stream('vanitas:sites')
  const middle = rng.shuffle(cells.slice(1, -1))
  if (depth >= 2) {
    const pos = middle[0].pop()
    map.grid[pos] = T.VANITAS_BENCH
    level.sites.push({ type: 'bench', pos })
  }
  if (level.omen === 'rain') {
    for (const room of middle.slice(0, 3)) spill(ctx.world, room.pop(), rng.intRange(0, 2 * depth - 1))
  }
}

const populate = (ctx, arcts) => {
  const { depth, level, cells, world } = ctx
  const rng = ctx.stream('vanitas:deck')
  const rooms = rng.shuffle(cells.slice(1, -1))
  const top = 2 * depth - 1
  const reversed = () => level.omen === 'reflection' || rng.chance(0.08 + depth * 0.018)
  const put = (room, i, reverse) => spawnFoe(world, arcts, room.pop(), i, reverse)
  put(cells.at(-1), top, reversed())
  put(rooms[0], top - 1, reversed())
  for (let i = 1; i <= (depth <= 3 ? 2 : depth <= 8 ? 3 : 4); i++) {
    put(rooms[i % rooms.length], rng.intRange(Math.max(0, top - 7), top === 21 ? 20 : top), reversed())
  }
}

const furnishLoot = (ctx, arcts) => {
  const { depth, cells, world } = ctx
  const rng = ctx.stream('vanitas:loot')
  const middle = rng.shuffle(cells.slice(1, -1))
  const put = (room, key, quantity = 1) => scatter(world, arcts, room.pop(), key, { quantity }, true)
  put(cells[0], depth === 1 ? 'apple' : rng.oneOf(['bread', 'fig', 'apple']))
  put(middle[0], 'bone', rng.intRange(1, 2))
  put(middle[1], 'bone', rng.intRange(1, 2))
  put(middle[2], 'bottle', 1)
  put(middle[3], rng.oneOf(supplies))
  put(cells.at(-1), rng.oneOf(['apple', 'bread']))
  if (depth % 2 === 1) put(middle[3], 'salve')
  const item = put(middle[1], rng.oneOf(equipment.slice(0, depth <= 2 ? 4 : equipment.length)))
  if (['body', 'weapon'].includes(item.occupies[0])) {
    const roll = rng.float()
    setFate(item, roll < 0.18 ? 'curse' : roll < 0.4 ? 'bless' : null)
  }
}

export const makeRegions = arcts => {
  registerLayout('vanitas.streets', streets)
  registerLayout('vanitas.cloister', cloister)
  registerLayout('vanitas.nave', nave)
  registerLayout('vanitas.grotto', grotto)
  for (const name of [...Object.keys(facilities), 'blood']) {
    defineTerrain(tile(name), { passable: true, visual: { glyph: name === 'blood' ? '~' : '*', material: name, frame: 0 } })
  }
  return ['vestibule', 'vespers', 'midnight'].map(id => ({
    id: `vanitas.${id}`, material: `vanitas.${id}`, weight: world => Number(district(world.depth) === id),
    size,
    steps: world => [
      { room: 'standard', count: size(world).count },
      { layout: `vanitas.${planAt(world)}`, entrance: 0, exit: -1 },
      { fn: weather, name: '天色与征兆' }, { fn: furnish, name: '安放旧设施' },
      { fn: ctx => populate(ctx, arcts), name: '翻开两张新牌' },
      { fn: ctx => furnishLoot(ctx, arcts), name: '散落行李与失物' }
    ]
  }))
}
