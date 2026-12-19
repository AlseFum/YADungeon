/*
  地图容器、几何与生成入口。

  地图使用一维下标 pos 表示坐标，并按行存放：pos = y * width + x。
  grid 是存放地形的稠密数组；entities、ground、heaps 是以 pos 为键的稀疏槽位。

  createMap(width, height, steps?, world?, material?) 建一张地图：不给 steps 就是空白容器；
  给了 steps 就按生成 DSL 造一层；world.curLevel 由调用方写入。
    width/height 本层尺寸
    steps        生成步骤（见 ./gen/index.js）；缺省 [] 表示只建空图
    world        生成上下文：提供 depth / branch / rng；有 steps 时必填。
                 生成器不接收内容句柄——step 里的 fn 是构造 steps 时捕获好能力的闭包。
  返回的地图带 rooms / entrance / exit 三个生成产物；不生成时没有。

  几何基元在 ./gen/geom.js（生成器也要用），本文件只做 re-export；
  生成器在 ./gen/，本文件不向外 re-export 生成器，避免 index <-> gen 成环。

  类型：
    createMap(width: number, height: number, steps?: Step[], world?: World | null, material?: string): LevelMap
    dehydrate(map: LevelMap): LevelMap
    hydrate(map: LevelMap, resolve: (id: Id) => Entity | null): void
    idx(map: LevelMap, x: number, y: number): Pos
    xOf(g: LevelMap | number, pos: Pos): number
    yOf(g: LevelMap | number, pos: Pos): number
    inBounds(map: LevelMap, x: number, y: number): boolean
    inCells(map: LevelMap, pos: Pos): boolean
    neighbours(map: LevelMap, pos: Pos, diagonal?: boolean): Pos[]
    adjacent(map: LevelMap, a: Pos, b: Pos): boolean
    ray(map: LevelMap, from: Pos, to: Pos): Pos[]
    findPath(map: LevelMap, from: Pos, to: Pos, isWalkable: (pos: Pos) => boolean): Pos[] | null
    BASE_SIZE: { width: number, height: number }
    sizeOf(spec?: RegionSize | null, base?: { width: number, height: number }): { width: number, height: number }
    DEFAULT_STEPS: Step[]
    DIRS4 / DIRS8: ReadonlyArray<[number, number]>
    LevelMap = {
      width: number, height: number, grid: number[], material?: string,
      entities / ground / heaps / plants: Record<Pos, Entity | Id>,
      blobs: Record<Pos, Record<Id, number>>,
      specials: Special[], rooms?: Room[], entrance?: Pos | null, exit?: Pos | null,
      visible / visited / mapped: boolean[], knownTiles: (number | null)[]
    }
    Step = { room?: string, layout?: string, decorate?: string, fn?: StepFn, ...其余参数透传 }
    RegionSize = number | { width?: number, height?: number, widthBonus?: number, heightBonus?: number }
*/

import { each } from '../../../lib/each.js'
import { isObject } from '../../../lib/type.js'
import { guardFields } from '../../../lib/guard.js'
import { scopedRng } from '../../runtime/rng.js'
import { T } from './terrain.js'
import { buildMap } from './gen/index.js'
import { DIRS4, DIRS8, idx, xOf, yOf, inBounds, neighbours } from './gen/geom.js'

export { DIRS4, DIRS8, idx, xOf, yOf, inBounds, neighbours }

// ---------------------------------------------------------------- 建图与生成

// BASE_SIZE: { width: number, height: number }
export const BASE_SIZE = { width: 25, height: 17 }

// region.size -> { width, height }：数字是固定值，缺省字段退回 base。
// sizeOf(spec?: RegionSize | null, base?: Size): Size
export function sizeOf(spec, base = BASE_SIZE) {
  if (!spec) return { ...base }
  if (spec.width != null || spec.height != null) {
    return { width: spec.width ?? base.width, height: spec.height ?? base.height }
  }
  return { width: base.width + (spec.widthBonus ?? 0), height: base.height + (spec.heightBonus ?? 0) }
}

// DEFAULT_STEPS: Step[]
export const DEFAULT_STEPS = [
  { room: 'standard', count: 7 },
  { room: 'secret', count: 1 },
  { room: 'locked', count: 1 },
  { layout: 'rooms', entrance: 0, exit: -1 }
]

// 空白地图：地形全 WALL，视野层全未知，等待生成或读档水合。
// 地图字段固定，写未声明的字段直接抛错（见 lib/guard.js）。
const MAP_FIELDS = [
  'width', 'height', 'grid', 'material',
  'entities', 'ground', 'heaps', 'plants', 'blobs',
  'specials', 'rooms', 'entrance', 'exit',
  'visible', 'visited', 'mapped', 'knownTiles'
]

function blankMap(width, height) {
  const length = width * height
  return guardFields(MAP_FIELDS, 'map')({
    width,
    height,
    entities: {},
    ground: {},
    heaps: {},
    blobs: {},
    plants: {},
    specials: [],
    grid: new Array(length).fill(T.WALL),
    visible: new Array(length).fill(false),
    visited: new Array(length).fill(false),
    mapped: new Array(length).fill(false),
    knownTiles: new Array(length).fill(null)
  })
}

// createMap(width: number, height: number, steps?: Step[], world?: World | null, material?: string): LevelMap
export function createMap(width, height, steps = [], world = null, material = undefined, trace = null) {
  const map = blankMap(width, height)
  if (material != null) map.material = material
  if (!Array.isArray(steps) || steps.length === 0) return map
  if (!world) throw new Error('createMap: generation steps require a world')

  // 生成期就把地图挂到 world 上：step 里的 fn 可以直接用 world 上的创建 / 放置 helper
  //（placeEntity / createHeap / createPlant 都读 world.curLevel）。
  world.curLevel = map

  const depth = world.depth ?? 1
  const branch = world.branch ?? 0
  // 随机根从 world.rng 现算（见 rng.js）；这里不 import runtime。
  const root = scopedRng(world)
  // 一层一个子流：同 seed 下 depth:branch 唯一；未来要区分同层副本时再加 tag。
  const levelKey = `${depth}:${branch}`
  const rng = root.level.infer(levelKey)
  const ctx = {
    world, map, rng, depth, branch,
    width, height,
    vars: { depth, branch, width, height },
    stream: (name) => rng.infer(`${levelKey}:${name}`),
    roomSpecs: [], rooms: [], entrance: null, exit: null
  }

  if (trace) Object.defineProperty(ctx, 'trace', { value: trace })
  buildMap(ctx, steps)
  // 房间矩形留在 map 上，调试/检查器要按房间看结构；存档会原样带走（纯数据，无引用）。
  map.rooms = ctx.rooms ?? []
  map.entrance = ctx.entrance
  map.exit = ctx.exit
  return map
}

// ---------------------------------------------------------------- 槽位序列化边界

// 遍历 map 值生成一个新对象。
function mapValues(source, convert) {
  const out = {}
  each(source, (value, key) => { out[key] = convert(value) })
  return out
}

// 槽位以 undefined 表示读取、null 表示删除；转换后为空即删掉该槽。
function swap(slots, convert) {
  each(slots, (value, pos) => {
    const next = convert(value)
    if (next == null) delete slots[pos]
    else slots[pos] = next
  })
}

// 存放实体引用的槽位：存档态只保存 id；其余字段整份带走。
const ID_SLOTS = new Set(['entities', 'ground', 'heaps', 'plants'])

// 元素为对象时各拷一份，保证快照不与运行态共享引用。
const copyShallow = (value) => (value && typeof value === 'object' ? { ...value } : value)

// 存档态：一次遍历产出新的 map 容器。
// 实体槽位换 id；数组换新数组；对象做浅拷贝（specials / rooms 的嵌套字段仍与运行态共享，
// 不要拿快照去改它们）。实体 / 物品本身仍是实例，交给后面的 JSON 序列化只取自有字段。
// dehydrate(map: LevelMap): LevelMap
export function dehydrate(map) {
  const out = {}
  each(map, (value, key) => {
    if (ID_SLOTS.has(key)) out[key] = mapValues(value, (entity) => entity?.id ?? entity)
    // blobs 是 pos -> { blobId: amount } 的两层纯数据，copyShallow 只拷第一层，这里再拷一层。
    else if (key === 'blobs') out[key] = mapValues(value, (cell) => ({ ...cell }))
    else if (Array.isArray(value)) out[key] = value.map(copyShallow)
    else if (isObject(value)) out[key] = copyShallow(value)
    else out[key] = value
  })
  return out
}

// 运行态：把 id 还原成实体引用；resolve 对悬空 id 返回 null（该槽被删掉）。
// blobs 里是纯数字（pos -> { blobId: amount }），没有引用要解，只要保证容器存在。
// hydrate(map: LevelMap, resolve: (id: Id) => Entity | null): void
export function hydrate(map, resolver) {
  map.blobs ??= {}
  map.plants ??= {}
  swap(map.entities, resolver)
  swap(map.heaps, resolver)
  swap(map.plants, resolver)
  swap(map.ground, resolver)
}

// ---------------------------------------------------------------- 邻接

// pos 是否是地图内的合法一维下标。
// inCells(map: LevelMap, pos: Pos): boolean
export const inCells = (map, pos) => Number.isInteger(pos) && pos >= 0 && pos < map.grid.length

// 使用切比雪夫邻接：八方向相差不超过一格，但同一位置不算相邻。
// adjacent(map: LevelMap, a: Pos, b: Pos): boolean
export function adjacent(map, a, b) {
  if (a === b) return false
  return Math.abs(xOf(map, a) - xOf(map, b)) <= 1 && Math.abs(yOf(map, a) - yOf(map, b)) <= 1
}

// ---------------------------------------------------------------- 射线

// Bresenham 直线，返回从 from 到 to 沿途的格子（不含 from、含 to）。
// 纯几何运算，不判断地形；遮挡语义由调用方自行定义。
// ray(map: LevelMap, from: Pos, to: Pos): Pos[]
export function ray(map, from, to) {
  let x = xOf(map, from)
  let y = yOf(map, from)
  const tx = xOf(map, to)
  const ty = yOf(map, to)
  const dx = Math.abs(tx - x)
  const dy = -Math.abs(ty - y)
  const sx = x < tx ? 1 : -1
  const sy = y < ty ? 1 : -1
  let err = dx + dy
  const cells = []
  while (x !== tx || y !== ty) {
    const e = 2 * err
    if (e >= dy) { err += dy; x += sx }
    if (e <= dx) { err += dx; y += sy }
    cells.push(idx(map, x, y))
    if (cells.length > map.grid.length) break
  }
  return cells
}

// ---------------------------------------------------------------- A* 寻路

// 走八方向；isWalkable(pos) 由调用方提供，可同时包含地形和占用判定。
// 成功时返回不含 from、包含 to 的位置数组；起终点相同返回 []，不可达返回 null。

// findPath(map: LevelMap, from: Pos, to: Pos, isWalkable: (pos: Pos) => boolean): Pos[] | null
export function findPath(map, from, to, isWalkable) {
  if (from === to) return []
  if (!isWalkable(to)) return null

  // 启发式只和终点有关：走八方向、每步代价 1，h 取切比雪夫距离 max(dx, dy)。
  // 终点坐标取一次，每个格子的 h 也只算一次就缓存住；早先每次比较都要重算两遍。
  const width = map.width
  const tx = to % width
  const ty = Math.floor(to / width)
  const hCache = new Int32Array(map.grid.length).fill(-1)
  const hOf = (pos) => {
    const cached = hCache[pos]
    if (cached >= 0) return cached
    const dx = Math.abs((pos % width) - tx)
    const dy = Math.abs(Math.floor(pos / width) - ty)
    const value = dx > dy ? dx : dy
    hCache[pos] = value
    return value
  }

  // g 保存起点到节点的已知最小代价，came 用于到达终点后反向还原路径。
  const g = new Map([[from, 0]])
  const came = new Map()
  const visited = new Set()
  const open = [from]

  while (open.length) {
    // open 使用数组保存，每轮选取 f = g + h 最小的候选节点。
    // best 跟着 bi 一起走，省掉每轮把 f(bi) 重算一遍。
    let bi = 0
    let best = g.get(open[0]) + hOf(open[0])
    for (let i = 1; i < open.length; i++) {
      const f = g.get(open[i]) + hOf(open[i])
      if (f < best) {
        best = f
        bi = i
      }
    }
    const cur = open.splice(bi, 1)[0]
    if (visited.has(cur)) continue
    visited.add(cur)

    if (cur === to) {
      // 从终点回溯到起点，再反转为前进顺序。
      const path = []
      let c = to
      while (c !== from) {
        path.push(c)
        c = came.get(c)
      }
      return path.reverse()
    }

    const cx = xOf(map, cur)
    const cy = yOf(map, cur)
    for (const np of neighbours(map, cur, true)) {
      if (!isWalkable(np)) continue
      const nx = xOf(map, np)
      const ny = yOf(map, np)
      if (nx !== cx && ny !== cy) {
        // 斜向移动要求两侧正交格都可走，防止从封闭墙角之间穿过。
        if (!isWalkable(idx(map, nx, cy)) || !isWalkable(idx(map, cx, ny))) continue
      }
      const ng = g.get(cur) + 1
      if (ng < (g.get(np) ?? Infinity)) {
        g.set(np, ng)
        came.set(np, cur)
        open.push(np)
      }
    }
  }
  return null
}
