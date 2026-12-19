// ===== about identity =====

// 身份标签：只有一个 Symbol，值说明是哪类存在。enumerable: false，
// 所以 JSON.stringify 不会带它，{...world} 这类浅拷贝也不会顺手复制。
export const clazz = Symbol.for('yadungeon.clazz')
export const WORLD = 'world'
export const ENTITY = 'entity'
export const CONTENT = 'content'
export const RUNTIME = 'runtime'

// mark(x, value): 给对象贴身份；symbol 键永远不进存档，读档后由 createWorld / attachInstances 重贴。
export const mark = (x, value) => {
  if (x != null && typeof x === 'object') {
    Object.defineProperty(x, clazz, { value, enumerable: false, configurable: true })
  }
  return x
}

export const isWorld = (x) => x?.[clazz] === WORLD
export const isEntity = (x) => x?.[clazz] === ENTITY
export const isContent = (x) => x?.[clazz] === CONTENT
export const isRuntime = (x) => x?.[clazz] === RUNTIME

// ===== about world context =====
// 读档前、空白 world、测试手搓的 world 都是合法输入，缺环就给 null。

export const runtimeOf = (world) => world?.runtime ?? null
export const contentOf = (world) => runtimeOf(world)?.content ?? null
export const arctsOf = (world) => contentOf(world)?.arcts ?? null

// ===== about entity reference =====

// $id(world, raw): 实体引用（id 或实体）-> world 里的活实例；悬空返回 null。
// 只有贴了 ENTITY 标签的对象才按“实例”处理，别的对象一律当 id 查，查不到就是 null。
export const $id = (world, raw) =>
  raw == null ? null : world?.entities?.[isEntity(raw) ? raw.id : raw] ?? null

// $hero(world): 当前英雄实体；没建英雄（调试局）或英雄已消失时为 null。
export const $hero = (world) => $id(world, world?.heroId)

// $plant(world, pos): 该格的植物实体（槽位里可能是引用或 id）。
export const $plant = (world, pos) => $id(world, world?.curLevel?.plants?.[pos])

// $blobs(world, pos): 该格上的 blob 存量表 { [blobId]: amount }，没有就是 null。
export const $blobs = (world, pos) => world?.curLevel?.blobs?.[pos] ?? null

// $statuses(world, char): 宿主身上挂着的 status 实体（char.statuses 存 id）。
export const $statuses = (world, char) =>
  (char?.statuses ?? []).map((id) => $id(world, id)).filter(Boolean)

// $owner(world, entity): entity.ownerId 指向的宿主（status 跟着宿主走）；没有或悬空返回 null。
export const $owner = (world, entity) => $id(world, entity?.ownerId)

// ===== about arct lookup =====

// $arct(source, x): x（实体 / arct / kind 字符串）对应的 arct。
// source 按 clazz 分派：world / runtime 先取出 content.arcts；
// 其余情况当作 content（带 .arcts）/ ArctScope / kind -> arct 的裸表。
// 按 kind 查，所以不依赖实例原型——读档后还没挂回原型的实例也能查。
const scopeOf = (source) => {
  if (isRuntime(source)) return source.content?.arcts ?? null
  if (isWorld(source)) return arctsOf(source)
  return source?.arcts ?? source ?? null
}

export const $arct = (source, x) => {
  const kind = typeof x === 'string' ? x : x?.kind
  if (kind == null) return null
  const scope = scopeOf(source)
  return scope?.get?.(kind) ?? scope?.[kind] ?? null
}

// 挂载记录不进存档。自定义 mount 可以只注册监听而返回 null，不能从 actor 是否存在推断挂载状态。
const mounted = new WeakMap()

export function mountArct(arct, instance, runtime) {
  if (!runtime || typeof arct?.mount !== 'function') return null
  const current = mounted.get(instance)
  if (current) {
    if (current.runtime !== runtime) throw new Error(`${arct.kind}: instance mounted in another runtime`)
    return current.actor
  }
  const record = { arct, runtime, actor: null }
  mounted.set(instance, record)
  try {
    record.actor = arct.mount(arct, instance, runtime) ?? null
    return record.actor
  } catch (error) {
    $unmount(instance, runtime)
    throw error
  }
}

export const $mount = (source, kind, instance, runtime = null) =>
  mountArct($arct(source, kind), instance, runtime)

// 使用挂载时的 arct，即使同名 kind 后来被覆盖也能配对清理。
export function $unmount(instance, runtime) {
  if (!runtime) return
  const record = mounted.get(instance)
  if (!record || record.runtime !== runtime) return
  mounted.delete(instance)
  try {
    record.arct.unmount?.(record.arct, instance, runtime)
  } finally {
    runtime.scheduler?.remove?.(instance.id)
  }
}
