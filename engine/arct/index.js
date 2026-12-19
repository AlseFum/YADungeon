import { Category, declareCategory } from './category.js'
import { ArctScope } from './scope.js'
import { entityCategory, createInstance } from './entity.js'
import { itemCategory } from './item.js'
import { heapCategory } from './heap.js'
import { charCategory, runTurn, removeChar, hurt, mayDie, mayVanish, hpOf, maxHpOf, isAlive, isActive } from './char.js'
import { blobCategory } from './blob.js'
import { plantCategory } from './plant.js'
import { statusCategory, runStatus, removeStatus, broadcastStatus } from './status.js'
import { heroDefinition } from './hero.js'

// 内建类别统一在入口注册；category.js 本身不加载具体类别。
for (const category of [entityCategory, itemCategory, heapCategory, charCategory, blobCategory, plantCategory, statusCategory]) {
  declareCategory(category)
}

export { Category, declareCategory, ArctScope }
export { createInstance }
export { traitsOf, hasTrait, traitValue, addTrait, removeTrait, normalizeTraits } from './trait.js'
export { runTurn, removeChar, hurt, mayDie, mayVanish, hpOf, maxHpOf, isAlive, isActive }
export { runBlob, diffuseDiff, evolveBlob, amountAt, volumeOf, areaOf, cellsOf, addBlob, applyBlobDiff, blobsOf } from './blob.js'
export { runStatus, removeStatus, broadcastStatus }
export { heroDefinition }

// 类别自己的实例工厂 / 世界操作：以前在 systems/*，现在跟类别放在一起。
export { spawnEntity, removeEntity, mountEntity } from './entity.js'
export { createChar } from './char.js'
export {
  createItem, removeItem, acquireItem, give, equip, unequip, use, storeInBag, takeFromBag, removeFromBag,
  isBagItem, bagCapacityOf, bagLimitOf, bagAcceptsItem, bagContentsOf, findBagForItem, findBagContaining, grabBagItems
} from './item.js'
export { createHeap, destroyHeap, dropIntoHeap, removeFromHeap, peekHeap, openHeap, triggerHeapEvent } from './heap.js'
export { createPlant, removePlant, witherPlant, triggerPlant, triggerPlantAt } from './plant.js'
export { createBlob, removeBlob, seedBlob, clearBlobCell, clearBlob, blobsAt } from './blob.js'
export { createStatus } from './status.js'
