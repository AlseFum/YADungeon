/*
  runtime.js 负责三件事：
    1. runtime 对象本身：app / content / packs / bus（scheduler / rng 转读 world）
    2. 一局的生命周期：newRun / resumeRun / createHero / toSnapshot / command（以及内部 helper mountWorld）
    3. 玩家端口：log（对 app.log 的薄包装）

  不在这里（新增函数前先对照这张表）：
    · 伤害阶段 / 监听器表 / applyDamage → damage.js
    · world 上的随机访问器        → rng.js
    · 掉落表 → world.loot 的适配  → loot.js
    · 一层怎么规划、怎么造、怎么存 → world.js
    · world → runtime → content 查询 → ref.js
    · arct 查表                    → arct/scope.js
    · 世界内的动作 / 工具命令      → systems/command.js（tools.js）

  判断标准：这个函数只为一局的开始 / 恢复服务吗？不是，就放到上面列的文件里。
*/

import { resolveOptions } from '../packs/options.js'
import { guardFields } from '../../lib/guard.js'
import { define_hidden } from '../../lib/hidden.js'
import { emit, on } from '../../lib/pipeline.js'
import { $mount, RUNTIME, mark } from '../world/ref.js'
import { createProcBus, DAMAGE_LISTENERS } from './damage.js'
import { createChar } from '../arct/char.js'
import { removeEntity } from '../arct/entity.js'
import { collectSystems } from '../systems/registry.js'
import { bindFacetQueries } from '../facet/compile.js'
import { bindSystems } from './system.js'
import { attachInstances, createWorld, detachInstances, loadWorld } from '../world/world.js'
import { observe } from '../world/map/vision.js'
import { toSnapshot, parseSnapshot } from '../api/save.js'
import { command } from '../systems/command.js'
import { TOOL_HANDLERS } from '../systems/tools.js'

const RUNTIME_FIELDS = [
  'app', 'content', 'packs', 'world', 'scheduler', 'bus', 'actions', 'queries', 'systems',
  'log', 'newRun', 'resumeRun', 'toSnapshot', 'command', 'ui', 'updateOptions', 'endRun'
]

// runtime 本身就是一局的门面：玩家端口（log）+ 生命周期（newRun / resumeRun / toSnapshot / command）
// 都挂在这里，不再有单独的 game 容器。
export function createRuntime({ app = null, content, packs, refresh }) {
  const runtime = guardFields(RUNTIME_FIELDS, 'runtime')({ app, world: null, scheduler: null })
  function install({ content, packs }) {
    const systems = collectSystems(content, Object.keys(DAMAGE_LISTENERS))
    for (const type of systems.playerCommands.keys()) {
      if (Object.hasOwn(TOOL_HANDLERS, type)) throw new Error(`duplicate tool command ${type}`)
    }
    const ports = bindSystems(runtime, systems.all)
    if (content?.facets) {
      if (ports.queries.facet) throw new Error('duplicate query namespace: facet')
      ports.queries.facet = bindFacetQueries(runtime, content.facets)
    }
    const bus = content?.hooks ?? createProcBus()
    // 手写 content 没有编译时的 prelude。已装配的监听器保留包名和顺序。
    for (const system of systems.all) {
      for (const [point, listeners] of Object.entries(system.listeners)) {
        for (const { fn } of listeners) {
          if (!bus.get(point)?.some(entry => entry.fn === fn)) on(bus, point, fn, { pack: 'engine' })
        }
      }
    }
    // 先验证新装配，旧实例仍按旧内容卸载。宿主持有的 runtime 引用保持有效。
    detachInstances(runtime.world, runtime)
    Object.assign(runtime, { content, packs, systems, bus, ...ports, world: null, scheduler: null })
  }
  install({ content, packs })
  mark(runtime, RUNTIME)

  // 同一时间只有一个操作接收玩家输入。无头宿主可以直接传参或返回取消。
  let awaiting = false
  let executing = false
  const assertIdle = () => {
    if (awaiting || executing) throw new Error('请先完成当前操作')
  }
  runtime.ui = {
    async modal(request) {
      if (awaiting) throw new Error('已有等待回答的窗口')
      if (!app?.modal) return { ok: false, reason: 'cancel' }
      awaiting = true
      try {
        return await app.modal(request) ?? { ok: false, reason: 'cancel' }
      } finally {
        awaiting = false
      }
    },
    open: (view, props) => app?.open?.(view, props)
  }
  runtime.endRun = id => !!runtime.world && runtime.actions.ending.ending({ id })
  runtime.log = (text) => { runtime.app?.log?.(text) }
  runtime.newRun = ({ manifest, options, preset, ...spec } = {}) => {
    assertIdle()
    const next = refresh?.(runtime, manifest)
    const content = (next ?? runtime).content
    const values = resolveOptions(content?.options ?? {}, options, { preset })
    if (next) install(next)
    newRun(runtime, { ...spec, options: values })
    return runtime
  }
  runtime.resumeRun = (snapshot, { manifest } = {}) => {
    assertIdle()
    const data = parseSnapshot(snapshot)
    const next = refresh?.(runtime, manifest)
    const content = (next ?? runtime).content
    const options = resolveOptions(content?.options ?? {}, data.options, { mode: 'resume' })
    // 包切换后，缺少实例类型不能继续挂载，提示恢复原包，保留存档和旧局。
    if (refresh) {
      const tables = [data.items, data.entities, ...Object.values(data.levels ?? {}).map(level => level?.entities)]
      for (const table of tables) {
        for (const row of Object.values(table ?? {})) {
          if (row?.kind && !content.arcts[row.kind]) throw new Error(`缺少 ${row.kind}，请恢复原内容包`)
        }
      }
    }
    if (next) install(next)
    loadWorld({ ...data, options }, runtime)
    // 读档完成、实例已挂回之后通知内容；此事件不重放到期统计或开局携带。
    emit(runtime.bus, 'run:resumed', {
      runtime, world: runtime.world, endRun: runtime.endRun,
      queries: runtime.queries, actions: runtime.actions, ui: runtime.ui
    })
    return runtime
  }
  runtime.updateOptions = patch => {
    assertIdle()
    if (!runtime.world) throw new Error('还没有开局')
    const current = runtime.world.options
    runtime.world.options = resolveOptions(runtime.content?.options ?? {}, patch, { mode: 'runtime', current })
    return runtime.world.options
  }
  runtime.toSnapshot = options => toSnapshot(runtime, options)
  runtime.command = async input => {
    if (awaiting || executing) return { status: 'rejected', reason: '请先完成当前操作' }
    executing = true
    try {
      return await command(runtime, input)
    } finally {
      executing = false
    }
  }
  return runtime
}

// ---------------------------------------------------------------- 一局的生命周期

// 接世界：把 createWorld / loadWorld 返回的那一对装进 runtime，只挂一个反向指针。
export function mountWorld(runtime, { world, scheduler }) {
  detachInstances(runtime.world, runtime)
  runtime.world = world
  runtime.scheduler = scheduler
  define_hidden(world, 'runtime', runtime)
  return world
}

// newRun(runtime: Runtime, spec?: object): World
// 建一局：spec 原样交给 createWorld（尺寸 / seed / depth 的缺省都在那边定义，不在这里抄一份）。
// 这里只做 createWorld 管不到的三件事：region 翻译成 forced、建完局把实例挂进调度、可选放英雄；
// 最后跑一次 run:beforeStart，把“开局做点什么”交给内容包（发装备 / 放 NPC / 改 world）。
// 传 fill 表示“不做生成，只要一张填满的空白层”（预览 / 调试），此时 createWorld 不建层。
export function newRun(runtime, { region = null, steps = [], hero = false, ...spec } = {}) {
  const world = mountWorld(runtime, createWorld(steps, { ...spec, runtime, forced: region }))
  // 生成期造出来的实体还没进调度：建完局统一挂一次。
  attachInstances(world, runtime)
  const spawned = hero ? createHero(runtime) : null
  // 只在建局时发一次：读档走 loadWorld，不重跑，否则开局物品会随读档翻倍。
  emit(runtime.bus, 'run:beforeStart', { runtime, world, hero: spawned, endRun: runtime.endRun, queries: runtime.queries, actions: runtime.actions, ui: runtime.ui })
  if (spawned) observe(world)   // 建局即刷新一次视野，英雄出生点周围可见。
  return world
}

// createHero(runtime: Runtime, options?: { pos?: Pos }): Char
// 英雄工厂：kind 固定取内容声明的 'hero'，落到入口（或给定格）并挂调度。
// 只做建局期的事；开局携带、初始状态都归内容的 run:beforeStart。
export function createHero(runtime, { pos = null } = {}) {
  const world = runtime.world
  const arcts = runtime.content?.arcts
  const arct = arcts?.['hero']
  if (!arct) throw new Error('内容没有声明 hero：检查 manifest 里的 pack')
  const at = Number.isInteger(pos) ? pos : world.curLevel.entrance ?? 0
  const hero = createChar(world, arct, {})
  world.heroId = hero.id
  if (!runtime.actions.move.place({ entity: hero, pos: at })) {
    removeEntity(world, hero)
    world.heroId = null
    throw new Error(`英雄出生点不可通行：${at}`)
  }
  $mount(arcts, 'hero', hero, runtime)
  return hero
}
