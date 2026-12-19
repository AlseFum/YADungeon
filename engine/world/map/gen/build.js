// 运行中枢：解释 steps —— 顺序校验、成型、按名分派。
// 阶段职责：room（声明清单）→ layout（坐标）→ fill（paint + specials + ports + 房内内容）
// → link（按连接口连走廊 + 放门，内部阶段）→ decorate（关卡级/跨房 pass）。fn 任意。
import { LAYOUTS, DECORATES, ROOMS, lookup } from './registry.js'
import { isFunction } from '../../../../lib/type.js'
import { markRoom, normalizePort } from './geom.js'
import { linkRooms } from './layouts/_shared.js'
import { T } from '../terrain.js'

/* 类型：
  buildMap(ctx: GenerationCtx, steps: Step[]): void
  validateSteps(steps?: Step[] | null): void
  randomSteps(rng: Rng): Step[]
  Step = { room?: string, layout?: string, decorate?: string, fn?: StepFn, ...其余参数透传 }
  StepFn = ((ctx: GenerationCtx) => void) | { run: (ctx: GenerationCtx) => void }
*/

const ORDER = ['room', 'layout', 'decorate']
const KEYS = [...ORDER, 'fn']

function categoryOf(step) {
  const keys = KEYS.filter((key) => step?.[key] !== undefined)
  if (keys.length !== 1) throw Error(`step 必须恰好有一个类别键（${KEYS.join('/')}）：${JSON.stringify(step)}`)
  return keys[0]
}

function dispatch(ctx, key, step) {
  if (key === 'room') return lookup(ROOMS, '房间类型', step.room).handler(ctx, step)
  if (key === 'layout') return lookup(LAYOUTS, 'layout', step.layout)(ctx, step)
  if (key === 'decorate') return lookup(DECORATES, 'decorate', step.decorate)(ctx, step)
  const run = isFunction(step.fn) ? step.fn : step.fn?.run
  if (!isFunction(run)) throw Error('fn step 需要一个函数')
  return run(ctx)
}

// 房间自身声明的填充：把房间 def 或 spec 的 fill（一串 decorate / fn step）只作用于该房间。
// 期间 ctx.rooms 收窄成 [room]（选择器默认命中它），ctx.stream 追加房间标记，各房间随机隔离。
function applyFill(ctx, room, steps) {
  const rooms = ctx.rooms
  const stream = ctx.stream
  ctx.rooms = [room]
  ctx.stream = (name) => stream(`fill:${room.type}:${room.x}:${room.y}:${name}`)
  try {
    for (const raw of steps) {
      const step = isFunction(raw) ? { fn: raw } : raw
      const key = categoryOf(step)
      if (key === 'room' || key === 'layout') throw Error(`fill 只能含 decorate / fn step：${JSON.stringify(step)}`)
      dispatch(ctx, key, step)
      ctx.trace?.record(ctx, 'fill', step, rooms, room)
    }
  } finally {
    ctx.rooms = rooms
    ctx.stream = stream
  }
}

// 汇总房间连接口：spec.ports + def.ports + 房型登记的 prefabPorts，按 pos 去重。
function collectPorts(ctx, room, def) {
  const out = []
  const add = (raw) => {
    if (raw == null) return
    const value = isFunction(raw) ? raw(ctx, room) : raw
    for (const entry of Array.isArray(value) ? value : [value]) {
      const port = normalizePort(ctx.map, room, entry)
      if (port) out.push(port)
    }
  }
  add(room.spec?.ports)
  add(def?.ports)
  for (const cell of room.prefabPorts ?? []) add(cell)
  const seen = new Set()
  return out.filter((port) => (seen.has(port.pos) ? false : (seen.add(port.pos), true)))
}

// fill-shape：逐房按类型 `paint` 内部、生成连接口、登记 specials（先成型）。
function fillRoomsShape(ctx) {
  ctx.map.specials = []
  for (let index = 0; index < ctx.rooms.length; index++) {
    const room = ctx.rooms[index]
    const def = lookup(ROOMS, '房间类型', room.type)
    // index/state 是房间运行时的事实：进入、清空、一次性奖励都靠它们存档。
    room.index = index
    room.state ??= {}
    def.paint?.(ctx, room)
    room.ports = collectPorts(ctx, room, def)
    if (def.special) {
      const meta = { x: room.x, y: room.y, w: room.w, h: room.h, kind: def.special.kind, hidden: !!def.special.hidden, locked: !!def.special.locked, entered: false }
      ctx.map.specials.push(meta)
      room.special = meta
    }
  }
}

// fill-content：逐房跑自己的 `fill`（内容）。放在 markers 之后，内容会避开楼梯。
function fillRoomsContent(ctx) {
  for (const room of ctx.rooms) {
    const def = lookup(ROOMS, '房间类型', room.type)
    const fill = room.spec?.fill ?? def.fill
    if (fill != null) applyFill(ctx, room, Array.isArray(fill) ? fill : [fill])
  }
}

// 纯校验（不碰注册表 / ctx）：只有 room / layout / decorate 参与排序，三者严格递增，
// layout 唯一；fn 是逃生舱，不受顺序约束、可插在任意位置（含开头/结尾），也不参与
// “必须有 layout”的判断——只要出现非 fn 步就必有 layout。
// validateSteps(steps?: Step[] | null): void
export function validateSteps(steps) {
  let rank = -1
  let laidOut = false
  let sawNonFn = false
  for (const raw of steps ?? []) {
    const step = isFunction(raw) ? { fn: raw } : raw
    const key = categoryOf(step)
    if (key === 'fn') continue
    const next = ORDER.indexOf(key)
    if (next < rank) throw Error(`step 顺序错误：${key} 不能出现在 ${ORDER[rank]} 之后`)
    if (key === 'layout') {
      if (laidOut) throw Error('layout 必须唯一')
      laidOut = true
    }
    sawNonFn = true
    rank = next
  }
  if (sawNonFn && !laidOut) throw Error('缺少 layout step')
}

// 出入口：结构性事实，layout 成型（fill-shape）后确定（args.entrance / args.exit 指定房间索引，
// 默认首间 / 末间）。此时地图结构已在，能避开 chasm 环之类的围死区域；早于内容与连接。
function resolveMarkers(ctx, args) {
  if (!ctx.rooms?.length) return
  ctx.entrance = markRoom(ctx, args.entrance ?? 0, T.ENTRANCE)
  const exit = isFunction(args.exit) ? args.exit(ctx) : args.exit
  ctx.exit = markRoom(ctx, exit ?? -1, T.EXIT)
}

// 顺序执行 steps：先 validateSteps 整体校验（失败在任何副作用之前），再逐条 dispatch。
// layout 之后：fill-shape（paint/ports/specials）→ 定出入口（基于成型后的地图）→
// fill-content（房内内容）→ link（连接+门）。
// buildMap(ctx: GenerationCtx, steps: Step[]): void
export function buildMap(ctx, steps) {
  validateSteps(steps)
  for (const raw of steps ?? []) {
    const step = isFunction(raw) ? { fn: raw } : raw
    const key = categoryOf(step)
    if (key === 'layout') ctx.trace?.record(ctx, 'rooms', step)
    dispatch(ctx, key, step)
    if (key === 'layout') {
      ctx.trace?.record(ctx, 'layout', step)
      fillRoomsShape(ctx)
      ctx.trace?.record(ctx, 'paint', step)
      resolveMarkers(ctx, step)
      ctx.trace?.record(ctx, 'markers', step)
      fillRoomsContent(ctx)
      linkRooms(ctx, step)
      ctx.trace?.record(ctx, 'link', step)
    } else if (key !== 'room') {
      ctx.trace?.record(ctx, key, step)
    }
  }
}

// 随机拼一套 steps，供调试用。只拼结构型 step，内容型 pass 由内容层自己注册。
// randomSteps(rng: Rng): Step[]
export function randomSteps(rng) {
  const steps = [{ room: 'standard', count: rng.intRange(3, 6) }]
  if (rng.chance(0.5)) steps.push({ room: 'cave', count: 1, size: 'large' })
  if (rng.chance(0.35)) steps.push({ room: 'maze', count: 1 })
  if (rng.chance(0.5)) steps.push({ room: 'secret', count: 1 })
  if (rng.chance(0.5)) steps.push({ room: 'locked', count: 1 })
  if (rng.chance(0.5)) steps.push({ layout: 'graph', method: rng.oneOf(['loop', 'figure8', 'grid', 'branches', 'line']), entrance: 0, exit: -1 })
  else steps.push({ layout: 'rooms', entrance: 0, exit: -1 })
  const tiles = ['WATER', 'GRASS', 'SAND', 'RUBBLE', 'ICE']
  const patches = rng.intRange(0, 3)
  for (let i = 0; i < patches; i++) steps.push({ decorate: 'patch', tile: rng.oneOf(tiles), seeds: rng.intRange(1, 3), size: rng.intRange(4, 9), rooms: '1..' })
  if (rng.chance(0.6)) steps.push({ decorate: 'pillars', spacing: rng.intRange(3, 5), chance: rng.float() * 0.4 + 0.3, rooms: '1..' })
  return steps
}
