import { define_hidden } from '../../lib/hidden.js'

/* 类型：
    createVfxState(): VfxState
    vfxBatch(world: World, execute: () => any): any
    vfxEmit(world: World, type: string, payload?: any): VfxEvent
    vfxSince(world: World, seq?: number): VfxEvent[]
    vfxTake(world: World): VfxEvent[]
    VfxState = { seq: number, batchSeq: number, queue: VfxBatch[], pending: VfxBatch | null }
    VfxBatch = { id: number, depth: number, branch: number, events: VfxEvent[] }
    VfxEvent = { type: string, seq: number, time: number, visible: boolean, involved: string[], cell?: number, actorCell?: number, from?: number, to?: number, ...payload }
      payload 原样展开，扩展字段由调用方决定，所以 VfxEvent 没有固定全集。
      involved: 调度键集合（`<category>#<id>` 与 `pos#<cell>`），由 payload 自动推导，也可显式传。
        播放器用“键相交 → 串行、键不相交 → 并行”推导时间线，见 doc/vfx-involved.md。
    entityKey(world, id): string | null
    posKey(pos): string | null
    involvedOf(world, payload): string[]
*/

// createVfxState(): VfxState
export const createVfxState = () => ({ seq: 0, batchSeq: 0, queue: [], pending: null })

// ===== involved：调度键 =====
// 事件带一组“参与键”，播放器据此推导依赖：
//   键相交 → 必须串行（按 seq）；键不相交 → 可以并行。
// 键只有两种形状：`<category>#<id>`（实体）与 `pos#<cell>`（格子）。
// 这是调度用的，不参与渲染；渲染仍只看 payload。

export const entityKey = (world, id) => {
  if (!Number.isInteger(id)) return null
  const category = world?.entities?.[id]?.category
  return `${category ?? 'entity'}#${id}`
}

export const posKey = (pos) => (Number.isInteger(pos) ? `pos#${pos}` : null)

// involvedOf(world, payload): string[] —— 从已知字段推导参与键，去重后保持顺序。
export const involvedOf = (world, payload = {}) => {
  const ids = [payload.entityId, payload.actorId, payload.targetId, payload.sourceId]
  const cells = [payload.cell, payload.actorCell, payload.from, payload.to]
  const keys = []
  for (const id of ids) {
    const key = entityKey(world, id)
    if (key && !keys.includes(key)) keys.push(key)
  }
  for (const pos of cells) {
    const key = posKey(pos)
    if (key && !keys.includes(key)) keys.push(key)
  }
  return keys
}

const stateOf = (world) => world.vfx ?? define_hidden(world, 'vfx', createVfxState())

// vfxBatch(world: World, execute: () => any): any
export function vfxBatch(world, execute) {
  const state = stateOf(world)
  if (state.pending) return execute()
  const batch = { id: ++state.batchSeq, depth: world.depth ?? 1, branch: world.branch ?? 0, events: [] }
  state.pending = batch
  try {
    return execute()
  } finally {
    state.pending = null
    if (batch.events.length) state.queue.push(Object.freeze({ ...batch, events: Object.freeze(batch.events) }))
  }
}

// vfxEmit(world: World, type: string, payload?: any): VfxEvent
export function vfxEmit(world, type, payload = {}) {
  const state = stateOf(world)
  if (!state.pending) return vfxBatch(world, () => vfxEmit(world, type, payload))
  const visible = world.curLevel?.visible
  const cells = [payload.cell, payload.actorCell, payload.from, payload.to].filter(Number.isInteger)
  const event = Object.freeze({
    ...payload,
    involved: Object.freeze(payload.involved ?? involvedOf(world, payload)),
    seq: ++state.seq,
    time: world.runtime?.scheduler?.now ?? world.now ?? 0,
    type,
    visible: cells.length > 0 && cells.every((cell) => visible?.[cell] === true)
  })
  state.pending.events.push(event)
  return event
}

// vfxSince(world: World, seq?: number): VfxEvent[]
export function vfxSince(world, seq = 0) {
  return (world.vfx?.queue ?? []).flatMap((batch) => batch.events.at(-1).seq > seq ? batch.events : [])
}

// vfxTake(world: World): VfxEvent[]
export function vfxTake(world) {
  const queue = world.vfx?.queue
  return queue?.length ? queue.splice(0) : []
}
