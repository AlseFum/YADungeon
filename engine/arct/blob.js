/*
  blob：铺在层上的“场”，每个 blob 实例各持一份量。

  空间状态的唯一真相在层上：curLevel.blobs[pos][blobId] = amount。
  键是 blob 实体 id（对象键是字符串，读写时按 Number 处理），所以同一格可以叠多个 blob，
  同一 kind 也可以有多份互相独立的场。

  blob 实体只表示“有这么一团东西”，额外状态（来源、ttl…）随便挂在实例上。

  演化是纯函数式的：on_evolve(blob, world) 返回 diff { [pos]: amountDiff }，
  引擎把 diff 加到 blob.id 对应的格子上；结算后 amount < 1 的格子消散，
  blob 一个格子都不剩时连同实体一起清掉。

  类型：
    blobsAt(world, pos): Record<Id, number> | null
    amountAt(world, pos, id): number
    cellsOf(world, blob): Pos[]
    volumeOf(world, blob): number
    areaOf(world, blob): { left, top, right, bottom } | null
    addBlob(world, blob, pos, delta): number
    applyBlobDiff(world, blob, diff): void
    clearBlobCell(world, blob, pos): number
    clearBlob(world, blob): void
    blobsOf(world, kind?): Blob[]
    createBlob(world, arct, state?): Blob
    removeBlob(world, blob): Blob
    seedBlob(world, arct, pos, amount): Blob | null
    diffuseDiff(world, blob): Record<Pos, number>
    evolveBlob(runtime, blobArct, blob): Blob | null
    runBlob(runtime, blobArct, blob, actor): void
*/

import { ACT_PRIO, TICK } from '../runtime/scheduler.js'
import { inCells, neighbours } from '../world/map/index.js'
import { tilePropsAt } from '../world/map/terrain.js'
import { arctsOf } from '../world/ref.js'
import { entityCategory, spawnEntity, removeEntity } from './entity.js'

// 结算后低于这个值就消散。内容可以用 arct.minAmount 覆盖。
const MIN_AMOUNT = 1

const levelOf = (world) => `${world.branch ?? 0}:${world.depth ?? 1}`
const cellsOfMap = (world) => (world.curLevel.blobs ??= {})

export const blobsAt = (world, pos) => cellsOfMap(world)[pos] ?? null
export const amountAt = (world, pos, id) => blobsAt(world, pos)?.[id] ?? 0

// 某个 blob 有量的格子（升序）。
export const cellsOf = (world, blob) => {
  const cells = cellsOfMap(world)
  const out = []
  for (const [key, cell] of Object.entries(cells)) {
    if ((cell[blob.id] ?? 0) > 0) out.push(Number(key))
  }
  return out.sort((a, b) => a - b)
}

export const volumeOf = (world, blob) =>
  cellsOf(world, blob).reduce((total, pos) => total + amountAt(world, pos, blob.id), 0)

export function areaOf(world, blob) {
  const map = world.curLevel
  const cells = cellsOf(world, blob)
  if (!cells.length) return null
  let left = map.width
  let top = map.height
  let right = -1
  let bottom = -1
  for (const pos of cells) {
    const x = pos % map.width
    const y = Math.floor(pos / map.width)
    left = Math.min(left, x)
    top = Math.min(top, y)
    right = Math.max(right, x)
    bottom = Math.max(bottom, y)
  }
  return { left, top, right: right + 1, bottom: bottom + 1 }
}

// addBlob(world, blob, pos, delta): 加减某实例在某格的量；低于 minAmount 就删掉这一项。
export function addBlob(world, blob, pos, delta, minAmount = MIN_AMOUNT) {
  if (!Number.isInteger(pos) || !inCells(world.curLevel, pos)) return 0
  if (!blob?.id) return 0
  const cells = cellsOfMap(world)
  const cell = cells[pos] ?? (cells[pos] = {})
  const next = (cell[blob.id] ?? 0) + delta
  if (next < minAmount) {
    delete cell[blob.id]
    if (!Object.keys(cell).length) delete cells[pos]
    return 0
  }
  cell[blob.id] = next
  return next
}

// applyBlobDiff(world, blob, diff): 把 { pos: delta } 落到这个实例上。
export function applyBlobDiff(world, blob, diff = {}, minAmount = MIN_AMOUNT) {
  for (const [key, delta] of Object.entries(diff ?? {})) {
    if (!delta) continue
    addBlob(world, blob, Number(key), delta, minAmount)
  }
}

export function clearBlobCell(world, blob, pos) {
  const amount = amountAt(world, pos, blob.id)
  if (!amount) return 0
  addBlob(world, blob, pos, -amount)
  return amount
}

export function clearBlob(world, blob) {
  for (const pos of cellsOf(world, blob)) clearBlobCell(world, blob, pos)
}

// ---- 实例 ----------------------------------------------------------------

// blobsOf(world, kind?): 当前层还在场上的 blob 实例（传 kind 就按 kind 过滤）。
export function blobsOf(world, kind = null) {
  const level = levelOf(world)
  const out = []
  for (const blob of Object.values(world.entities ?? {})) {
    if (blob?.category !== 'blob' || blob.level !== level) continue
    if (kind != null && blob.kind !== kind) continue
    out.push(blob)
  }
  return out
}

// 每次都是新实例：同一 kind 可以有多团互不影响的场。
export function createBlob(world, arct, state = {}) {
  return spawnEntity(world, arct, { level: levelOf(world), ...state })
}

export function removeBlob(world, blob) {
  if (blob) clearBlob(world, blob)
  removeEntity(world, blob)
  return blob
}

// 新建一团，并在某一格放上量。
export function seedBlob(world, blobArct, pos, amount) {
  if (!inCells(world.curLevel, pos) || !Number.isFinite(amount) || amount <= 0) return null
  const arct = arctsOf(world)?.[blobArct.kind] ?? blobArct
  const blob = createBlob(world, arct)
  addBlob(world, blob, pos, amount)
  return blob
}

// ---- 演化 ----------------------------------------------------------------

export const blobCategory = {
  category: 'blob',
  base: entityCategory,
  mount(arct, instance, runtime) {
    return runtime.scheduler.addEntity(
      instance,
      (actor) => runBlob(runtime, arct, instance, actor),
      { priority: ACT_PRIO.BLOB }
    )
  },
  meta(arct, require, ...args) {
    const inherited = entityCategory.meta(arct, require, ...args)
    return inherited ? { ...inherited, category: 'blob' } : null
  },
  display: { ...entityCategory.display, glyph: '≈', unicode: '≋', color: '#7fbf5f' }
}

// 默认扩散：只看自己这一团，按邻格平均、每格掉 1（floor），产出 diff。
export function diffuseDiff(world, blob) {
  const map = world.curLevel
  const touched = new Set(cellsOf(world, blob))
  for (const pos of [...touched]) {
    for (const near of neighbours(map, pos)) touched.add(near)
  }
  const diff = {}
  for (const pos of touched) {
    if (!inCells(map, pos) || tilePropsAt(map, pos).solid) continue
    const cur = amountAt(world, pos, blob.id)
    const near = neighbours(map, pos).filter((cell) => !tilePropsAt(map, cell).solid)
    const sum = cur + near.reduce((total, cell) => total + amountAt(world, cell, blob.id), 0)
    const next = Math.max(0, Math.floor(sum / (near.length + 1)) - 1)
    const delta = next - cur
    if (delta) diff[pos] = delta
  }
  return diff
}

// evolveBlob：让内容算 diff，引擎负责落账。没有 on_evolve 就用默认扩散。
export function evolveBlob(runtime, blobArct, blob) {
  if (!blob) return null
  const world = runtime.world
  const hook = blob.on_evolve ?? blobArct.on_evolve
  const diff = hook ? hook(blob, world) : diffuseDiff(world, blob)
  applyBlobDiff(world, blob, diff, blobArct.minAmount ?? MIN_AMOUNT)
  blob.volume = volumeOf(world, blob)
  blob.area = areaOf(world, blob)
  // 一格都不剩：这一团彻底消散，连同实体一起清掉。
  if (!blob.volume) {
    removeBlob(world, blob)
    return null
  }
  return blob
}

export function runBlob(runtime, blobArct, blob, actor) {
  const world = runtime.world
  // 场在别的层：这个实例退出调度，等回来时由 attachInstances 重挂。
  if (blob.level !== levelOf(world)) {
    actor.vanish()
    return
  }
  actor.spend(TICK)
  if (!evolveBlob(runtime, blobArct, blob)) actor.vanish()
}
