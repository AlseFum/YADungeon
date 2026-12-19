import { STOP } from '../../lib/pipeline.js'
import { $statuses } from '../world/ref.js'
import { defineSystem } from './system.js'

// 只占用本次调度，不让状态把惩罚替换成可执行的动作。
export const FORFEIT = Symbol('forfeit')

// 每次调度只走一次。内容可以在执行前拦截或替换 ctx.action。
const action = defineSystem({
  name: 'action',
  asyncActions: ['handle'],
  commands: { wait: [] },
  actions: {
    wait: [['wait:rest', rest]],
    handle: [
      ['action:propose', propose],
      ['action:adjudicate', adjudicate],
      ['action:before'],
      ['action:execute', execute],
      ['action:after']
    ]
  }
})
export default action

function rest(ctx) {
  ctx.result = true
}

function propose(ctx) {
  const { char, charArct, world, intent } = ctx
  const choose = char.chooseAction ?? charArct?.chooseAction
  ctx.action = intent ?? (choose ? choose(char, world, {}) : (char.purposeAction ?? charArct?.purposeAction)?.(char, world))
  if (!ctx.action) return STOP
}

// 第一个拒绝或替换动作的状态结束裁决。此时还没有提交行动。
function adjudicate(ctx) {
  const { runtime, world, char, action } = ctx
  if (runtime) {
    for (const status of $statuses(world, char)) {
      const hook = status.on_adjudicate
      if (typeof hook !== 'function') continue
      const verdict = hook(status, world, { char, action, runtime })
      if (verdict === false) return STOP
      if (verdict && typeof verdict === 'object') {
        ctx.action = verdict
        break
      }
    }
  }
  if (ctx.intent != null) world.pendingIntent = null
}

// 调度与 doaction 共用执行入口。旧包的 doAction 参数顺序与新钩子不同。
export const performCharAction = (char, world, action, charArct = null) => {
  const perform = char.performAction ?? charArct?.performAction
  if (perform) return perform(char, world, { action })
  const legacy = char.doAction ?? charArct?.doAction
  if (!legacy) throw new Error(`${char.kind ?? '实体'} 没有 performAction`)
  return legacy.call(char, char, action, world)
}

async function execute(ctx) {
  const { char, charArct, world, action } = ctx
  ctx.result = (await performCharAction(char, world, action, charArct)) ?? null
}

// handle(charArct, char, world): Promise<boolean>
export async function handle(charArct, char, world) {
  const intent = char.kind === 'hero' ? world.pendingIntent : null
  try {
    if (intent === FORFEIT) return false
    return await action.run('handle', world, { charArct, char, actor: char, intent })
  } finally {
    // 提前 STOP 也算消费；不能误删执行中排入的新意图。
    if (intent != null && world.pendingIntent === intent) world.pendingIntent = null
  }
}
