// 内容包使用的规则和装配助手。不能从这里导入 api/index.js，否则会反向加载 core。
export { defineSystem } from '../runtime/system.js'
export { generalRng } from '../runtime/rng.js'
export { STOP, GOTO, emit } from '../../lib/pipeline.js'
export { definePack } from '../packs/index.js'
export { SUM, PRODUCT, MAX, MIN, FIRST, UNION } from '../../lib/facet.js'
export { declareUsage, usageOf } from '../facet/usage.js'
export { applyDamage, proc, TYPE } from '../runtime/damage.js'
export { vfxEmit } from '../runtime/vfxqueue.js'
export { drawLoot } from '../loot.js'
export { give, acquireItem, equip, unequip, use, removeFromBag, storeInBag, takeFromBag } from '../arct/item.js'
export { $arct, $hero, $id, $mount, $unmount, $plant, $statuses, arctsOf } from '../world/ref.js'
export { adjacent, idx, inCells, neighbours, xOf, yOf } from '../world/map/index.js'
export { T, passable, tilePropsAt, defineTerrain } from '../world/map/terrain.js'
export { canSee, sightOf } from '../world/map/vision.js'
export { registerDecorate, registerLayout, registerRoom } from '../world/map/gen/registry.js'
export { turn, performIntent } from '../systems/command.js'
export {
  attack, move, talk, drop, pickUp, placeEntity, stairsHero, throwEffect, walkable, wander,
  doAttack, doMove, doTalk // 兼容旧内容包
} from '../systems/index.js'
