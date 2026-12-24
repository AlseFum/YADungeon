import { $hero, $mount, acquireItem, removeFromBag } from '../../engine/api/content.js'
import { createHeap, createItem, dropIntoHeap, findBagContaining, removeItem } from '../../engine/arct/index.js'

export const kind = key => `vanitas.${key}`
export const spec = (world, key) => world.runtime.content.arcts[kind(key)]
export const worn = (world, slot) => world.items[$hero(world)?.belongings[slot]]
export const relic = (world, i) => worn(world, 'artifact')?.relic === i
export const floor = world => world.curLevel.specials.find(s => s.type === 'vanitas')

// 专用袋里的材料也算持有；地上的物品与装备不能拿来炼金。
export const carried = (world, hero = $hero(world)) => (hero?.belongings.backpack ?? []).flatMap(id => {
  const item = world.items[id]
  return item.bag ? item.contents.map(key => world.items[key]) : [item]
})

export const takeOne = (world, hero, item) => {
  if (item.quantity > 1) {
    item.quantity--
    return
  }
  const container = findBagContaining(world, hero, item)
  if (container) container.contents = container.contents.filter(id => id !== item.id)
  else removeFromBag(world, hero, item)
  removeItem(world, item)
}

// 生成时只放置，运行时还要挂载。heap 是引擎丢弃命令创建的种类，也必须能读档。
export const scatter = (world, arcts, pos, key, fields, generating = false) => {
  const heap = world.curLevel.heaps[pos] ?? createHeap(world, arcts.heap, pos)
  const item = createItem(world, arcts[kind(key)], fields)
  dropIntoHeap(world, arcts, heap, item)
  if (!generating) {
    $mount(arcts, heap.kind, heap, world.runtime)
    $mount(arcts, item.kind, item, world.runtime)
  }
  return item
}

// 产物走正常收纳规则，满包不吞物品，也不挤出额外容量。
export const receive = (world, key, fields) => {
  const hero = $hero(world)
  const item = createItem(world, spec(world, key), fields)
  const onOverflow = item => {
    world.runtime.actions.inventory.dropNear({ item, origin: hero.pos })
    world.runtime.log(`没有空位，${item.display.name}留在了脚下。`)
  }
  if (!acquireItem(world, hero, item, { onOverflow })) onOverflow(item)
  else if (world.items[item.id]) $mount(world, item.kind, item, world.runtime)
}

export const setFate = (item, fate) => {
  const arct = Object.getPrototypeOf(item)
  item.cursed = fate === 'curse'
  item.blessed = fate === 'bless'
  const prefix = item.cursed ? '咒缚·' : item.blessed ? '祝福·' : ''
  item.display = { ...arct.display, name: prefix + (item.trueName ?? arct.display.name) }
}
