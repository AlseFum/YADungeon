import { emit } from '../../lib/pipeline.js'
import { defineSystem } from '../runtime/system.js'
import { $hero } from '../world/ref.js'

// 从第一个监听器起阻止重入；取消或异常不会把临时标记留在世界或快照上。
const endingWorlds = new WeakSet()
const once = (world, execute) => {
  if (!world || world.ending || world.gameOver || world.win || endingWorlds.has(world)) return false
  endingWorlds.add(world)
  try {
    return execute()
  } finally {
    endingWorlds.delete(world)
  }
}

const resolve = ctx => {
  const { id, runtime, world } = ctx
  const definition = runtime.content.endings?.[id]
  if (!definition) throw new Error(`unknown ending ${id}`)
  const { name, description, outcome, ui } = definition
  ctx.definition = definition
  ctx.hero = $hero(world)
  ctx.ending = { id, name, description, outcome, data: {}, extras: {}, manifest: [...runtime.content.packs], ui }
}

const collect = ctx => {
  const { ending, definition, runtime } = ctx
  ending.data = definition.collect?.(ctx) ?? {}
  for (const collector of Object.values(runtime.content.endingCollectors ?? {})) {
    ending.extras[collector.id] = collector.collect(ctx) ?? {}
  }
}

// 提交前按存档格式复制，隔离世界、声明表和结算数据。收集器必须同步返回 JSON 数据。
const finalize = ctx => {
  const { world, runtime } = ctx
  const ending = JSON.parse(JSON.stringify(ctx.ending, (key, value) => {
    if (typeof value?.then === 'function' || typeof value === 'function' || typeof value === 'symbol') {
      throw new TypeError(`${ctx.id}.${key}: expected synchronous JSON data`)
    }
    return value
  }))
  ctx.ending = world.ending = ending
  world.win = ending.outcome === 'win'
  world.gameOver = !world.win
  world.pendingIntent = null
  ctx.result = true
  if (world.win) emit(runtime.bus, 'run:win', ctx)
  emit(runtime.bus, 'run:ended', ctx)
  runtime.app?.ended?.(ending)
}

export default defineSystem({
  name: 'ending',
  fields: ['ending', 'win'],
  batches: { ending: once },
  actions: {
    ending: [
      ['ending:check'], ['ending:resolve', resolve], ['ending:collect', collect],
      ['ending:finalize', finalize], ['ending:finish']
    ]
  }
})
