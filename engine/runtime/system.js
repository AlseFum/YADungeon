import { createBus, on, run, runAsync } from '../../lib/pipeline.js'

// 每个动作只声明一次 [事件点, 默认步骤]。无默认步骤的点留给内容监听。
// 引擎步骤按 order 0 登记；结果走 ctx.result，返回值留给 STOP / GOTO。
export function defineSystem({ name, fields = [], queries = {}, commands = {}, actions = {}, bind = () => ({}), asyncActions = [], batches = {} }) {
  const routes = new Map()
  const listeners = Object.create(null)
  const local = createBus()
  const compile = (steps) => {
    const stages = []
    for (const [point, fn] of steps) {
      if (point in listeners) throw new Error(`${name}: duplicate point ${point}`)
      stages.push(point)
      listeners[point] = fn ? [{ fn }] : []
      if (fn) on(local, point, fn, { pack: 'engine' })
    }
    return stages
  }
  for (const [action, steps] of Object.entries(actions)) {
    if (!steps.length) throw new Error(`${name}.${action}: empty pipeline`)
    routes.set(action, compile(steps))
  }
  const inputs = new Map()
  for (const [type, steps] of Object.entries(commands)) {
    if (!routes.has(type)) throw new Error(`${name}: missing action ${type}`)
    inputs.set(type, compile(steps))
  }

  // 单独构造的 world（地图工具、测试）也执行相同路线，只带引擎步骤。
  const invoke = (action, world, args = {}, runner = null) => {
    const runtime = world.runtime ?? args.runtime ?? null
    runner ??= (typeof asyncActions === 'function' ? asyncActions(action, runtime) : asyncActions.includes(action)) ? runAsync : run
    const ctx = { ...args, world, runtime, endRun: runtime?.endRun, actions: runtime?.actions, queries: runtime?.queries, ui: runtime?.ui, result: false }
    const execute = () => {
      const out = runner(runtime?.bus ?? local, routes.get(action), ctx)
      return runner === runAsync ? out.then(() => ctx.result) : ctx.result
    }
    return batches[action] ? batches[action](world, execute) : execute()
  }
  return {
    name, fields, queries, commands, actions, listeners,
    // 命令只准备意图。空路线保留输入，STOP 拒绝，ctx.reason 可携带原因。
    prepare: (type, ctx) => runAsync(ctx.runtime.bus, inputs.get(type), ctx),
    // 目标引用要在执行时解析。需要同步特效批次的系统在批次内同步跑完整路线。
    perform(actor, intent, world) {
      const args = { actor, intent, ...bind(actor, intent, world) }
      return invoke(intent.type, world, args, batches[intent.type] ? run : runAsync)
    },
    run: invoke
  }
}

// 绑定会话，调用时才取当前世界，换局和读档后已有的方法引用仍然有效。
export function bindSystems(runtime, systems) {
  const actions = Object.create(null)
  const queries = Object.create(null)
  for (const system of systems) {
    const { name } = system
    if (name in actions) throw new Error(`duplicate system ${name}`)
    actions[name] = Object.create(null)
    queries[name] = Object.create(null)
    for (const key of Object.keys(system.actions)) {
      actions[name][key] = (args) => system.run(key, runtime.world, args)
    }
    for (const [key, query] of Object.entries(system.queries)) {
      queries[name][key] = (...args) => query(runtime.world, ...args)
    }
  }
  return { actions, queries }
}
