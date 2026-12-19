// original 包的共用动作：选目标格、点火、灭火、清瘴、挂状态、采集与种植。
// 只操作世界，不读 UI；目标格由调用方传入，缺省时走宿主的 app.select。
import {
  $arct, $mount, $plant, $statuses, arctsOf, adjacent, inCells, neighbours, passable, T
} from '../../engine/api/content.js'
import { KIND } from '../../engine/api/ports.js'
import {
  acquireItem, blobsOf, clearBlobCell, createItem, createPlant, createStatus,
  findBagForItem, bagLimitOf, isBagItem, removeItem, removePlant, removeStatus, seedBlob
} from '../../engine/arct/index.js'
import { label } from '../../engine/arct/display.js'

// ---------------------------------------------------------------- 目标格

// cellTarget(world, char, targetCell, title): Promise<Pos | null>
// 显式给了格就用；否则问宿主。无头局没有 app.select 时返回 null，不自己编目标。
export async function cellTarget(world, char, targetCell, title = '选一个格子') {
  if (Number.isInteger(targetCell)) return inCells(world.curLevel, targetCell) ? targetCell : null
  const app = world.runtime?.app
  if (typeof app?.select !== 'function') return null
  const answer = await app.select({ kind: KIND.CELL, title, from: char?.pos })
  return answer?.ok && Number.isInteger(answer.value) && inCells(world.curLevel, answer.value)
    ? answer.value
    : null
}

// chebyshev(a, b, map): 两格的切比雪夫距离
export const chebyshev = (map, a, b) =>
  Math.max(Math.abs((a % map.width) - (b % map.width)), Math.abs(Math.floor(a / map.width) - Math.floor(b / map.width)))

// ---------------------------------------------------------------- 火 / 气

// ignite(world, pos, sourceId): Blob | null —— 在 pos 放一团短时火焰。
// 与 core 的落点火一致：量 = ttl，due 挪到下一 tick，落点这一回合先能看见火。
export function ignite(world, pos, sourceId = null) {
  const arct = $arct(world, 'blob.fire')
  if (!arct || !inCells(world.curLevel, pos)) return null
  const blob = seedBlob(world, arct, pos, arct.ttl ?? 2)
  if (!blob) return null
  blob.sourceId = sourceId
  blob.due = (world.runtime?.scheduler?.now ?? 0) + 1
  $mount(arctsOf(world), 'blob.fire', blob, world.runtime)
  return blob
}

// seedGas(world, pos, kind, amount): Blob | null —— 在 pos 放一团场（毒囊的瘴气、泉眼等）。
export function seedGas(world, pos, kind, amount) {
  const arct = $arct(world, kind)
  if (!arct || !inCells(world.curLevel, pos)) return null
  const blob = seedBlob(world, arct, pos, amount)
  if (!blob) return null
  $mount(arctsOf(world), kind, blob, world.runtime)
  return blob
}

// blobsOf 只给实例；这里把它的覆盖格取出来。
const blobsOfCells = (world, blob) => {
  const out = []
  for (const [key, cell] of Object.entries(world.curLevel.blobs ?? {})) {
    if ((cell[blob.id] ?? 0) > 0) out.push(Number(key))
  }
  return out
}

// fireNear(world, pos, radius): { blob, cells }[] —— 当前层里覆盖到这一带的火。
const fireNear = (world, pos, radius) => {
  const map = world.curLevel
  return blobsOf(world, 'blob.fire')
    .map((blob) => ({ blob, cells: blobsOfCells(world, blob).filter((cell) => chebyshev(map, cell, pos) <= radius) }))
    .filter((entry) => entry.cells.length)
}

// extinguishFire(world, pos, radius): number —— 熄灭这一带的火，返回清掉的格数。
export function extinguishFire(world, pos, radius = 2) {
  let cleared = 0
  for (const { blob, cells } of fireNear(world, pos, radius)) {
    for (const cell of cells) if (clearBlobCell(world, blob, cell)) cleared++
  }
  return cleared
}

// clearGas(world, pos, radius, kind): number —— 清掉这一带的指定场（默认瘴气）。
export function clearGas(world, pos, radius = 2, kind = 'blob.miasma') {
  const map = world.curLevel
  let cleared = 0
  for (const blob of blobsOf(world, kind)) {
    for (const cell of blobsOfCells(world, blob)) {
      if (chebyshev(map, cell, pos) <= radius && clearBlobCell(world, blob, cell)) cleared++
    }
  }
  return cleared
}

// burnTerrain(world, pos): number —— 火源旁边能烧的地形变成灰地：木栅、高草。
// 火本身不扩散，但贴着火的易燃地形照样会被引燃。
export function burnTerrain(world, pos) {
  const map = world.curLevel
  let burnt = 0
  for (const cell of [pos, ...neighbours(map, pos, true)]) {
    if (!inCells(map, cell)) continue
    const tile = map.grid[cell]
    if (tile !== T.FENCE && tile !== T.TALL_GRASS) continue
    map.grid[cell] = T.ASH
    burnt++
  }
  return burnt
}

// ---------------------------------------------------------------- 状态

// raiseStatus(world, char, kind, state): Status | null —— 已有同类状态就刷新，不叠成两份。
export function raiseStatus(world, char, kind, state = {}) {
  if (!char) return null
  const existing = $statuses(world, char).find((status) => status.kind === kind)
  if (existing) {
    for (const [key, value] of Object.entries(state)) {
      // 时长和层数只增不减：重复触发不该把更长的控制缩短。
      if (key === 'ttl' || key === 'layers') existing[key] = Math.max(existing[key] ?? 0, value)
      else existing[key] = value
    }
    return existing
  }
  const arct = $arct(world, kind)
  if (!arct) return null
  const status = createStatus(world, arct, char, state)
  $mount(arctsOf(world), kind, status, world.runtime)
  return status
}

export function clearStatus(world, char, kind) {
  const status = $statuses(world, char).find((entry) => entry.kind === kind)
  if (!status) return false
  removeStatus(world, status)
  return true
}

// ---------------------------------------------------------------- 背包

const bagOf = (hero) => hero?.belongings?.backpack ?? []

// 普通背包和专用背包里的所有随身物品。炼金材料、种子经常会被自动收进专用背包。
const carriedItems = (world, hero) => {
  const items = []
  for (const id of bagOf(hero)) {
    const item = world.items?.[id]
    if (!item) continue
    items.push(item)
    if (!isBagItem(item)) continue
    for (const inner of item.contents ?? []) {
      const nested = world.items?.[inner]
      if (nested) items.push(nested)
    }
  }
  return items
}

const removeCarriedItem = (world, hero, item) => {
  if (bagOf(hero).includes(item.id)) {
    hero.belongings.backpack = bagOf(hero).filter((id) => id !== item.id)
    return
  }
  for (const id of bagOf(hero)) {
    const container = world.items?.[id]
    if (isBagItem(container) && container.contents?.includes(item.id)) {
      container.contents = container.contents.filter((entry) => entry !== item.id)
      return
    }
  }
}

// bagCount(world, hero, kind): number
export function bagCount(world, hero, kind) {
  return carriedItems(world, hero)
    .filter((item) => item.kind === kind)
    .reduce((sum, item) => sum + (item.quantity ?? 1), 0)
}

// 返回 acquireItem 会并入的第一堆。合并后新建的临时物品会消失。
const stackFor = (world, hero, arct) => arct.stackable && carriedItems(world, hero)
  .find(item => item?.kind === arct.kind && (item.level ?? 0) === (arct.level ?? 0)
    && !!item.cursed === !!arct.cursed && (item.quantity ?? 1) < arct.stackable)

// canAdd(world, hero, kind, inputs): boolean —— 满包时仍要求已有同类堆。
// acquireItem 没有溢出处理时还需要空位，炼制可用扣料腾出的格子，采集则没有。
export function canAdd(world, hero, kind, inputs = []) {
  const arct = $arct(world, kind)
  if (!arct) return false
  const bag = bagOf(hero)
  const capacity = bagLimitOf(world, hero)
  if (bag.length < capacity) return true
  if (findBagForItem(world, hero, arct)) return true
  if (!stackFor(world, hero, arct)) return false
  // 与 consumeMaterials 一样从前往后扣，只有整堆用完才会腾出一格。
  const remaining = new Map(inputs.map(entry => [entry.kind, entry.quantity]))
  let slots = bag.length
  for (const id of bag) {
    const item = world.items[id]
    const need = remaining.get(item?.kind)
    if (!(need > 0)) continue
    const left = need - (item.quantity ?? 1)
    remaining.set(item.kind, left)
    if (left >= 0) slots--
  }
  return slots < capacity
}

// addToBag(world, hero, kind): Item | null
export function addToBag(world, hero, kind) {
  const arct = $arct(world, kind)
  if (!arct || !canAdd(world, hero, kind)) return null
  const stack = stackFor(world, hero, arct)
  const item = createItem(world, arct, {})
  if (!acquireItem(world, hero, item)) {
    removeItem(world, item)
    return null
  }
  if (world.items[item.id] !== item) return stack
  $mount(world, kind, item, world.runtime)
  return item
}

// consumeMaterials(world, hero, kind, quantity): boolean —— 按数量扣材料，不够就整笔不动。
export const consumeMaterials = (world, hero, kind, quantity) => {
  if (bagCount(world, hero, kind) < quantity) return false
  let left = quantity
  for (const item of carriedItems(world, hero)) {
    if (item.kind !== kind || left <= 0) continue
    const have = item.quantity ?? 1
    if (have > left) {
      item.quantity = have - left
      left = 0
      break
    }
    left -= have
    removeCarriedItem(world, hero, item)
    removeItem(world, item)
  }
  return left === 0
}

export const takeFromBag = consumeMaterials // 兼容引用原版内部助手的旧包

// ---------------------------------------------------------------- 种植 / 采集

// plantSeed(world, char, seedKind, plantKind, targetCell, title): Promise<boolean>
// 种子种在相邻的空格里；不合法就不扣种子（use 只在成功时消耗）。
export async function plantSeed(world, char, seedKind, plantKind, targetCell, title) {
  const map = world.curLevel
  const pos = await cellTarget(world, char, targetCell, title ?? '种到哪一格？')
  if (!Number.isInteger(pos)) return false
  if (!adjacent(map, char.pos, pos)) {
    world.runtime?.log?.('太远了，种子要种在身边。')
    return false
  }
  if (!passable(map, pos) || map.plants?.[pos] || map.entities?.[pos] || map.heaps?.[pos] || map.ground?.[pos]) {
    world.runtime?.log?.('这里种不下。')
    return false
  }
  const arct = $arct(world, plantKind)
  const plant = arct ? createPlant(world, arct, pos) : null
  if (!plant) {
    world.runtime?.log?.('这里种不下。')
    return false
  }
  // 人工种下的植物只提供踩踏效果，不能再采出种子（否则种子可以无限翻倍）。
  plant.planted = true
  $mount(world, plantKind, plant, world.runtime)
  world.runtime?.log?.(`种下了${label(plant)}。`)
  return true
}

// harvestPlant(world, char, plant): boolean —— 摘走一株植物，种子由调用方发。
export function harvestPlant(world, plant) {
  if (!plant) return false
  removePlant(world, plant)
  return true
}

// plantAt(world, pos): Plant | null
export const plantAt = (world, pos) => $plant(world, pos)
