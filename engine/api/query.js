// 返回的世界对象沿用引擎引用，客户端只读。按需查询，渲染时无需复制整张地图。
import { $hero } from '../world/ref.js'
import { inCells } from '../world/map/index.js'
import { bagCapacityOf, bagContentsOf, bagLimitOf, findBagForItem, isBagItem } from '../arct/item.js'

export { $hero as heroOf, $statuses as statusesOf, $blobs as blobsAt } from '../world/ref.js'
export { label } from '../arct/display.js'
export { hasTrait } from '../arct/trait.js'
export { usageOf } from '../facet/usage.js'
export { damageRange } from '../systems/combat.js'
export { adjacent, findPath, idx, neighbours, xOf, yOf } from '../world/map/index.js'
export { T, TILE_VISUAL, passable } from '../world/map/terrain.js'
export { canSee } from '../world/map/vision.js'

export const itemOf = (world, id) => world?.items?.[id] ?? null

// inventoryOf(world, char?): Item[] —— 背包原顺序，不含已装备物品。
export const inventoryOf = (world, char = $hero(world)) =>
  (char?.belongings?.backpack ?? []).map((id) => itemOf(world, id)).filter(Boolean)

// 携带的专用背包，以及某个背包里的物品。Web 背包面板按这些数据生成标签页。
export { bagCapacityOf, bagContentsOf, bagLimitOf, findBagForItem, isBagItem }
export const carriedBagsOf = (world, char = $hero(world)) => inventoryOf(world, char).filter(isBagItem)

// cellAt(world, pos): 当前层格子信息，越界返回 null。实体槽既可以是引用也可以是 id。
export function cellAt(world, pos) {
  const map = world?.curLevel
  if (!map || !inCells(map, pos)) return null
  const raw = map.entities?.[pos]
  const id = raw?.id ?? raw
  return {
    pos, tile: map.grid[pos], entity: id == null ? null : world.entities[id] ?? null,
    ground: map.ground?.[pos] ?? null, heap: map.heaps?.[pos] ?? null
  }
}
