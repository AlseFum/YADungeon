// 页面内调试器：只读快照、内容目录，以及把调试操作转成 runtime.command。
// 世界仍然只经过命令层修改，面板不直接写 world。
import { T, cellAt, neighbours, passable, xOf, yOf } from '../../engine/api/query.js'
import { getRuntime, game, heroOf } from './state.js'
import { saveNow } from './save.js'
import { pruneQuickSlots } from './quick-slots.js'
import { checkEnd } from './run.js'

// debugSnapshot(): 当前局的可读快照；没开局返回 null。
export function debugSnapshot() {
  const runtime = getRuntime()
  const world = game.world
  const hero = heroOf(world)
  const map = world?.curLevel
  if (!world || !hero || !map) return null
  const cell = cellAt(world, hero.pos)
  const entityOf = (raw) => (raw == null ? null : (typeof raw === 'object' ? raw : world.entities?.[raw]))
  const groundOf = (raw) => (raw == null ? null : (typeof raw === 'object' ? raw : world.items?.[raw]))
  const cellEntity = entityOf(cell?.entity)
  const cellGround = groundOf(cell?.ground)
  return {
    seed: world.rng?.seed ?? null,
    depth: world.depth ?? 1,
    branch: world.branch ?? 0,
    now: runtime?.scheduler?.now ?? world.now ?? 0,
    x: xOf(map, hero.pos),
    y: yOf(map, hero.pos),
    pos: hero.pos,
    hp: hero.hp,
    maxHp: hero.maxHp,
    tile: cell?.tile ?? null,
    tileName: Object.entries(T).find(([, code]) => code === cell?.tile)?.[0] ?? null,
    cellEntity: cellEntity?.kind ?? null,
    cellGround: cellGround?.kind ?? null,
    entities: Object.keys(world.entities ?? {}).length,
    items: Object.keys(world.items ?? {}).length,
    ground: Object.keys(map.ground ?? {}).length,
    plants: Object.keys(map.plants ?? {}).length,
    rooms: (map.rooms ?? []).length,
    roomTypes: (map.rooms ?? []).map((room) => room.type),
    packs: runtime?.content?.packs ?? [],
    statuses: (hero.statuses ?? [])
      .map((id) => world.entities?.[id])
      .filter(Boolean)
      .map((status) => status.display?.name ?? status.kind)
  }
}

// debugCatalog(category): [{ kind, name }] —— 按 arct 类别列可生成的 kind。
export function debugCatalog(category) {
  const runtime = getRuntime()
  const arcts = runtime?.content?.arcts
  if (!arcts) return []
  return arcts.entries()
    .filter(([kind, arct]) => arct?.category === category && !(category === 'char' && kind === 'hero'))
    .map(([kind, arct]) => ({ kind, name: arct.display?.name ?? kind }))
    .sort((a, b) => a.kind.localeCompare(b.kind))
}

// debugTerrainNames(): [{ name, code }] —— 当前内容里全部地形名。
export function debugTerrainNames() {
  return Object.entries(T).map(([name, code]) => ({ name, code }))
}

// debugRooms(): 当前层房间清单，给调试器定位内容房型。
export function debugRooms() {
  const map = game.world?.curLevel
  if (!map) return []
  return (map.rooms ?? []).map((room, index) => ({
    index, type: room.type, x: room.x, y: room.y, w: room.w, h: room.h
  }))
}

// debugGoRoom(index): 把英雄传送到该房间里一个没被占用的落脚点。
export function debugGoRoom(index) {
  const world = game.world
  const map = world?.curLevel
  const room = map?.rooms?.[index]
  const hero = heroOf(world)
  if (!map || !room || !hero) return Promise.resolve({ status: 'rejected', reason: '没有这个房间' })
  const cells = []
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      const pos = y * map.width + x
      if (!passable(map, pos) || map.entities[pos] || map.plants?.[pos] || map.heaps?.[pos] || map.ground?.[pos]) continue
      cells.push(pos)
    }
  }
  if (!cells.length) return Promise.resolve({ status: 'rejected', reason: '房间里没有落脚点' })
  const pos = cells[Math.floor(cells.length / 2)]
  return debugExecute({ type: 'teleport', id: hero.id, x: pos % map.width, y: Math.floor(pos / map.width) })
}

// debugExecute(input): Promise<CommandResult|null> —— 调试面板的原始命令入口。
// 和 act 的区别：不吞异常，也不拦 select；工具命令的错误会原样抛给面板显示。
let debugBusy = false
export async function debugExecute(input) {
  const runtime = getRuntime()
  if (!runtime?.world || game.end) return null
  if (game.busy || debugBusy) return { status: 'rejected', reason: '上一个操作还没结束' }
  debugBusy = true
  try {
    const result = await runtime.command(input)
    game.rev += 1
    pruneQuickSlots()
    checkEnd()
    if (result?.status === 'completed' || result?.turn) saveNow()
    return result
  } finally {
    debugBusy = false
  }
}

const debugFreeNear = () => {
  const world = game.world
  const hero = heroOf(world)
  const map = world?.curLevel
  if (!hero || !map) return null
  return neighbours(map, hero.pos, true).find((pos) =>
    passable(map, pos)
    && !map.entities[pos]
    && !map.plants?.[pos]
    && !map.heaps?.[pos]
    && !map.ground?.[pos]) ?? null
}

// debugSpawnNearby(kind): 在英雄身边第一个空格生成。
export function debugSpawnNearby(kind) {
  const pos = debugFreeNear()
  if (pos == null) return Promise.resolve({ status: 'rejected', reason: '身边没有空格' })
  return debugExecute({ type: 'spawn', kind, pos })
}

export function debugGiveItem(kind, quantity = 1) {
  return debugExecute({ type: 'give', kind, quantity })
}

export function debugTeleport(x, y) {
  const hero = heroOf()
  if (!hero) return Promise.resolve(null)
  return debugExecute({ type: 'teleport', id: hero.id, x, y })
}

export function debugApplyStatus(kind) {
  return debugExecute({ type: 'buff', kind })
}

export function debugSetTerrain(tile, x, y) {
  return debugExecute({ type: 'terrain', op: 'set', tile, x, y })
}

export function debugTravel(dir) {
  return debugExecute({ type: 'travel', dir })
}

export function debugHeal() {
  return debugExecute({ type: 'heal' })
}

export function debugGold(amount) {
  return debugExecute({ type: 'gold', amount })
}

export function debugClearMobs() {
  return debugExecute({ type: 'clear', what: 'mobs' })
}

export function debugClearStatus() {
  return debugExecute({ type: 'clearstatus' })
}

export function debugReveal() {
  return debugExecute({ type: 'reveal' })
}
