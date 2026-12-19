// 玩家命令先准备意图，再交调度器执行。工具与内容命令保留即时调用。
import { STOP } from '../../lib/pipeline.js'
import { FORFEIT } from '../runtime/action.js'
import { REASON } from '../api/command.js'
import { $hero } from '../world/ref.js'
import { observe } from '../world/map/vision.js'
import { isFunction, isString } from '../../lib/type.js'
import { TOOL_HANDLERS } from './tools.js'

// turnUntil(runtime, actorId, options): TurnResult
// 推进调度到指定 actor 成为当前 actor；options.stop 可以额外要求 actor 就绪。
// 英雄的调用方传 stop: 等 pendingIntent 被消费。
export async function turnUntil(runtime, actorId, options = {}) {
  const { world, scheduler } = runtime
  if (!world || !scheduler) return { cost: 0, gameOver: false, win: false }
  const before = scheduler.now
  const result = await scheduler.until(actorId, options)
  observe(world)
  return {
    cost: scheduler.now - before,
    gameOver: !!world.gameOver,
    win: !!world.win,
    result
  }
}

// turn(runtime, actorId?): TurnResult
// 默认推到英雄；英雄要等 world.pendingIntent 被消费。
export async function turn(runtime, actorId = null) {
  const { world } = runtime
  const id = actorId ?? world?.heroId ?? null
  const isHero = id != null && id === world?.heroId
  const result = await turnUntil(runtime, id, {
    stop: isHero ? () => world.pendingIntent == null : null
  })
  return { cost: result.cost, gameOver: result.gameOver, win: result.win }
}

// 轮到英雄时按裁决后的意图重新查表，允许撞人或状态改变动作。
export const performIntent = (world, actor, intent) => {
  // 旧版英雄钩子直接按 (actor, intent, world) 转发。
  if (intent?.runtime?.systems && !world?.runtime?.systems) [world, actor, intent] = [intent, world, actor]
  const system = world.runtime.systems.playerCommands.get(intent?.type)
  if (!system) return false
  return system.perform(actor, intent, world)
}

const reject = (reason = REASON.INVALID_ACTION) => ({ status: 'rejected', reason })

// command(runtime, input): Promise<CommandResult>
export async function command(runtime, { type, ...payload } = {}) {
  const world = runtime?.world
  if (!world || world.gameOver || world.win) return reject(REASON.GAME_ENDED)
  if (!isString(type)) return reject(REASON.UNKNOWN_COMMAND)

  const { playerCommands } = runtime.systems
  const system = playerCommands.get(type)
  if (system) {
    const actor = $hero(world)
    if (!actor) return reject()
    // 命令步骤可以 return ctx.reject(reason, { spendTurn: true }) 罚掉一次行动。
    const ctx = {
      actions: runtime.actions, queries: runtime.queries, ui: runtime.ui,
      runtime, world, endRun: runtime.endRun, actor, payload, intent: { type, ...payload },
      reject(reason, { spendTurn = false } = {}) {
        ctx.reason = reason
        ctx.spendTurn = spendTurn
        return STOP
      }
    }
    const stopped = await system.prepare(type, ctx)
    if (world.ending) return { status: 'completed', reason: null, result: ctx.intent }
    if (stopped) {
      const rejection = reject(ctx.reason)
      if (ctx.spendTurn) {
        world.pendingIntent = FORFEIT
        rejection.turn = await turn(runtime)
      }
      return rejection
    }
    if (!playerCommands.has(ctx.intent?.type)) return reject()
    world.pendingIntent = ctx.intent
    const advanced = await turn(runtime)
    return { status: 'completed', reason: null, result: ctx.intent, turn: advanced }
  }

  const commands = runtime.content?.commands
  const handler = Object.hasOwn(TOOL_HANDLERS, type) ? TOOL_HANDLERS[type]
    : commands && Object.hasOwn(commands, type) ? commands[type] : null
  if (!isFunction(handler)) return reject(REASON.UNKNOWN_COMMAND)
  const result = await handler(runtime, payload)
  if (result === false) return reject()
  if (typeof result === 'string') return reject(result)
  return { status: 'completed', reason: null, result: result ?? null }
}
