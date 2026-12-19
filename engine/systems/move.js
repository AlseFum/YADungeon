/*
  移动：位置查询、放置、逐步移动与交互原语。
  不含调度（runX 在 arcts）；外部输入走 world.runtime，输出走 world.runtime.log。

  类型：
    entityAt(world: World, pos: Pos): Entity | null
    walkable(world: World, pos: Pos): boolean
    placeEntity(world: World, entity: Entity, pos: Pos): boolean
    moveEntity(world: World, entity: Entity, to: Pos): boolean
    move(world: World, entity: Entity, to: Pos): boolean
    async talk(world: World, entity: Entity, target: Entity): Promise<boolean>
    wander(world: World, entity: Entity): boolean
*/

import { defineSystem } from '../runtime/system.js'
import { STOP } from '../../lib/pipeline.js'
import { DIRS4, adjacent, findPath, idx, inBounds, inCells, xOf, yOf } from '../world/map/index.js'
import { T, passable, tileCode, tilePropsAt } from '../world/map/terrain.js'
import { generalRng } from '../runtime/rng.js'
import { vfxEmit, vfxBatch } from '../runtime/vfxqueue.js'
import { $id } from '../world/ref.js'
import { triggerPlantAt } from '../arct/plant.js'
import { broadcastStatus } from '../arct/status.js'

// entityAt(world: World, pos: Pos): Entity | null
export const entityAt = (world, pos) => $id(world, world.curLevel.entities[pos])

// walkable(world: World, pos: Pos): boolean
export const walkable = (world, pos) => passable(world.curLevel, pos) && !entityAt(world, pos)

const movement = defineSystem({
  name: 'move',
  asyncActions: ['talk'],
  batches: { step: vfxBatch },
  queries: { entityAt, walkable },
  commands: {
    move: [
      ['move:destination', resolveDestination],
      ['move:occupant', resolveOccupant],
      ['move:passable', checkPassable]
    ],
    talk: [['talk:target', checkTarget]]
  },
  bind: (entity, intent, world) => ({ entity, dst: intent.to, target: world.entities[intent.id] }),
  actions: {
    place: [['place:entity', place]],
    step: [['step:move', step], ['step:trigger', trigger]],
    move: [['move:approach', approach]],
    talk: [['talk:bump', bump]],
    wander: [['wander:try', tryDirections]]
  }
})
export default movement

// 目标格：payload 给 to 就用它；给 dx / dy 就按英雄当前位置算。
function destination(world, hero, { to, dx, dy } = {}) {
  const map = world.curLevel
  if (Number.isInteger(to)) return to
  if (!Number.isInteger(dx) || !Number.isInteger(dy)) return null
  const x = xOf(map, hero.pos) + dx
  const y = yOf(map, hero.pos) + dy
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return null
  return idx(map, x, y)
}

function resolveDestination(ctx) {
  const to = destination(ctx.world, ctx.actor, ctx.payload)
  if (!Number.isInteger(to) || !inCells(ctx.world.curLevel, to)) return STOP
  ctx.intent = { type: 'move', to }
}

function resolveOccupant(ctx) {
  const heap = ctx.world.curLevel.heaps?.[ctx.intent.to]
  // 旧存档里的占格堆可能只登记在 heaps。
  const occupant = entityAt(ctx.world, ctx.intent.to) ?? (heap?.occupies ? heap : null)
  if (!occupant || occupant.id === ctx.actor.id) return
  const id = occupant.id
  if (typeof occupant.on_bump === 'function') ctx.intent = { type: 'talk', id }
  else if (Number.isFinite(occupant.maxHp)) ctx.intent = { type: 'attack', id }
  else {
    return ctx.reject(`被 ${occupant.kind ?? '东西'} 挡住了`)
  }
}

function checkPassable(ctx) {
  if (ctx.intent.type === 'move' && !passable(ctx.world.curLevel, ctx.intent.to)) {
    return ctx.reject('过不去')
  }
}

function checkTarget(ctx) {
  const { id } = ctx.payload
  if (!ctx.world.entities[id]) return STOP
  ctx.intent = { type: 'talk', id }
}

// placeEntity(world: World, entity: Entity, pos: Pos): boolean
export const placeEntity = (world, entity, pos) => movement.run('place', world, { entity, pos })

function place(ctx) {
  const { world, entity, pos } = ctx
  if (!inCells(world.curLevel, pos) || !passable(world.curLevel, pos)) return
  const occupied = entityAt(world, pos)
  if (occupied && occupied.id !== entity.id) return
  if (Number.isInteger(entity.pos) && entityAt(world, entity.pos)?.id === entity.id) delete world.curLevel.entities[entity.pos]
  entity.pos = pos
  world.curLevel.entities[pos] = entity
  ctx.result = true
}

// moveEntity(world: World, entity: Entity, to: Pos): boolean
export const moveEntity = (world, entity, to) => movement.run('step', world, { entity, to })

function step(ctx) {
  const { world, entity, to } = ctx
  if (!entity || to === entity.pos || !walkable(world, to)) return STOP
  const from = ctx.from = entity.pos
  if (world.curLevel.grid[to] === T.DOOR) world.curLevel.grid[to] = T.OPEN_DOOR
  if (!placeEntity(world, entity, to)) return STOP
  // 门在最后一个角色离开后自动关上，重新挡住视线和追击；
  // 门口还有别的东西（物品堆 / 地面物品）时保持打开，别把东西夹在门里。
  if (world.curLevel.grid[from] === T.OPEN_DOOR
    && !world.curLevel.entities[from]
    && !world.curLevel.heaps?.[from]
    && !world.curLevel.ground?.[from]) {
    world.curLevel.grid[from] = T.DOOR
  }
  // 踩踏：草被谁走过就留下踩平的一格。换成哪个地形由地形的 trample 字段决定；
  // 内容新增的草种只要登记 trample，就不用改移动层。
  const trample = tilePropsAt(world.curLevel, to).trample
  if (trample) world.curLevel.grid[to] = tileCode(trample)
  vfxEmit(world, 'moved', { entityId: entity.id, from, to })
  ctx.result = true
}

function trigger({ world, entity, from, to }) {
  triggerPlantAt(world, to, entity)
  // 地面物（陷阱等）：踩上去触发 on_step，怪物同样会触发。
  // 把落点一起传过去：机关要靠它把地面槽位清掉，不必自己猜 pos。
  const groundRaw = world.curLevel.ground?.[to]
  const ground = typeof groundRaw === 'object' && groundRaw ? groundRaw : world.entities?.[groundRaw]
  ground?.on_step?.(ground, world, { actor: entity, from, to })
  // 移动事件：广播给宿主身上的所有 status（饥饿、磨损这类“走一步算一次”的效果）。
  if (world.runtime && entity.statuses?.length) broadcastStatus(world, entity, 'on_move', { from, to })
}

// 纯移动原语：朝 dst 走一步，不攻击、不触发 on_bump。邻格被占即失败；远处寻路只走空格。
// 保留管线已有的 dst 字段，避免改动外部监听器。
export const move = (world, entity, to) => movement.run('move', world, { entity, dst: to })
export const doMove = move

function approach(ctx) {
  const { world, entity, dst } = ctx
  if (entity.pos === dst) return
  if (adjacent(world.curLevel, entity.pos, dst)) {
    ctx.result = moveEntity(world, entity, dst)
    return
  }
  const path = findPath(world.curLevel, entity.pos, dst, (pos) => walkable(world, pos))
  ctx.result = !!path?.length && moveEntity(world, entity, path[0])
}

// 交互原语：触发目标实体的 on_bump（商人问候等）。没有钩子返回 false。
// 目标是移动 / 攻击 / 交谈，由 move 命令管线判定，这里只负责执行。
// on_bump 可能是异步的（例如弹窗等玩家回答），所以这里把 promise 透传出去，
// 由英雄的 performAction 等待完整交互（含选择），算作同一个回合。
// async talk(world: World, entity: Entity, target: Entity): Promise<boolean>
export const talk = (world, entity, target) => movement.run('talk', world, { entity, target })
export const doTalk = talk

async function bump(ctx) {
  const { world, entity, target } = ctx
  const hook = target?.on_bump
  if (!hook) return
  await hook(target, world, { actor: entity })
  ctx.result = true
}

// wander(world: World, entity: Entity): boolean
export const wander = (world, entity) => movement.run('wander', world, { entity })

function tryDirections(ctx) {
  const { world, entity } = ctx
  const dirs = generalRng(world).shuffle(DIRS4.slice())
  const x = xOf(world.curLevel, entity.pos)
  const y = yOf(world.curLevel, entity.pos)
  for (const [dx, dy] of dirs) {
    const nx = x + dx
    const ny = y + dy
    if (!inBounds(world.curLevel, nx, ny)) continue
    const to = idx(world.curLevel, nx, ny)
    if (moveEntity(world, entity, to)) { ctx.result = true; return }
  }
}
