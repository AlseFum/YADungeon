/*
  engine 全功能展示（不是测试）。

  内容来自 content 的 core（assemble 编译），showcase 只在它上面补几个演示用的 arct：
  NPC / 容器 / react 物 / blob / 守护。Quokka 里直接打开本文件，或 node test/engine-showcase.js。

  小节顺序：地图、物品、traits/usage/facet、交谈、地面堆、植物、战斗、状态、使用/投掷、blob、
  掉落/meta、app.select、换层与存档。
*/

import { assemble } from '../api/index.js'
import {
  createChar, createItem, give, equip, unequip, use, storeInBag, takeFromBag,
  createHeap, dropIntoHeap, openHeap, triggerHeapEvent, createPlant,
  seedBlob, evolveBlob, volumeOf, areaOf, cellsOf, createStatus, removeStatus, runStatus,
  isAlive, mayVanish, traitsOf, traitValue
} from '../arct/index.js'
import { usageOf } from '../facet/usage.js'
import { PRODUCT, createFacets } from '../../lib/facet.js'
import { on } from '../../lib/pipeline.js'
import { TYPE, applyDamage } from '../runtime/damage.js'
import { handle } from '../runtime/action.js'
import { passable } from '../world/map/terrain.js'
import { xOf, yOf, neighbours } from '../world/map/index.js'
import { observe, knowledgeAt, canSee } from '../world/map/vision.js'
import { drawLoot } from '../loot.js'
import { generalRng } from '../runtime/rng.js'
import { vfxTake } from '../runtime/vfxqueue.js'
import { printMap, entitiesText } from '../helper.js'
import { $blobs, $mount, $owner } from '../world/ref.js'
import {
  attack, damageRange, talk, walkable,
  placeEntity, pickUp, drop, throwEffect, teleport, stairsHero, travelFloor
} from '../systems/index.js'

// ================================================================ app

const POSITION = 'position'
const ITEM = 'item'
const OPTION = 'option'
const chosen = (value) => ({ ok: true, value })
const cancelled = (reason = 'cancel') => ({ ok: false, reason })

function createHeadlessApp() {
  const queue = []
  const logs = []
  const firstAllowed = (args) => args.allowed?.[0] ?? args.options?.map((option) => option.value)[0] ?? null
  const toResult = async (anything, kind, args) => {
    const value = typeof anything === 'function' ? await anything(kind, args) : anything
    if (value && typeof value === 'object' && 'ok' in value) return value
    if (value == null) return cancelled()
    return chosen(value)
  }
  const app = {
    logs,
    prepareSelect(anything) { queue.push(anything); return app },
    async select(request = {}) {
      const { kind, ...args } = request
      const result = await toResult(queue.length ? queue.shift() : firstAllowed(args), kind, args)
      console.log(`  app.select(${kind}) ->`, result)
      return result
    },
    log(text) { logs.push(text) }
  }
  return app
}

const app = createHeadlessApp()

// ================================================================ content（content 的 core）

const runtime = assemble({ app })
const content = runtime.content
const arcts = content.arcts

// showcase 追加：core 里没有的 arct，用来演示 blob / 容器 / react / 守护 / NPC。
const guideArct = arcts.declare('char', 'npc.guide', {
  maxHp: 10,
  display: { name: '向导', glyph: 'n', unicode: '🧙', color: '#8ec5ff' },
  chooseAction() { return null },
  performAction() { return true },
  on_bump(guide, world) { world.runtime?.log?.('向导点了点头') }
})

const pouchArct = arcts.declare('item', 'item.pouch', {
  capacity: 3, contents: [], acceptedKinds: ['item.potion'], value: 2,
  display: { name: '药袋', glyph: '(', unicode: '👝', color: '#c9a06a' }
})

const emberArct = arcts.declare('item', 'item.ember', {
  react: ['burn'], value: 1, burnTo: 'item.ash',
  display: { name: '余烬', glyph: '.', unicode: '✦', color: '#e08040' },
  on_burn(item, world) { world.runtime?.log?.(`${item.kind} 烧掉了`) }
})

const fireBlobArct = arcts.declare('blob', 'blob.fire', {
  display: { name: '火', glyph: '≈', unicode: '🔥', color: '#e05a2a' },
  // 只返回 diff：自己占的每格烧掉 1。
  on_evolve(blob, world) {
    const diff = {}
    for (const pos of cellsOf(world, blob)) diff[pos] = -1
    return diff
  }
})

const wardArct = arcts.declare('status', 'status.ward', {
  display: { name: '守护', glyph: 'o', unicode: '◇', color: '#b8d8ff' },
  on_tick(status, world, { actor }) { status.ttl -= 1; if (status.ttl <= 0) removeStatus(world, status) },
  on_dying(status, world) {
    const char = $owner(world, status)
    if (char) char.hp = 1
    removeStatus(world, status)
    world.runtime?.log?.('守护挡下致命伤')
    return true
  }
})

// core 的 kind 取出来，下面各段按名字用。
const heroArct = arcts['hero']
const ratArct = arcts['mob.rat']
const slimeArct = arcts['mob.slime']
const swordArct = arcts['item.sword']
const armorArct = arcts['item.armor']
const potionArct = arcts['item.potion']
const goldArct = arcts['item.gold']
const bombArct = arcts['item.bomb']
const chestArct = arcts['heap.chest']
const spikeArct = arcts['plant.spike']
const poisonArct = arcts['status.poison']

// 护甲减伤：演示 damage 总线（core 不自带这条监听器）。
on(content.hooks, 'damage:reduce', (ctx) => {
  if (ctx.type !== TYPE.PHYSICAL) return
  const hero = ctx.world?.entities[ctx.world.heroId]
  if (ctx.target !== hero) return
  const armor = ctx.world.items[hero.belongings?.body]
  if (!armor?.armor) return
  const cut = Math.min(ctx.amount, armor.armor)
  ctx.amount -= cut
  ctx.absorbed += cut
})

// ================================================================ runtime + 地图

runtime.newRun({ seed: 21 })
const world = runtime.world

const map = world.curLevel
const hero = createChar(world, heroArct, {})
world.heroId = hero.id
placeEntity(world, hero, map.entrance)
$mount(arcts, 'hero', hero, runtime)
observe(world)

// 找一个还没被占用的可通行格，优先离英雄近的。
const used = new Set([hero.pos])
function freeCell() {
  const hx = xOf(map, hero.pos)
  const hy = yOf(map, hero.pos)
  const cells = []
  for (let pos = 0; pos < map.grid.length; pos++) {
    if (used.has(pos) || !passable(map, pos)) continue
    if (map.entities[pos] || map.heaps[pos] || map.plants[pos]) continue
    cells.push(pos)
  }
  cells.sort((a, b) =>
    (Math.abs(xOf(map, a) - hx) + Math.abs(yOf(map, a) - hy)) -
    (Math.abs(xOf(map, b) - hx) + Math.abs(yOf(map, b) - hy)))
  const pos = cells[0] ?? null
  if (pos != null) used.add(pos)
  return pos
}

console.log('一、地图与视野')
console.log('  房间数 / 地形数 =', map.rooms?.length, new Set(map.grid).size)
console.log('  entrance / exit =', map.entrance, map.exit)
console.log('  可见 / 已探索   =', map.visible.filter(Boolean).length, map.visited.filter(Boolean).length)
console.log('  英雄脚下知识    =', knowledgeAt(map, hero.pos), '可看见出口 =', canSee(map, hero.pos, map.exit))
console.log('\n  英雄附近：')
printMap(world, { x: xOf(map, hero.pos) - 6, y: yOf(map, hero.pos) - 4, w: 13, h: 9 })
console.log('  实体：\n' + entitiesText(world))

// ================================================================ 背包 / 装备 / 容器

const sword = give(world, hero, swordArct)
const armor = give(world, hero, armorArct)
equip(world, hero, sword)
equip(world, hero, armor)
const unequipped = unequip(world, hero, 'body')
const reequipped = equip(world, hero, armor)
const pouch = give(world, hero, pouchArct, { contents: [] })
const potion = give(world, hero, potionArct)
const stored = storeInBag(world, hero, pouch, potion)
const taken = takeFromBag(world, hero, pouch, potion)

console.log('\n二、物品与装备')
console.log('  weapon / body    =', hero.belongings.weapon, hero.belongings.body)
console.log('  伤害区间         =', damageRange(world, hero))
console.log('  卸下 / 重装      =', unequipped, reequipped)
console.log('  药袋存取         =', stored, taken, pouch.contents.length)

// ================================================================ traits / usage / facet

const ember = createItem(world, emberArct)
const bombItem = give(world, hero, bombArct)
const ration = give(world, hero, arcts['item.ration'])

// 标签只是标签：throwable / food 自己不写 usage，动词是 facet 查询并出来的。
const usageText = (item) => JSON.stringify(usageOf(item, { world, char: hero }))

// 参数（burnTo 这种）是普通字段，沿同一条原型链取，不塞进 traits。
const emberBurnTo = traitValue(ember, 'burnTo', '（未设置）')

// 一个注册表只回答自己的查询，另起一个不会和 engine 的 usage 打架；
// 但引擎不会来读它 —— 要让引擎真的按这条 query 算，得在 engine/facet/ 里声明。
const showcaseFacets = createFacets({ traitsOf })
showcaseFacets.defineFacet({ name: 'flammable', answers: ['fireVulnerability'], resolve: () => 1.5 })
showcaseFacets.defineFacet({
  name: 'wet',
  answers: ['fireVulnerability'],
  resolve: (obj, params) => (params?.soggy ? 0.3 : 0.6)
})
const fireVulnerabilityOf = showcaseFacets.defineQuery('fireVulnerability', PRODUCT)

console.log('\n三、traits / usage / facet')
console.log('  armor 的标签     =', [...traitsOf(armor)].sort())
console.log('  bomb / ration    =', usageText(bombItem), usageText(ration), 'potion =', usageText(potion))
console.log('  ember.burnTo     =', emberBurnTo)
console.log('  火伤倍率         =', fireVulnerabilityOf(armor),
            fireVulnerabilityOf({ traits: ['flammable', { name: 'wet', soggy: true }] }))
console.log('  逐条来源         =', JSON.stringify(fireVulnerabilityOf.explain(armor)))

// ---- 交谈 ----

const guide = createChar(world, guideArct, {})
placeEntity(world, guide, freeCell())
const talked = await talk(world, hero, guide)

console.log('\n四、交谈')
console.log('  向导对话         =', talked, app.logs.at(-1))

// ================================================================ 地面堆 / 货币 / 丢弃拾取

const dropped = give(world, hero, potionArct)
const didDrop = drop(world, hero, dropped)
const didPick = pickUp(world, hero, hero.pos)

const chestPos = freeCell()
const chest = createHeap(world, chestArct, chestPos)
const goldItem = createItem(world, goldArct, { amount: 25 })
dropIntoHeap(world, arcts, chest, goldItem)
dropIntoHeap(world, arcts, chest, createItem(world, emberArct))
chest.locked = true
const chestLocked = openHeap(world, arcts, chest, hero)
chest.locked = false
const chestOpened = openHeap(world, arcts, chest, hero)
const openedChest = map.heaps[chestPos]
const heapKinds = openedChest.items.map((id) => world.items[id]?.kind)
triggerHeapEvent(world, arcts, openedChest, 'burn')
const goldBefore = world.gold ?? 0
pickUp(world, hero, chestPos)

console.log('\n五、地面堆')
console.log('  drop / pickUp    =', didDrop, didPick)
console.log('  锁定 / 打开      =', chestLocked, chestOpened)
console.log('  堆里的 kind      =', heapKinds)
console.log('  金币             =', goldBefore, '->', world.gold, '箱子还在 =', !!map.heaps[chestPos])

// ================================================================ 植物 / 移动 / 回合

const moveTo = neighbours(map, hero.pos).find((pos) => walkable(world, pos))
createPlant(world, spikeArct, moveTo)
const plantBefore = !!map.plants[moveTo]
hero.intent = { type: 'move', to: moveTo }
const moved = await handle(heroArct, hero, world)

console.log('\n六、植物与移动')
console.log('  放置 / 踩中      =', plantBefore, moved, '植物已消失 =', !map.plants[moveTo])

// ================================================================ 战斗 / 伤害管线

const ratPos = freeCell()
const rat = createChar(world, ratArct, {})
placeEntity(world, rat, ratPos)
const hpBefore = hero.hp
const damage = applyDamage(world, hero, 10, { source: rat, type: TYPE.PHYSICAL })
const hurtCtx = { absorbed: damage.absorbed, hpLoss: damage.hpLoss, hp: hero.hp }
while (isAlive(rat)) attack(world, hero, rat)
const ratDead = !isAlive(rat)
mayVanish(runtime, ratArct, rat)

console.log('\n七、战斗与伤害')
console.log('  护甲减伤         =', hurtCtx, '初始 hp =', hpBefore)
console.log('  老鼠死亡 / 移除  =', ratDead, !world.entities[rat.id])
console.log('  vfx 批次数       =', vfxTake(world).length)

// ================================================================ 状态

const poison = createStatus(world, poisonArct, hero)
$mount(arcts, 'status.poison', poison, runtime)
const fakeActor = { spend() {}, vanish() {} }
for (let i = 0; i < 3; i++) runStatus(runtime, poisonArct, poison, fakeActor)
const poisoned = !!world.entities[poison.id]

const ward = createStatus(world, wardArct, hero)
const lethal = applyDamage(world, hero, 999, { type: TYPE.MAGIC })
const wardGone = !world.entities[ward.id]

console.log('\n八、状态')
console.log('  中毒剩余         =', poisoned, 'hp =', hero.hp)
console.log('  致命伤害 / 守护  =', lethal.killed, wardGone, 'hp =', hero.hp)

// ================================================================ 药水 / 投掷 / 传送

const heal = give(world, hero, potionArct)
const healed = await use(world, hero, heal)
const bomb = give(world, hero, bombArct)
const targetCell = map.entrance
const thrown = await throwEffect(world, hero, bomb, targetCell)
const teleported = teleport(world, hero, generalRng(world))

console.log('\n九、使用 / 投掷 / 传送')
console.log('  喝药 / 投掷      =', healed, thrown, 'hp =', hero.hp)
console.log('  传送             =', teleported, '英雄位置 =', hero.pos)

// ================================================================ blob / 调度器

const blobPos = freeCell()
const blob = seedBlob(world, fireBlobArct, blobPos, 4)
$mount(arcts, 'blob.fire', blob, runtime)
evolveBlob(runtime, fireBlobArct, blob)
const slime = createChar(world, slimeArct, {})
placeEntity(world, slime, freeCell())
$mount(arcts, 'mob.slime', slime, runtime)
const scheduled = await runtime.scheduler.process(null, 6)

console.log('\n十、blob 与调度器')
console.log('  blob 体积 / 区域 =', volumeOf(world, blob), areaOf(world, blob), '该格 =', $blobs(world, blobPos))
console.log('  调度 now / steps =', runtime.scheduler.now, scheduled.steps, '演员数 =', runtime.scheduler.all.size)

// ================================================================ 掉落 / 元信息

const lootKind = drawLoot(world, content.loot, { category: 'gear', level: 1 })
const roll = generalRng(world).intRange(1, 6)
console.log('\n十一、掉落与 meta')
console.log('  掉落             =', lootKind, 'loot state =', JSON.stringify(world.loot))
console.log('  rng 1..6 / seed  =', roll, world.rng.seed)
console.log('  sword intro      =', JSON.stringify(arcts.meta('item.sword', 'intro')))
console.log('  hero hooks       =', JSON.stringify(arcts.meta('hero', 'hooks')))

// ================================================================ app.select

app.prepareSelect(7)
const posChoice = await app.select({ kind: POSITION, title: '走哪', allowed: [3, 7] })
app.prepareSelect(cancelled())
const cancelChoice = await app.select({ kind: ITEM, title: '取消', allowed: [1] })
app.prepareSelect((kind, args) => chosen(args.options.at(-1).value))
const optionChoice = await app.select({
  kind: OPTION,
  options: [{ label: '甲', value: 'a' }, { label: '乙', value: 'b' }]
})

console.log('\n十二、app.select')
console.log('  position / cancel / option =', posChoice, cancelChoice, optionChoice)

// ================================================================ 换层 / 存档

const down = travelFloor(runtime, 1)
const depth2 = world.depth
world.amulet = true
const up = travelFloor(runtime, -1)
const depth1 = world.depth
placeEntity(world, hero, world.curLevel.entrance)
const won = stairsHero(runtime)
const snapshot = runtime.toSnapshot()
runtime.resumeRun(JSON.parse(snapshot))
const resumed = runtime.world

console.log('\n十三、换层与存档')
console.log('  下 / 上 / 胜利    =', down, up, `${depth2} -> ${depth1}`, won)
console.log('  存档 / 读档      =', snapshot.length, 'bytes', resumed.depth, Object.keys(resumed.entities).length)
