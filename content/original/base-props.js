import { adjacent, applyDamage, arctsOf, pickUp, TYPE } from '../../engine/api/content.js'
import { openHeap, removeStatus } from '../../engine/arct/index.js'

const chest = {
  occupies: true,
  on_bump(heap, world, { actor }) {
    const map = world.curLevel
    if (actor.id !== world.heroId || !adjacent(map, actor.pos, heap.pos)) return
    if (heap.on_open && !openHeap(world, arctsOf(world), heap, actor)) return
    if (map.heaps[heap.pos]) pickUp(world, actor, heap.pos)
  }
}

// 地面堆：箱子打开后换成 heap.open。
export const HEAPS = {
  'heap.chest': {
    ...chest,
    display: { texture: 'original.items#chest', name: '箱子', glyph: '(', unicode: '📦', color: '#d8ba72' },
    on_open(heap, world, { transform }) { transform?.('heap.open') },
    on_pickup(heap, world, { take }) { take?.() }
  },

  'heap.open': {
    ...chest,
    display: { texture: 'original.items#open', name: '打开的箱子', glyph: ')', unicode: '📭', color: '#b8a06a' }
  }
}

// 植物：踩上去触发。
export const PLANTS = {
  'plant.spike': {
    display: { texture: 'original.features#wornDart', name: '尖刺', glyph: '^', unicode: '✳', color: '#d06a6a' },
    on_activate(plant, world, { char }) {
      if (char) applyDamage(world, char, 4, { type: TYPE.PHYSICAL })
      world.runtime?.log?.('尖刺扎了一下')
      return true
    }
  }
}

// 状态：ownerId 指向宿主，owner 决定它跟着谁走（见 world 的 scopeOf）。
export const STATUSES = {
  'status.poison': {
    ttl: 3,
    display: { texture: 'original.buffs#poison', name: '中毒', glyph: '~', unicode: '☠', color: '#8edce8' },
    on_attach(status, world) { world.runtime?.log?.('中毒了') },
    on_tick(status, world, { char, actor }) {
      applyDamage(world, char, 1, { type: TYPE.POISON })
      status.ttl -= 1
      if (status.ttl <= 0) {
        removeStatus(world, status)
        actor.vanish()
      }
    },
    on_detach(status, world) { world.runtime?.log?.('毒性退了') }
  },

  // 战栗：手脚发抖，每攻击一次就在裁决阶段被拦下、消耗一层，这一回合就这样烧掉。
  // 只拦攻击，不拦移动——它还在挪，只是兵器挥不出去。
  // 层数耗尽才解除；战栗本身不随时间衰减（on_tick 只是 status 的挂载契约）。
  // kind 仍叫 status.stun：换显示名不动 id，老存档里已经挂着的状态不至于失效。
  'status.stun': {
    layers: 2,
    display: { texture: 'original.buffs#paralysis', name: '战栗', glyph: '~', unicode: '💫', color: '#c8a6e8' },
    on_attach(status, world) {
      world.runtime?.log?.(`战栗：接下来 ${status.layers ?? 0} 次攻击会打空`)
    },
    on_adjudicate(status, world, { action }) {
      if (action?.type !== 'attack') return
      const left = (status.layers ?? 0) - 1
      status.layers = left
      world.runtime?.log?.(left > 0 ? `战栗：手抖，这一下没打出去（剩 ${left} 层）` : '战栗：手抖，这一下没打出去，缓过来了')
      if (left <= 0) removeStatus(world, status)
      return false
    },
    on_tick() {},
    on_detach(status, world) { world.runtime?.log?.('战栗退了') }
  }
}
