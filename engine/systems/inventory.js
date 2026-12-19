import { HEAP, createHeap, dropIntoHeap, peekHeap, removeFromHeap } from '../arct/heap.js'
import { acquireItem, findBagContaining, removeFromBag, removeItem, resolveItem, use } from '../arct/item.js'
import { label } from '../arct/display.js'
import { neighbours } from '../world/map/index.js'
import { passable } from '../world/map/terrain.js'
import { arctsOf, $mount } from '../world/ref.js'

import { STOP } from '../../lib/pipeline.js'
import { defineSystem } from '../runtime/system.js'

const inventory = defineSystem({
  name: 'inventory',
  asyncActions: ['use'],
  fields: ['gold', 'bagCapacity', 'hero.belongings'],
  commands: {
    use: [['use:check', checkUse]],
    pickup: [['pickup:check', checkPickup]],
    drop: [['drop:check', checkDrop]]
  },
  bind: (hero, intent, world) => ({
    hero, pos: intent.pos, itemId: intent.itemId, item: resolveItem(world, intent.itemId)
  }),
  actions: {
    use: [['use:item', useItem]],
    pickup: [
      ['pickup:heap', collectHeap],
      ['pickup:ground', collectGround],
      ['pickup:after']
    ],
    dropNear: [['dropNear:place', placeNearby]],
    drop: [['drop:place', dropFromBag]]
  }
})
export default inventory

// 物品规则保留在 arct/item.js。命令只传 ID，执行时再取当前世界的实例。
export { give, acquireItem, equip, unequip, use, storeInBag, takeFromBag } from '../arct/item.js'

function checkUse(ctx) {
  const { world, actor, payload } = ctx
  const { itemId, targetId, targetCell, usage } = payload
  const item = world.items[itemId]
  if (!item) return STOP
  const denied = item.canUse?.(item, world, { char: actor, usage })
  if (typeof denied === 'string') {
    return ctx.reject(denied)
  }
  ctx.intent = { type: 'use', itemId, targetId, targetCell, usage }
}

async function useItem(ctx) {
  const { targetId, targetCell, usage } = ctx.intent ?? ctx
  ctx.result = await use(ctx.world, ctx.hero, ctx.item ?? ctx.itemId, { targetId, targetCell, usage })
}

function checkPickup(ctx) {
  const pos = Number.isInteger(ctx.payload.pos) ? ctx.payload.pos : ctx.actor.pos
  if (!Number.isInteger(pos)) return STOP
  const map = ctx.world.curLevel
  const ground = map.ground?.[pos]
  const pickable = ground != null && (typeof ground !== 'object' || ground.pickable !== false)
  if (!map.heaps?.[pos]?.items?.length && !pickable) {
    return ctx.reject('脚下没有可拾取的东西')
  }
  ctx.intent = { type: 'pickup', pos }
}

function checkDrop(ctx) {
  const { itemId } = ctx.payload
  if (!ctx.world.items[itemId]) return STOP
  ctx.intent = { type: 'drop', itemId }
}

const HEAP_ARCTS = { [HEAP.kind]: HEAP }
// 地面堆的 arct 从会话 Content 取（pack 声明的 heap 也能走 on_drop/on_pickup/on_exhaust）。
const heapArcts = (world) => arctsOf(world) ?? HEAP_ARCTS

// 拾取播报：名字取内容的 display.name；成堆 / 货币带上数量，比如「捡到了药水 x2」。
const logPickup = (world, item, count = item?.quantity ?? 1) => {
  const amount = Number.isFinite(count) && count > 1 ? ` x${count}` : ''
  world.runtime?.log?.(`捡到了${label(item)}${amount}`)
}

function placeItem(world, item, pos) {
  const heap = world.curLevel.heaps[pos] ?? createHeap(world, HEAP, pos)
  const placed = dropIntoHeap(world, heapArcts(world), heap, item)
  // 运行时新放置的物品 / 堆也遵守 arct 自己的挂载策略；已在背包里的实例会被去重。
  $mount(world, item.kind, item, world.runtime)
  $mount(world, heap.kind, heap, world.runtime)
  return placed
}

// 拾取该格整堆：货币入 world.gold，其余进背包
// pickUp(world: World, hero: Char, pos: Pos): boolean
export const pickUp = (world, hero, pos) => inventory.run('pickup', world, { hero, pos })

function collectHeap(ctx) {
  const { world, hero, pos } = ctx
  const heap = world.curLevel.heaps[pos]
  const arcts = heapArcts(world)
  // 地面堆：逐件取，peek 决定顺序；自定义 on_pickup 可以拒收/改行为，取空后触发 on_exhaust。
  if (heap?.items?.length) {
    while (heap.items.length) {
      const item = peekHeap(world, arcts, heap)
      if (!item) break
      let taken = false
      let movedToGround = false
      // 播报数量取「拿之前」的：并入既有堆叠后 item.quantity 会被清零。
      const count = item.currency ? (item.amount ?? 1) : (item.quantity ?? 1)
      const take = () => {
        if (taken) return false
        if (item.currency) {
          world.gold = (world.gold ?? 0) + (item.amount ?? 1)
          removeItem(world, item)
        } else if (!acquireItem(world, hero, item, {
          onOverflow: (leftover) => {
            removeFromHeap(world, arcts, heap, item)
            dropNear(world, leftover, hero.pos)
            movedToGround = true
          }
        })) return false
        if (!movedToGround) removeFromHeap(world, arcts, heap, item)
        taken = true
        logPickup(world, item, count)
        return true
      }
      const pickup = heap?.on_pickup
      if (pickup) pickup(heap, world, { actor: hero, item, take })
      else take()
      if (!taken) break
      ctx.result = true
    }
  }
}

function collectGround(ctx) {
  const { world, hero, pos } = ctx
  const map = world.curLevel
  // 地面散件：map.ground 直接放 item，不是 heap；以前只查 heaps，所以踩在散件上按 g 什么都捡不到。
  // pickable === false 的是地面机关 / 景观（陷阱、可踩踏物），不能捡进背包。
  const raw = map.ground?.[pos]
  const item = raw == null ? null : typeof raw === 'object' ? raw : world.items?.[raw]
  if (item && item.pickable !== false) {
    let taken = false
    const count = item.currency ? (item.amount ?? 1) : (item.quantity ?? 1)
    if (item.currency) {
      world.gold = (world.gold ?? 0) + (item.amount ?? 1)
      removeItem(world, item)
      taken = true
    } else {
      taken = acquireItem(world, hero, item, {
        onOverflow: (leftover) => dropNear(world, leftover, hero.pos)
      })
    }
    if (taken) {
      delete map.ground[pos]
      ctx.result = true
      logPickup(world, item, count)
    }
  }
}

// 将物品落到 origin 附近的可通行地面；优先原地，其次八邻格。
// 调用方需先把它从原容器 / 货摊移除，避免同一 id 同时出现在两处。
// dropNear(world: World, item: Item, origin: Pos): boolean
export const dropNear = (world, item, origin) => inventory.run('dropNear', world, { item, origin })

function placeNearby(ctx) {
  const { world, item, origin } = ctx
  if (!item || !Number.isInteger(origin)) return
  const map = world.curLevel
  const pos = [origin, ...neighbours(map, origin, true)].find((cell) => passable(map, cell)) ?? origin
  ctx.result = placeItem(world, item, pos)
}

// 丢背包里的一件到脚下
// drop(world: World, hero: Char, item: Item | Id): boolean
export const drop = (world, hero, item) => {
  const target = resolveItem(world, item)
  return !!target && inventory.run('drop', world, { hero, item: target, itemId: target.id })
}

function dropFromBag(ctx) {
  const { world, hero } = ctx
  const item = resolveItem(world, ctx.item ?? ctx.itemId)
  if (!item) return
  const itemId = item.id
  const bag = hero?.belongings?.backpack
  const container = bag?.includes(itemId) ? null : findBagContaining(world, hero, item)
  if (!bag?.includes(itemId) && !container) return
  if (!placeItem(world, item, hero.pos)) return
  if (bag?.includes(itemId)) removeFromBag(world, hero, item)
  else container.contents = container.contents.filter((id) => id !== itemId)
  ctx.result = true
}
