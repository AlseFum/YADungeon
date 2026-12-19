// 组件和画布共用的引擎接口。单独导出以便渲染模块在无 Vue 的环境下运行。
export { COMMAND, REASON } from '../../engine/api/command.js'
export {
  T, TILE_VISUAL, cellAt, damageRange, findPath, hasTrait, idx, inventoryOf, label,
  neighbours, passable, statusesOf, usageOf, xOf, yOf,
  bagCapacityOf, bagContentsOf, bagLimitOf, carriedBagsOf, findBagForItem, isBagItem
} from '../../engine/api/query.js'
export { vfxTake } from '../../engine/api/ports.js'
export { traceGeneration } from '../../engine/api/index.js'
