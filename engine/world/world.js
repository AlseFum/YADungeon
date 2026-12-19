/*
  world 是「一局的当前状态」：可序列化字段 + 一组不可枚举的运行期句柄，
  加上「一层怎么规划、怎么造、怎么存」——建局 / 读档 / 换层都从这里出去。

  它不 import runtime；需要 content 的地方按参数拿 runtime，只读 runtime.content：
  createWorld 给了 runtime 就把首层交给 buildLevel（选区域要读 runtime.content.regions），
  没给就只按 steps 造图。
    · steps 是内容产物（纯数据），world 只按顺序交给 map 的生成器执行；
    · 随机根不存：随时能从 world.rng 这个纯状态算出来（见 rng.js 的 scopedRng）；
    · scheduler 不存：createWorld / loadWorld 把它和 world 一起返回，由 runtime 拿着。
      丢掉一个 world 时，它的 scheduler 也就没人引用，直接回收。
  所以 world 上只有数据，另挂几个跟数据走的小句柄（nextId / pendingIntent / runtime 反向指针）。
  「实例按 kind 接回内容与调度」由 attachInstances 负责：读档、换层取回一层后各调一次。
  这样 world/ 不需要 import runtime，依赖方向保持单向：
    assemble → runtime → { world, map, content }。

  区域契约（engine）：{ id, weight?, fallback?, size?, steps?, material? }。
  区域想加“进入本层”的效果，就写成 steps 里的 fn；没有 build / apply 钩子。

  层归属：有 owner 的跟随 owner（status 跟宿主走），否则看 pos——占格子的属于当前层，
  英雄和不占位的常驻（跨层存在，每层重新挂调度）。

  类型：
    createWorld(steps?: Step[], options?: WorldOptions): { world: World, scheduler: Scheduler }
    attachHandles(world: World): World
    dumpWorld(world: World): WorldSnapshot
    loadWorld(snapshot: WorldSnapshot, runtime?: Runtime | null): { world: World, scheduler: Scheduler }
    attachInstances(world: World, runtime: Runtime): void
    buildLevel(runtime: Runtime, world: World, options?: BuildOptions): LevelMap
    stashLevel(world: World): void
    restoreLevel(world: World): boolean
    WorldOptions = {
      width?: number, height?: number, fill?: number | null,
      depth?: number, branch?: number,
      seed?: number,               只存进 world.rng；随机根随时从它算
      runtime?: Runtime | null,    给了就由 buildLevel 造首层（首层可选 forced 区域）
      forced?: string | null       固定首层的区域 id，绕过加权抽取
      base?: Size | null           region 没给尺寸时用的尺寸，缺省取 width / height
      size?: Size | null           强制关卡尺寸（覆盖 region.size / base）
    }
    BuildOptions = { forced?: string | null, steps?: Step[] | null, base?: Size, size?: Size | null }
    StoredLevel = { curLevel: LevelMap, entities: Record<Id, Entity>, now: number }
*/

import { BASE_SIZE, DEFAULT_STEPS, createMap, dehydrate as dehydrateMap, hydrate as hydrateMap, sizeOf } from './map/index.js'
import { $arct, $mount, $unmount, $owner, ENTITY, WORLD, mark } from './ref.js'
import { guardFields } from '../../lib/guard.js'
import { define_hidden } from '../../lib/hidden.js'
import { Scheduler } from '../runtime/scheduler.js'
import { checkMaterialId } from '../packs/assets.js'
import { pickRegion } from '../packs/index.js'
import { resolveValue } from '../../lib/resolve.js'
import { dumpFields, dumpTable, loadTable } from '../../lib/hook.js'
import { normalizeTraits } from '../arct/trait.js'

// 写入守卫与持久化分开。系统字段由各自的 fields 声明是否进存档。
const WORLD_FIELDS = [
  'entities', 'items', 'levels', 'curLevel', 'nextIdSeq', 'now', 'rng', 'loot',
  'depth', 'branch', 'heroId', 'options',
  'gold', 'identification', 'pendingIntent', 'challenges', 'stats', 'achievements', 'bagCapacity',
  'ending', 'gameOver', 'win', 'sealed', 'bossRewards', 'hungerRate', 'name', 'savedAt'
]

// 允许本次装配增加世界字段。hero.xxx 仍保存在实体上，运行期句柄不能被覆盖。
const worldGuard = runtime => guardFields([
  ...WORLD_FIELDS, ...(runtime?.systems?.fields ?? []).filter(key => !key.includes('.'))
], 'world')

// 运行期字段只有这一种挂法：不枚举、不进存档、可重挂。
// 只挂跟 world 数据绑定的东西；scheduler / 随机根不挂（见文件头）。
// attachHandles(world: World): World
export function attachHandles(world) {
  define_hidden(world, 'pendingIntent', null)
  define_hidden(world, 'nextId', () => {
    world.nextIdSeq ??= 1
    return world.nextIdSeq++
  })
  return world
}

// createWorld(steps: Step[], options?: WorldOptions): World
// 建一局只有这一条路：先按 options 造出骨架并挂句柄，再造首层。
//   · 给了 runtime 且没给 fill：首层交给 buildLevel（显式 steps 优先，否则 forced / 加权区域）；
//   · 否则按 steps 造图，steps 为空时留一张空白层（可 fill）。
export function createWorld(steps = [], {
  width = 25, height = 17, fill = null,
  depth = 1, branch = 0,
  seed = 0, options = {}, runtime = null, forced = null, base = null, size: forceSize = null, trace = null
} = {}) {
  const world = worldGuard(runtime)({
    entities: {},
    items: {},
    levels: {},
    curLevel: null,
    nextIdSeq: 1,
    now: 0,
    // 随机根的全部状态：seed 固定，general 的进度写回这里。
    rng: { seed },
    options,
    loot: {},
    depth,
    branch,
    gold: 0,
    identification: {},
    challenges: [],
    stats: {},
    achievements: {},
    bagCapacity: 20,
    ending: null,
    gameOver: false,
    win: false,
    sealed: false,
    bossRewards: {},
    hungerRate: 1,
    name: null,
    savedAt: null
  })
  attachHandles(world)
  mark(world, WORLD)

  const scheduler = new Scheduler()
  scheduler.attach(world).setNow(world.now ?? 0)

  const chosen = Array.isArray(steps) ? steps : []
  if (runtime && fill == null) {
    // 首层交给 buildLevel：显式 steps 优先，否则按 forced / 加权抽区域
    world.curLevel = buildLevel(runtime, world, {
      forced, steps: chosen.length ? chosen : null, base: base ?? { width, height }, size: forceSize, trace
    })
  } else {
    // 预览 / 调试：不做生成，只按 steps 造图，空层可 fill
    world.curLevel = createMap(width, height, chosen, world)
    if (fill != null) world.curLevel.grid.fill(fill)
  }

  return { world, scheduler }
}

// 实体、物品仍保留内容自定义的实例数据。hero.xxx 额外保存指定字段（包括不可枚举字段）。
const BASE_FIELDS = [
  'levels', 'nextIdSeq', 'rng', 'options', 'loot', 'branch', 'heroId', 'identification',
  'challenges', 'stats', 'achievements', 'gameOver', 'bossRewards', 'hungerRate', 'name', 'savedAt'
]

// dumpWorld(world, fields?): WorldSnapshot
// 单独调用仍可导出整个世界；会话存档传入系统声明，沿用原有的扁平快照格式。
export function dumpWorld(world, fields = null) {
  const entities = dumpTable(world.entities)
  const data = fields ? {} : { ...world }
  if (fields) {
    for (const path of [...BASE_FIELDS, ...fields]) {
      if (path.startsWith('hero.')) {
        const hero = world.entities[world.heroId]
        const key = path.slice(5)
        if (hero && Object.hasOwn(hero, key) && !Object.hasOwn(entities[hero.id], key)) {
          Object.assign(entities[hero.id], dumpFields({ [key]: hero[key] }))
        }
      } else if (Object.hasOwn(world, path)) data[path] = world[path]
    }
  }
  return {
    ...data,
    // 时间是调度的状态：scheduler.now 唯一真相源，world.now 只是它的镜像。
    now: world.runtime?.scheduler?.now ?? world.now ?? 0,
    entities,
    items: dumpTable(world.items),
    curLevel: dehydrateMap(world.curLevel)
  }
}

// 读档：数据 + 槽位引用 + 原型/调度。load 是唯一出口，实例不存闭包，行为只能按 kind 从内容里重建。
//   1. 原型：按 kind 查 arct 并挂回实例的 __proto__（原型链是运行期的，不进存档）。
//   2. 调度：按 kind 走 $mount，执行声明时选定的挂载函数；
//      due / actPriority 存在实体上，按 order 重放就是原来的顺序。
// 槽位里的引用可能是实体（角色 / 堆 / 植物 / 场），也可能是物品（地面散件 / 陷阱）。
// 物品存在 world.items，不在 world.entities；两层都查一遍，读档与换层才不会丢地面物。
const resolveInstance = (world, value) => {
  const id = value?.id ?? value
  return world.entities?.[id] ?? world.items?.[id] ?? null
}

// loadWorld(snapshot, runtime?): { world, scheduler }
export function loadWorld(snapshot, runtime = null) {
  const world = worldGuard(runtime)({
    ...snapshot,
    ending: snapshot.ending ?? null,
    win: snapshot.ending ? snapshot.ending.outcome === 'win' : !!snapshot.win,
    gameOver: snapshot.ending ? snapshot.ending.outcome !== 'win' : !!snapshot.gameOver,
    achievements: snapshot.achievements ?? {},
    entities: loadTable(snapshot.entities),
    items: loadTable(snapshot.items)
  })
  attachHandles(world)
  mark(world, WORLD)
  hydrateMap(world.curLevel, (value) => resolveInstance(world, value))

  const scheduler = new Scheduler()
  scheduler.attach(world).setNow(world.now ?? 0)

  if (runtime) {
    // 读档即接管：mount 要读 runtime.world / runtime.scheduler，不能等 mountWorld 再挂。
    detachInstances(runtime.world, runtime)
    runtime.world = world
    runtime.scheduler = scheduler
    define_hidden(world, 'runtime', runtime)
    attachInstances(world, runtime)
  }
  return { world, scheduler }
}

// attachInstances(world: World, runtime: Runtime): void
// 读档 / 取回一层之后：按 kind 接回原型，再让实体进调度。
// 物品默认不进调度，但同样要接回原型：display / usage / on_* 钩子全在 arct 上。
export function attachInstances(world, runtime) {
  const arcts = runtime?.content?.arcts ?? null
  for (const instance of Object.values(world.entities ?? {})) {
    if (!instance) continue
    // 实例标签不与原型共享。
    // 用 defineProperty：arct 上的 traits 是不可写的，活实例若还没有自有 traits，直接赋值会被原型挡住。
    Object.defineProperty(instance, 'traits', {
      value: Object.hasOwn(instance, 'traits')
        ? normalizeTraits(instance.traits, `${instance.kind}: traits`) ?? []
        : [],
      enumerable: true, writable: true, configurable: true
    })
    const arct = $arct(arcts, instance.kind)
    if (!arct) continue
    Object.setPrototypeOf(instance, arct)
    mark(instance, ENTITY)
  }
  for (const item of Object.values(world.items ?? {})) {
    if (!item) continue
    Object.defineProperty(item, 'traits', {
      value: Object.hasOwn(item, 'traits')
        ? normalizeTraits(item.traits, `${item.kind}: traits`) ?? []
        : [],
      enumerable: true, writable: true, configurable: true
    })
    const arct = $arct(arcts, item.kind)
    if (arct) Object.setPrototypeOf(item, arct)
  }
  // 自定义挂载可能读取别的实例，先恢复所有原型再挂载。
  for (const table of [world.entities, world.items]) {
    for (const instance of Object.values(table ?? {})) {
      if (instance && table[instance.id] === instance) $mount(arcts, instance.kind, instance, runtime)
    }
  }
}

// 切层、重开和原地读档都会替换调度环境。趁旧世界仍可访问时释放挂载资源。
export function detachInstances(world, runtime) {
  if (!world) return
  for (const table of [world.entities, world.items]) {
    for (const instance of Object.values(table ?? {})) {
      if (instance) $unmount(instance, runtime)
    }
  }
}

// ===== about level logic =====
// 规划只产出纯数据，不碰 world：显式 steps 时区域不参与，否则选区域取 size / steps。

// buildLevel(runtime: Runtime, world: World, options?: BuildOptions): LevelMap
// 调用前 world.depth 已经是目标层；这里只按 depth/branch/seed（以及可选的 forced / steps）造图。
// 首层由 createWorld 调用（可传 forced region 或显式 steps），换层由 stairs 调用（不传，按权重选）。
export function buildLevel(runtime, world, { forced = null, steps = null, base = BASE_SIZE, size: forceSize = null, trace = null } = {}) {
  const region = steps ? null : pickRegion(world, runtime.content?.regions ?? null, forced)
  if (trace) trace.regionId = region?.id ?? null
  const planSteps = steps ?? resolveValue(region?.steps, [world], DEFAULT_STEPS)
  // forceSize 是调试 / 新局参数：显式尺寸覆盖 region 自己的 size。
  const dims = forceSize
    ? { width: forceSize.width, height: forceSize.height }
    : (steps ? { ...base } : sizeOf(resolveValue(region?.size, [world]), base))

  // 只在新建该层时求值，读档和返回旧层直接取地图里的完整 ID。
  const material = resolveValue(region?.material, [world])
  if (material != null) checkMaterialId(material, region.id)
  world.curLevel = createMap(dims.width, dims.height, planSteps, world, material, trace)
  return world.curLevel
}

// ===== about level state =====
// 层只存数据：脱水 map + 本层实体 + 暂停时刻。英雄落点、observe、日志属于调用方（stairs）。

// 层身份：同一 depth 的两条岔路不互相覆盖。
const levelKey = (world) => `${world.branch ?? 0}:${world.depth ?? 1}`

const RESIDENT = 'resident'
const LEVEL = 'level'

// scopeOf(world: World, entity: Entity): 'resident' | 'level'
// 归属先看 owner：status 跟随宿主，status 的 status 顺着链走到底；没有 owner 才看 pos。
// 占用格子（非负整数 pos）的属于当前层；英雄和一切不占位的都常驻（跨层存在）。
const scopeOf = (world, entity, seen = new Set()) => {
  if (!entity || seen.has(entity.id)) return RESIDENT
  seen.add(entity.id)
  if (entity.id === world.heroId) return RESIDENT
  const owner = $owner(world, entity)
  if (owner) return scopeOf(world, owner, seen)
  return Number.isInteger(entity.pos) && entity.pos >= 0 ? LEVEL : RESIDENT
}

// stashLevel(world: World): void
// 离开当前层：属于这一层的实体存进 world.levels[branch:depth]，常驻实体留在 world.entities。
// 调度器一次清空——暂停层里没有时间；回来时由 attachInstances 重新挂。
export function stashLevel(world) {
  const now = world.runtime.scheduler.now
  const curLevel = dehydrateMap(world.curLevel)
  const entities = {}

  for (const entity of Object.values(world.entities ?? {})) {
    if (scopeOf(world, entity) === RESIDENT) {
      // 常驻实体不留在这一层：它占的格子从层快照里摘掉
      if (Number.isInteger(entity.pos) && entity.pos >= 0) delete curLevel.entities[entity.pos]
      continue
    }
    entities[entity.id] = dumpFields(entity)
  }

  world.levels ??= {}
  world.levels[levelKey(world)] = { curLevel, entities, now }

  detachInstances(world, world.runtime)
  world.runtime.scheduler.reset(now)
  const kept = {}
  for (const entity of Object.values(world.entities ?? {})) {
    if (scopeOf(world, entity) === RESIDENT) kept[entity.id] = entity
  }
  world.entities = kept
}

// restoreLevel(world: World): boolean
// 回到当前层：取回 map 与实体，due 按暂停时长平移，槽位还原成实体引用。
// 这层没存过返回 false，调用方去 buildLevel。
export function restoreLevel(world) {
  const key = levelKey(world)
  const stored = world.levels?.[key]
  if (!stored) return false

  const now = world.runtime.scheduler.now
  const entities = loadTable(stored.entities)
  for (const entity of Object.values(entities)) {
    if (entity.due != null) entity.due = now + Math.max(0, entity.due - stored.now)
  }

  world.curLevel = stored.curLevel
  Object.assign(world.entities, entities)
  hydrateMap(world.curLevel, (value) => resolveInstance(world, value))
  delete world.levels[key]
  return true
}
