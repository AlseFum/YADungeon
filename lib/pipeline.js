/*
  极简事件点 + 管线：有序听众、一份共享 ctx、两个控制信号。零依赖、零业务词汇。

    bus = createBus()               一张 Map: point -> [{ fn, order, name, pack }]
    on(bus, point, fn, meta)        登记听众；meta.order 决定同一段内的先后
    emit(bus, point, ctx, tap?)     跑完这个点，返回信号或 null
    run(bus, stages, ctx, tap?)     同步执行；异步路线用 runAsync，逐个等待听众

  契约三条：
    1. 数据只走 ctx。听众的返回值不是数据通道 —— 返回非信号的值一律忽略。
    2. 信号只有两个：STOP（停）、GOTO(stage)（跳到某阶段）。都是临时值，绝不写进 ctx。
    3. emit 遇到没人监听的点直接返回 null，调用点不必判断。

  机制层的两个安全限制（与业务无关，只防空转与爆栈）：
    - run 重入有深度上限，超了抛错。
    - GOTO 只能向前；原地或向后跳抛错，避免同步死循环。

  bus 是普通 Map：整体撤掉一个点的监听用 bus.delete(point)；不提供单条 off。

  ---- 用法示例 ------------------------------------------------------------

  // 1) 一个点，两个听众：order 小的先跑，同 order 按登记顺序
  const bus = createBus()
  on(bus, 'order:check', (ctx) => say('校验', ctx.item), { order: 10 })
  on(bus, 'order:check', (ctx) => say('先跑这个'), { order: -100 })
  emit(bus, 'order:check', { item: '拿铁' })
  // 先跑这个 / 校验 拿铁

  // 2) 叫停：return STOP，这个点上后面的听众不再执行
  on(bus, 'order:check', (ctx) => {
    if (!ctx.paid) { ctx.reason = 'unpaid'; return STOP }
  })

  // 3) 管线：stages 是点名数组，数据全走同一个 ctx
  const STAGES = ['order:check', 'order:discount', 'order:pay']
  on(bus, 'order:discount', (ctx) => { if (ctx.vip) ctx.price *= 0.8 })
  on(bus, 'order:pay', (ctx) => say('收款', ctx.price))
  const ctx = { item: '拿铁', price: 30, vip: true, paid: true }
  const out = run(bus, STAGES, ctx)      // out === null（没有信号）
  // 收款 24        ctx.price === 24

  // 4) 跳过阶段：GOTO 只能向前，跳到不在 stages 里的名字会抛错
  on(bus, 'order:check', (ctx) => (ctx.paid ? GOTO('order:pay') : undefined))

  // 5) 记 history：tap 在每条听众跑完后调用；不传就零成本
  const trace = []
  run(bus, STAGES, ctx, (listener, point, _ctx, signal) => {
    trace.push({ point, who: listener.name, pack: listener.pack, signal: signal ?? null })
  })

  // 6) 没人监听的点 = 空操作，不用事先判断；整点撤销用 bus.delete
  emit(bus, 'order:refund', ctx)         // null
  bus.delete('order:check')

  // 7) 引擎自己也是听众：把"必做"那步注册在 order 0，和 mod 的监听器混排
  on(bus, 'order:pay', (ctx) => { ctx.receipt = true }, { order: 0, name: 'engine', pack: 'core' })

  // 三条落地约定：
  //   · 数据只走 ctx；返回值只认 STOP / GOTO(...)，其它一律忽略
  //   · 信号是临时值，不要写进 ctx，更不要进存档
  //   · 点内顺序只由 order 决定；跨点顺序只由 stages 数组决定，两者互不干涉
*/

import { isFunction, isNonEmptyString, isNumber } from './type.js'

// 停：无载荷，所以符号本身就是信号。`return STOP`
export const STOP = Symbol('STOP')

// 跳：有载荷（阶段名），所以是工厂，产出 { [GOTO_KEY]: stage }。`return GOTO('kill')`
const GOTO_KEY = Symbol('GOTO')
export const GOTO = (stage) => {
  if (!isNonEmptyString(stage)) throw new TypeError('GOTO requires a stage name')
  return Object.freeze({ [GOTO_KEY]: stage })
}

export const createBus = () => new Map()

// 登记顺序不是执行顺序 —— order 才是；同 order 保持登记顺序（Array#sort 稳定）。
// name / pack 只用于报错与 trace，不参与任何判断。
export function on(bus, point, fn, { order = 0, name = null, pack = null } = {}) {
  if (!isNonEmptyString(point)) throw new TypeError('point must be a non-empty string')
  if (!isFunction(fn)) throw new TypeError(`${point}: listener must be a function`)
  if (!isNumber(order) || !Number.isFinite(order)) throw new TypeError(`${point}: order must be a finite number`)
  let list = bus.get(point)
  if (!list) bus.set(point, (list = []))
  // 匿名箭头函数的 fn.name 是空串，不能只靠 ?? 兜底
  const listener = { fn, order, name: name ?? (fn.name || '?'), pack }
  list.push(listener)
  list.sort((a, b) => a.order - b.order)
  return listener
}

// 返回 { stop: point } / { goto: stage } / null。
// tap 在**每个听众跑完后**调用（listener, point, ctx, out），用于记录 history；
// 缺席时零成本。听众抛错则不经过 tap —— 错误本身已经够响。
export function emit(bus, point, ctx, tap = null) {
  const list = bus.get(point)
  if (!list || list.length === 0) return null
  for (const listener of list) {
    const out = listener.fn(ctx)
    if (typeof out?.then === 'function') throw new TypeError(`${point}: async listener requires runAsync`)
    tap?.(listener, point, ctx, out)
    if (out === STOP) return { stop: point }
    if (out != null && out[GOTO_KEY] != null) return { goto: out[GOTO_KEY] }
  }
  return null
}

const MAX_DEPTH = 32
let depth = 0

// stages 里写错名字 = 该点无人监听 = 静默跳过；GOTO 写错 = 抛错。
// 后者错得更贵（跳到不存在的阶段一定是有意为之），所以不让它静默。
export function run(bus, stages, ctx, tap = null) {
  if (!Array.isArray(stages)) throw new TypeError('stages must be an array of point names')
  if (depth >= MAX_DEPTH) throw new Error(`pipeline: nested deeper than ${MAX_DEPTH}`)
  depth++
  try {
    for (let i = 0; i < stages.length; i++) {
      const out = emit(bus, stages[i], ctx, tap)
      if (out?.stop != null) return out
      if (out) i = jump(stages, i, out.goto) - 1
    }
    return null
  } finally {
    depth--
  }
}

const jump = (stages, i, point) => {
  const at = stages.indexOf(point)
  if (at < 0) throw new Error(`pipeline: unknown stage "${point}"`)
  if (at <= i) throw new Error(`pipeline: GOTO must move forward ("${stages[i]}" -> "${point}")`)
  return at
}

// 异步路线仍按登记顺序逐条跑；挂起期间不占用同步 run 的重入计数。
// runAsync(bus, stages, ctx, tap?): Promise<Signal | null>
export async function runAsync(bus, stages, ctx, tap = null) {
  if (!Array.isArray(stages)) throw new TypeError('pipeline: stages must be an array')
  for (let i = 0; i < stages.length; i++) {
    const point = stages[i]
    for (const listener of bus.get(point) ?? []) {
      const out = await listener.fn(ctx)
      tap?.(listener, point, ctx, out)
      if (out === STOP) return { stop: point }
      if (out?.[GOTO_KEY] != null) {
        i = jump(stages, i, out[GOTO_KEY]) - 1
        break
      }
    }
  }
  return null
}
