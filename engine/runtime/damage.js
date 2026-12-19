import { STOP, createBus, on, run } from '../../lib/pipeline.js'
import { hurt, mayDie } from '../arct/char.js'
import { vfxBatch } from './vfxqueue.js'

/*
  伤害管线的纯核心。

  这里不碰 world、bus、vfx、arct；只负责：
    - 阶段表 STAGES
    - WAY / TYPE / TRUE_DAMAGE
    - 创建 / 校验 context
    - 纯的 normalize / closeIfCancelled
    - 把 context 交给通用 pipeline.run

  执行 side effect（hurt / mayDie / vfxBatch）、DAMAGE_LISTENERS 和 proc 也在本文件：
  它们是伤害阶段本身，只是需要 runtime.bus / runtime.world 作为上下文。

  阶段：
    damage:before     内容可改 amount / cancelled
    damage:normalize  记 rawAmount、校验
    damage:reduce     内容减伤 / 增伤
    damage:hit        扣血
    damage:after      命中后反应
    damage:kill       致死闸 + 死亡反应

  类型：
    STAGES: string[]
    WAY: { NORMAL, GRIM, EXECUTE, FALL }
    TYPE: { PHYSICAL, FIRE, POISON, MAGIC }
    TRUE_DAMAGE: Set<string>
    createContext(info?: DamageInfo): DamageContext
    validate(ctx: DamageContext): boolean
    normalize(ctx: DamageContext): symbol | undefined
    closeIfCancelled(ctx: DamageContext): symbol | undefined
    runDamage(bus: Map, ctx: DamageContext): any
    DAMAGE_LISTENERS: Record<string, Listener[]>
    createProcBus(): Bus
    applyDamage(world, target, amount, { source, type, weapon, way }?): DamageContext
    DamageInfo = {
      target: Char, source?: Char | null, weapon?: Item | null, amount: number,
      way?: string, type?: string, world?: World, runtime?: Runtime
    }
    DamageContext = {
      world: World | null, runtime: Runtime | null, info: DamageInfo,
      target: Char, source: Char | null, weapon: Item | null,
      amount: number, rawAmount: number, hpBefore: number, hpLoss: number,
      absorbed: number, overkill: number, killed: boolean, cancelled: boolean, reason: string | null
    }
*/

// STAGES: string[]
export const STAGES = [
  'damage:before',
  'damage:normalize',
  'damage:reduce',
  'damage:hit',
  'damage:after',
  'damage:kill'
]

// WAY: { NORMAL: 'normal', GRIM: 'grim', EXECUTE: 'execute', FALL: 'fall' }
export const WAY = {
  NORMAL: 'normal',
  GRIM: 'grim',
  EXECUTE: 'execute',
  FALL: 'fall'
}

// TYPE: { PHYSICAL: 'physical', FIRE: 'fire', POISON: 'poison', MAGIC: 'magic' }
export const TYPE = {
  PHYSICAL: 'physical',
  FIRE: 'fire',
  POISON: 'poison',
  MAGIC: 'magic'
}

// TRUE_DAMAGE: Set<string>
export const TRUE_DAMAGE = new Set([WAY.GRIM, WAY.EXECUTE, WAY.FALL])

// createContext(info?: DamageInfo): DamageContext
export function createContext(info = {}) {
  const {
    target, source = null, weapon = null, amount,
    way = WAY.NORMAL, type = TYPE.PHYSICAL,
    world = null, runtime = null
  } = info
  return {
    world,
    runtime,
    endRun: runtime?.endRun,
    actions: runtime?.actions,
    queries: runtime?.queries,
    ui: runtime?.ui,
    info: { ...info },
    target,
    source,
    weapon,
    amount,
    way,
    type,
    rawAmount: amount,
    hpBefore: target?.hp,
    hpLoss: 0,
    absorbed: 0,
    overkill: 0,
    killed: false,
    cancelled: false,
    reason: null
  }
}

// validate(ctx: DamageContext): boolean
export function validate(ctx) {
  const { target, amount } = ctx
  if (!target || !Number.isFinite(target.hp) || target.hp <= 0) {
    ctx.cancelled = true
    ctx.reason = 'invalid-target'
    return false
  }
  if (!Number.isFinite(amount) || amount < 0) {
    ctx.cancelled = true
    ctx.reason = 'invalid-amount'
    return false
  }
  return true
}

// normalize(ctx: DamageContext): symbol | undefined
export function normalize(ctx) {
  ctx.rawAmount = ctx.amount
  if (!Number.isFinite(ctx.amount) || ctx.amount < 0) {
    ctx.cancelled = true
    ctx.reason = 'invalid-amount'
    return STOP
  }
}

// closeIfCancelled(ctx: DamageContext): symbol | undefined
export function closeIfCancelled(ctx) {
  return ctx.cancelled ? STOP : undefined
}

// runDamage(bus: Map, ctx: DamageContext): any
export function runDamage(bus, ctx) {
  return run(bus, STAGES, ctx)
}

// ===== about damage logic =====
// 下面的阶段函数、监听器表和 proc 需要 runtime / world / vfx；
// 它们仍是「伤害」这件事的一部分，所以留在 damage.js，而不是散到 runtime。

const CLOSE_ORDER = 1e9

// 扣血：交给 target 自身（触发 on_hurt），非负、封顶当前 HP。
function hit(ctx) {
  const { world, target, source, amount, type } = ctx
  if (!Number.isFinite(amount) || amount < 0) {
    ctx.cancelled = true
    ctx.reason = 'invalid-amount'
    return STOP
  }
  ctx.hpLoss = hurt(world, target, amount, { source, type })
  ctx.overkill = Math.max(0, -target.hp)
}

// 致死闸：不致死就没有 kill 可言，直接停在这个点上。
function lethalGate(ctx) {
  const { runtime, target, source } = ctx
  if (target.hp > 0) return STOP
  if (!mayDie(runtime, Object.getPrototypeOf(target), target, source)) return STOP
  ctx.killed = true
}

// DAMAGE_LISTENERS: Record<string, Listener[]>
export const DAMAGE_LISTENERS = {
  'damage:before': [{ fn: closeIfCancelled, order: CLOSE_ORDER, name: 'close-if-cancelled' }],
  'damage:normalize': [
    { fn: normalize, order: 0, name: 'normalize' },
    { fn: closeIfCancelled, order: CLOSE_ORDER, name: 'close-if-cancelled' }
  ],
  'damage:reduce': [{ fn: closeIfCancelled, order: CLOSE_ORDER, name: 'close-if-cancelled' }],
  'damage:hit': [
    { fn: hit, order: 0, name: 'hit' },
    { fn: closeIfCancelled, order: CLOSE_ORDER, name: 'close-if-cancelled' }
  ],
  'damage:after': [{ fn: closeIfCancelled, order: CLOSE_ORDER, name: 'close-if-cancelled' }],
  'damage:kill': [
    { fn: lethalGate, order: -1000, name: 'lethal-gate' },
    { fn: closeIfCancelled, order: CLOSE_ORDER, name: 'close-if-cancelled' }
  ]
}

// 内建监听器装成一张新 bus。没有内容层时用它，否则 proc 管线空转（doAttack 不掉血）。
// createProcBus(): Bus
export function createProcBus() {
  const bus = createBus()
  for (const [point, listeners] of Object.entries(DAMAGE_LISTENERS)) {
    for (const listener of listeners) on(bus, point, listener.fn, { order: listener.order, name: listener.name })
  }
  return bus
}

// 内容规则只传 world。旧 proc(runtime, info) 仍可使用显式 runtime。
export const applyDamage = (world, target, amount, options = {}) =>
  resolveDamage(world, world?.runtime, { ...options, target, amount })

export const proc = (runtime, info = {}) => resolveDamage(runtime.world, runtime, info)

// 管线内部沿用当前动作绑定的 runtime，包括手动装配的世界。
export function resolveDamage(world, runtime, info) {
  const ctx = createContext({ ...info, runtime, world })
  if (!validate(ctx)) return ctx
  if (!world || !runtime?.bus) {
    ctx.cancelled = true
    ctx.reason = 'invalid-world'
    return ctx
  }
  return vfxBatch(world, () => {
    runDamage(runtime.bus, ctx)
    return ctx
  })
}
