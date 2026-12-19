// original 包的十层地牢：1–4 下水道、5 粘咕、6 商店、7–9 监狱与压缩后的深层敌人、10 天狗。
// 房间清单是 depth 的纯函数；同一 seed 的同一层仍可复现。
import { createHeap, createItem, createPlant, dropIntoHeap } from '../../engine/arct/index.js'
import { LOOT } from './loot.js'
import { roomHelpers } from './rooms.js'
import { SPAWN_POOL, mobCountAt, poolAt, putMob, weightedPick } from './spawn.js'
import { BOSS_FLOORS } from './bosses.js'
import { makeShopGoods } from './shop.js'
import { createChar } from '../../engine/arct/index.js'
import { placeEntity, drawLoot, passable, T } from '../../engine/api/content.js'

const { freeCells } = roomHelpers

const TRAPS = [
  { kind: 'trap.venom-pouch', minDepth: 2 },
  { kind: 'trap.ember-vent', minDepth: 2 },
  { kind: 'trap.clamor-bell', minDepth: 3 },
  { kind: 'trap.mire-sink', minDepth: 3 },
  { kind: 'trap.spear', minDepth: 1 },
  { kind: 'trap.arrow', minDepth: 2 },
  { kind: 'trap.thunder', minDepth: 3 },
  { kind: 'trap.toxic-gas', minDepth: 2 },
  { kind: 'trap.burning', minDepth: 2 },
  { kind: 'trap.freezing', minDepth: 3 },
  { kind: 'trap.teleporting', minDepth: 3 },
  { kind: 'trap.ooze', minDepth: 2 }
]

const PLANTS = [
  { kind: 'plant.dewheart', minDepth: 2 },
  { kind: 'plant.emberbud', minDepth: 2 },
  { kind: 'plant.coldmoss', minDepth: 3 },
  { kind: 'plant.stoneleaf', minDepth: 3 },
  { kind: 'plant.sungrass', minDepth: 2 },
  { kind: 'plant.sorrowmoss', minDepth: 3 },
  { kind: 'plant.blindweed', minDepth: 3 },
  { kind: 'plant.stormvine', minDepth: 4 },
  { kind: 'plant.mageroyal', minDepth: 5 },
  { kind: 'plant.swiftthistle', minDepth: 4 }
]

const take = (rng, cells) => (cells.length ? cells.splice(rng.intRange(0, cells.length - 1), 1)[0] : null)

const putItem = (ctx, arct, pos) => {
  if (!arct || !Number.isInteger(pos)) return null
  const item = createItem(ctx.world, arct, { pos })
  ctx.map.ground[pos] = item
  return item
}

const exitRoom = ({ rooms, entrance, width }) => {
  const x = entrance % width
  const y = Math.floor(entrance / width)
  let best = 0
  let farthest = -1
  for (const room of rooms) {
    if (room.index === 0 || room.type !== 'standard') continue
    const distance = Math.abs(room.x + Math.floor(room.w / 2) - x)
      + Math.abs(room.y + Math.floor(room.h / 2) - y)
    if (distance > farthest) {
      best = room.index
      farthest = distance
    }
  }
  return best
}

const extraRooms = depth => {
  if (depth === 1) return ['room.meadow', 'room.pillars']
  if (depth === 2) return ['room.nursery', 'room.alchemy']
  if (depth === 3) return ['room.spring', 'room.fence', 'room.shallows']
  if (depth === 4) return ['room.alchemy', 'room.corridor']
  if (depth === 5) return []
  if (depth === 6) return ['room.nursery', 'room.alchemy']
  if (depth === 7) return ['room.corridor', 'room.spring']
  if (depth === 8) return ['room.nursery', 'room.alchemy', 'room.shallows']
  if (depth === 9) return ['room.corridor', 'room.spring', 'room.fence']
  return []
}

const floorHas = (ctx, kind) => {
  const ground = Object.values(ctx.map.ground ?? {})
  if (ground.some((raw) => (typeof raw === 'object' ? raw : ctx.world.items?.[raw])?.kind === kind)) return true
  return Object.values(ctx.map.heaps ?? {}).some((heap) =>
    (heap.items ?? []).some(id => ctx.world.items?.[id]?.kind === kind))
}

const ensureSupply = (ctx, kind, { force = false } = {}) => {
  if (!force && floorHas(ctx, kind)) return
  const rng = ctx.stream(`original:supply:${kind}`)
  for (let index = 1; index < ctx.rooms.length; index++) {
    const room = ctx.rooms[index]
    if (room.type === 'secret' || room.type === 'shop') continue
    const cells = freeCells(ctx, room)
    const pos = take(rng, cells)
    if (pos == null) continue
    putItem(ctx, ctx.arcts[kind], pos)
    return
  }
}

const BAG_KINDS = ['item.velvet-pouch', 'item.scroll-holder', 'item.potion-bandolier', 'item.magical-holster']

// 第 2 层如果随机掉落和宝箱里都还没有背包，就补一个，别让背包系统整局见不到。
const ensureBagSupply = ctx => {
  if (BAG_KINDS.some((kind) => floorHas(ctx, kind))) return
  const rng = ctx.stream('original:supply:bag')
  const kind = rng.oneOf(BAG_KINDS)
  ensureSupply(ctx, kind, { force: true })
}

function pickBossCell(ctx, rng) {
  const map = ctx.map
  const x = ctx.entrance % ctx.width
  const y = Math.floor(ctx.entrance / ctx.width)
  const rooms = ctx.rooms.filter((room, index) => index > 0 && room.type !== 'shop' && room.type !== 'secret')
  const sorted = [...rooms].sort((a, b) => {
    const da = Math.abs(a.x + a.w / 2 - x) + Math.abs(a.y + a.h / 2 - y)
    const db = Math.abs(b.x + b.w / 2 - x) + Math.abs(b.y + b.h / 2 - y)
    return db - da
  })
  for (const room of sorted) {
    const cells = freeCells(ctx, room)
    const pos = take(rng, cells)
    if (pos != null) return pos
  }
  return null
}

function placeShop(ctx, arcts, rng) {
  const room = ctx.rooms.find(r => r.type === 'shop')
  let pos = null
  if (room) pos = take(rng, freeCells(ctx, room))
  if (pos == null) {
    for (const candidate of ctx.rooms) {
      if (candidate.type === 'shop') continue
      pos = take(rng, freeCells(ctx, candidate))
      if (pos != null) break
    }
  }
  if (pos == null) return null
  const arct = arcts['npc.shopkeeper']
  if (!arct) return null
  const merchant = createChar(ctx.world, arct, {
    goods: makeShopGoods(arcts, ctx.depth, rng),
    shopDepth: ctx.depth
  })
  return placeEntity(ctx.world, merchant, pos) ? merchant : null
}

function placeRandomMobs(ctx, arcts, rng, depth) {
  const entries = poolAt(depth)
  if (!entries.length) return
  let budget = mobCountAt(depth)
  const rooms = [...ctx.rooms].filter((room, index) => index > 0 && room.type !== 'shop' && room.type !== 'secret')
  // 优先每间房一只；房间不够时再放第二只，但不放在入口房。
  for (let pass = 0; pass < 2 && budget > 0; pass++) {
    const shuffled = [...rooms]
    rng.shuffle(shuffled)
    for (const room of shuffled) {
      if (budget <= 0) break
      const cells = freeCells(ctx, room)
      const pos = take(rng, cells)
      if (pos == null) continue
      const entry = weightedPick(rng, entries)
      if (!entry) break
      const mob = putMob(ctx, entry.kind, pos)
      if (mob) budget--
    }
  }
}

const populate = (arcts) => (ctx) => {
  ctx.arcts = arcts
  const depth = ctx.depth
  const rng = ctx.stream('original:populate')
  const wandRng = ctx.stream('original:chest-wands')
  const bossKind = BOSS_FLOORS[depth]

  if (bossKind) {
    const pos = pickBossCell(ctx, rng)
    const arct = arcts[bossKind]
    if (pos != null && arct) {
      const boss = createChar(ctx.world, arct, { depthSpawned: depth })
      if (placeEntity(ctx.world, boss, pos)) ctx.world.sealed = true
    }
  } else {
    if (depth === 6) placeShop(ctx, arcts, ctx.stream('original:shop'))
    placeRandomMobs(ctx, arcts, rng, depth)

    const traps = TRAPS.filter(entry => depth >= entry.minDepth)
    const plants = PLANTS.filter(entry => depth >= entry.minDepth)
    for (let index = 0; index < ctx.rooms.length; index++) {
      const room = ctx.rooms[index]
      if (index === 0 || room.type === 'secret' || room.type === 'shop') continue
      const exitRoom = ctx.exit % ctx.width >= room.x && ctx.exit % ctx.width < room.x + room.w
        && Math.floor(ctx.exit / ctx.width) >= room.y && Math.floor(ctx.exit / ctx.width) < room.y + room.h
      const cells = freeCells(ctx, room)

      if (!exitRoom && depth >= 3 && traps.length && rng.chance(0.12)) {
        const pos = take(rng, cells)
        if (pos != null) putItem(ctx, arcts[rng.oneOf(traps).kind], pos)
      }
      if (depth >= 2 && plants.length && rng.chance(0.14)) {
        const pos = take(rng, cells)
        if (pos != null) createPlant(ctx.world, arcts[rng.oneOf(plants).kind], pos)
      }
      if (rng.chance(0.42)) {
        const pos = take(rng, cells)
        if (pos != null) {
          const heap = createHeap(ctx.world, arcts['heap.chest'], pos)
          const kind = drawLoot(ctx.world, LOOT, { level: depth })
          if (kind) dropIntoHeap(ctx.world, arcts, heap, createItem(ctx.world, arcts[kind], {}))
          if (wandRng.chance(0.2)) {
            const wand = wandRng.oneOf(['item.fireblast-wand', 'item.frost-wand', 'item.lightning-wand', 'item.warding-wand', 'item.magic-missile-wand', 'item.slowness-wand', 'item.disintegration-wand', 'item.corrosion-wand', 'item.prismatic-wand', 'item.blast-wave-wand', 'item.regrowth-wand'])
            dropIntoHeap(ctx.world, arcts, heap, createItem(ctx.world, arcts[wand], {}))
          }
        }
      }
      if (rng.chance(0.5)) {
        const pos = take(rng, cells)
        const kind = drawLoot(ctx.world, LOOT, { level: depth })
        if (pos != null && kind) putItem(ctx, arcts[kind], pos)
      }
    }
  }

  // 每层保底一瓶治疗药水和一份口粮；首层再给短剑。
  ensureSupply(ctx, 'item.potion', { force: true })
  ensureSupply(ctx, 'item.ration', { force: true })
  if (depth >= 4) ensureSupply(ctx, 'item.potion', { force: true })
  if (depth >= 7) ensureSupply(ctx, 'item.potion', { force: true })
  if (bossKind) {
    ensureSupply(ctx, 'item.potion', { force: true })
    ensureSupply(ctx, 'item.ration', { force: true })
  }
  if (depth === 1) ensureSupply(ctx, 'item.sword')
  if (depth === 2) ensureBagSupply(ctx)
}

// 按最终走廊扫描所有房间外沿，包括走廊途中接入的房间。
const checkDoors = ({ map, rooms }) => {
  const { grid, width } = map
  const inside = new Uint8Array(grid.length)
  for (const { x, y, w, h } of rooms) {
    for (let row = y; row < y + h; row++) inside.fill(1, row * width + x, row * width + x + w)
  }
  const fits = (pos, step, side) => grid[pos - side] === T.WALL && grid[pos + side] === T.WALL
    && (inside[pos - step] || inside[pos + step])
    && passable(map, pos - step) && passable(map, pos + step)
    && grid[pos - step] !== T.DOOR
  grid.forEach((tile, pos) => {
    if (tile === T.DOOR) grid[pos] = T.EMPTY
    else if (tile !== T.EMPTY) return
    const x = pos % width
    if (inside[pos] || x === 0 || x === width - 1) return
    if (fits(pos, 1, width) || fits(pos, width, 1)) grid[pos] = T.DOOR
  })
}

const buildSteps = (world, arcts) => {
  const depth = world.depth ?? 1
  const boss = !!BOSS_FLOORS[depth]
  const steps = [{ room: 'standard', count: boss ? 4 : (depth === 6 ? 2 : 3) }]
  for (const room of extraRooms(depth)) steps.push({ room, count: 1 })
  if (depth === 6) steps.push({ room: 'shop', count: 1 })
  if (!boss) steps.push({ room: 'secret', count: 1 })
  steps.push({ layout: 'rooms', entrance: 0, exit: exitRoom, order: 'mst' })
  if (!boss) {
    steps.push({ decorate: 'patch', tile: 'WATER', rooms: '1..', seeds: 3, size: 8 })
    steps.push({ decorate: 'patch', tile: 'TALL_GRASS', rooms: '1..', seeds: 3, size: 5 })
    steps.push({ decorate: 'patch', tile: 'GRASS', rooms: '1..', seeds: 3, size: 5 })
  }
  steps.push({ fn: checkDoors, name: '检查门位' }, { fn: populate(arcts), name: '布置怪物、陷阱与补给' })
  return steps
}

export const makeRegions = (arcts) => [{
  id: 'original-dungeon',
  material: world => (world?.depth ?? 1) <= 5 ? 'original.sewers' : 'original.prison',
  weight: 1,
  size: (world) => BOSS_FLOORS[world?.depth] ? { width: 43, height: 29 } : { width: 45, height: 31 },
  steps: (world) => buildSteps(world, arcts)
}]

export const roomsForDepth = extraRooms
