// original 包的八种房间布置。房型只画内部结构；物品 / 植物 / 怪物放在 fill 里，
// 这时出入口已经定好，内容会避开楼梯，也不会挡住房间四周的落脚格。
import {
  idx, inCells, passable, placeEntity, registerRoom, T
} from '../../engine/api/content.js'
import {
  createChar, createHeap, createItem, createPlant, dropIntoHeap, seedBlob
} from '../../engine/arct/index.js'

const innerBounds = (room) => ({
  left: room.x + 1,
  top: room.y + 1,
  right: room.x + room.w - 2,
  bottom: room.y + room.h - 2
})

const innerCells = (ctx, room) => {
  const { left, top, right, bottom } = innerBounds(room)
  const out = []
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      if (inCells(ctx.map, idx(ctx.map, x, y))) out.push(idx(ctx.map, x, y))
    }
  }
  return out
}

const freeCells = (ctx, room) => innerCells(ctx, room).filter((pos) =>
  passable(ctx.map, pos)
  && !ctx.map.entities?.[pos]
  && !ctx.map.heaps?.[pos]
  && !ctx.map.plants?.[pos]
  && !ctx.map.ground?.[pos]
  && pos !== ctx.entrance
  && pos !== ctx.exit)

const at = (ctx, x, y) => idx(ctx.map, x, y)
const middle = (a, b) => Math.floor((a + b) / 2)

// 画一格内部结构；只动内部，四周落脚格留给连接口。
const paint = (ctx, room, x, y, tile) => {
  if (x <= room.x || y <= room.y || x >= room.x + room.w - 1 || y >= room.y + room.h - 1) return
  ctx.map.grid[at(ctx, x, y)] = tile
}

// ---------------------------------------------------------------- 画内部

function paintMeadow(ctx, room) {
  const { left, top, right, bottom } = innerBounds(room)
  for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) paint(ctx, room, x, y, T.TALL_GRASS)
  // 中间留一条明路：看得见对面，也给不熟悉高草的玩家一条安全线。
  const lane = middle(top, bottom)
  for (let x = left; x <= right; x++) paint(ctx, room, x, lane, T.EMPTY)
}

function paintPillars(ctx, room) {
  const { left, top, right, bottom } = innerBounds(room)
  const cx = middle(left, right)
  const cy = middle(top, bottom)
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      if (x === cx || y === cy) continue
      if ((x - left) % 2 === 0 && (y - top) % 2 === 0) paint(ctx, room, x, y, T.WALL)
    }
  }
}

function paintShallows(ctx, room) {
  const { left, top, right, bottom } = innerBounds(room)
  const cx = middle(left, right)
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      if (x === cx) continue
      if (y === top || y === bottom) continue
      paint(ctx, room, x, y, T.WATER)
    }
  }
}

function paintAlchemy(ctx, room) {
  const { left, top, right, bottom } = innerBounds(room)
  const x = middle(left, right)
  const y = middle(top, bottom)
  paint(ctx, room, x, y, T.ALCHEMY)
}

function paintFence(ctx, room) {
  const { left, top, right, bottom } = innerBounds(room)
  const cx = middle(left, right)
  // 整列木栅把房间分成两半；上下两侧的落脚格还是空的，绕过去也行，烧穿更近。
  for (let y = top; y <= bottom; y++) paint(ctx, room, cx, y, T.FENCE)
}

function paintCorridor(ctx, room) {
  const { left, top, right, bottom } = innerBounds(room)
  const wallY = middle(top, bottom)
  // 一道横墙把房间分成两半，只留左右两个缺口：一边是近路，一边绕远。
  for (let x = left; x <= right; x++) {
    if (x === left + 1 || x === right - 1) continue
    paint(ctx, room, x, wallY, T.WALL)
  }
}

// ---------------------------------------------------------------- 放内容

const putItem = (ctx, arct, pos) => {
  if (!arct || !Number.isInteger(pos)) return null
  const item = createItem(ctx.world, arct, { pos })
  ctx.map.ground[pos] = item
  return item
}

const putPlant = (ctx, arct, pos) => (arct ? createPlant(ctx.world, arct, pos) : null)

const putMob = (ctx, arct, pos) => {
  if (!arct) return null
  const mob = createChar(ctx.world, arct, {})
  return placeEntity(ctx.world, mob, pos) ? mob : null
}

const putChest = (ctx, arct, pos, prize = null) => {
  if (!arct || !Number.isInteger(pos)) return null
  const heap = createHeap(ctx.world, arct, pos)
  if (prize) {
    const item = createItem(ctx.world, prize, {})
    dropIntoHeap(ctx.world, null, heap, item)
  }
  return heap
}

const takeCell = (rng, cells) => (cells.length ? cells.splice(rng.intRange(0, cells.length - 1), 1)[0] : null)

// 育苗室：三种植物 + 一只守着的怪；植物可以采走，也可以留着当机关。
function fillNursery(ctx, arcts) {
  const room = ctx.rooms[0]
  const rng = ctx.stream('original:nursery')
  const cells = freeCells(ctx, room)
  const kinds = ['plant.dewheart', 'plant.emberbud', 'plant.coldmoss', 'plant.stoneleaf', 'plant.sungrass', 'plant.sorrowmoss', 'plant.blindweed', 'plant.stormvine']
  rng.shuffle(kinds)
  for (const kind of kinds.slice(0, 3)) {
    const pos = takeCell(rng, cells)
    if (pos == null) break
    putPlant(ctx, arcts[kind], pos)
  }
  if (rng.chance(0.6)) {
    const mobPos = takeCell(rng, cells)
    if (mobPos != null) putMob(ctx, arcts[rng.chance(0.5) ? 'mob.rat' : 'mob.slime'], mobPos)
  }
}

// 炼金间只提供空瓶，种子由玩家沿途收集。
function fillAlchemy(ctx, arcts) {
  const room = ctx.rooms[0]
  const rng = ctx.stream('original:alchemy')
  const cells = freeCells(ctx, room)
  const pos = takeCell(rng, cells)
  if (pos != null) putItem(ctx, arcts['item.bottle'], pos)
}

// 泉眼侧室：生命泉在中间，宝箱在另一头；谁站上泉眼谁回血。
function fillSpring(ctx, arcts) {
  const room = ctx.rooms[0]
  const rng = ctx.stream('original:spring')
  const cells = freeCells(ctx, room)
  if (!cells.length) return
  const springPos = cells.splice(Math.floor(cells.length / 2), 1)[0]
  seedBlob(ctx.world, arcts['blob.spring'], springPos, 6)
  const chestPos = takeCell(rng, cells)
  if (chestPos != null) putChest(ctx, arcts['heap.chest'], chestPos, arcts['item.potion'])
}

// 灰栅密室：木栅只挡可选奖励，旁边有一株炭芽，踩破就能烧穿。
function fillFence(ctx, arcts) {
  const room = ctx.rooms[0]
  const { left, top, right, bottom } = innerBounds(room)
  const cx = middle(left, right)
  const cy = middle(top, bottom)
  const chest = at(ctx, Math.min(right, cx + 1), cy)
  if (freeCells(ctx, room).includes(chest)) putChest(ctx, arcts['heap.chest'], chest, arcts['item.bomb'])
  const kindling = at(ctx, Math.max(left, cx - 1), cy)
  if (freeCells(ctx, room).includes(kindling)) putPlant(ctx, arcts['plant.emberbud'], kindling)
}

// 回廊机关室：两条绕过横墙的路，左边近路有机关，右边远路安全；奖励在墙后。
function fillCorridor(ctx, arcts) {
  const room = ctx.rooms[0]
  const rng = ctx.stream('original:corridor')
  const { left, top, right, bottom } = innerBounds(room)
  const wallY = middle(top, bottom)
  const shortGap = at(ctx, left + 1, wallY)
  const longGap = at(ctx, right - 1, wallY)
  const free = freeCells(ctx, room)
  if (free.includes(shortGap)) putItem(ctx, arcts[rng.chance(0.5) ? 'trap.ember-vent' : 'trap.mire-sink'], shortGap)
  const chestPos = at(ctx, middle(left, right), bottom)
  if (free.includes(chestPos) && chestPos !== longGap) putChest(ctx, arcts['heap.chest'], chestPos, arcts['item.ration'])
}

// ---------------------------------------------------------------- 注册

// registerRooms(arcts): void —— load 时调用；fill 闭包捕获本次编译的 arct 表。
export function registerRooms(arcts) {
  const common = { ports: ['n', 's', 'e', 'w'] }
  registerRoom('room.meadow', {
    ...common,
    size: { w: [5, 7], h: [4, 6] },
    paint: paintMeadow
  })
  registerRoom('room.pillars', {
    ...common,
    size: { w: [6, 8], h: [5, 6] },
    paint: paintPillars
  })
  registerRoom('room.shallows', {
    ...common,
    size: { w: [5, 7], h: [5, 6] },
    paint: paintShallows
  })
  registerRoom('room.nursery', {
    ...common,
    size: { w: [5, 7], h: [4, 6] },
    fill: (ctx) => fillNursery(ctx, arcts)
  })
  registerRoom('room.alchemy', {
    ...common,
    size: { w: [5, 6], h: [4, 5] },
    paint: paintAlchemy,
    fill: (ctx) => fillAlchemy(ctx, arcts)
  })
  registerRoom('room.spring', {
    ...common,
    size: { w: [5, 7], h: [5, 6] },
    fill: (ctx) => fillSpring(ctx, arcts)
  })
  registerRoom('room.fence', {
    ...common,
    size: { w: [6, 8], h: [5, 6] },
    paint: paintFence,
    fill: (ctx) => fillFence(ctx, arcts)
  })
  registerRoom('room.corridor', {
    ...common,
    size: { w: [6, 8], h: [5, 6] },
    paint: paintCorridor,
    fill: (ctx) => fillCorridor(ctx, arcts)
  })
}

// 对外暴露几何助手，区域生成器判定“这层有没有炼金台”时用。
export const roomHelpers = { innerBounds, innerCells, freeCells }
