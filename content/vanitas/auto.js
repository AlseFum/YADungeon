import { $hero, adjacent, defineSystem, neighbours, passable, T } from '../../engine/api/content.js'
import { visible } from './foe-path.js'
import { stains } from './harvest.js'
import { carried, floor, relic, worn } from './inventory.js'
import { ration } from './vitality.js'
import { lastDepth } from './cards.js'

const defaults = { eat: true, loot: true, fight: false, collect: false, heal: true, gear: false, rise: false, descend: false, fast: false }
const settings = world => ({ ...defaults, ...$hero(world)?.assist })

export const configure = (runtime, { patch }) => {
  if (!patch || !Object.keys(patch).every(key => Object.hasOwn(defaults, key) && typeof patch[key] === 'boolean')) return false
  const hero = $hero(runtime.world)
  if (!hero) return false
  hero.assist = { ...settings(runtime.world), ...patch }
  return true
}

// 只选不会改写旧印的食物。优先把缺口填满，收益相同时先吃普通食物。
const meal = (world, hero, items) => {
  const gap = hero.vt - hero.vp
  const current = hero.marks[hero.vStage]
  return items.filter(item => item.vp).map(item => ({ item, ...ration(world, hero, item) }))
    .filter(({ imprint }) => {
      if (!imprint) return true
      const lower = relic(world, 18) && hero.marks[hero.vStage - 1]
      return (!current || current === imprint) && (!lower || lower === imprint)
    })
    .sort((a, b) => Math.abs(gap - a.amount) - Math.abs(gap - b.amount) || Number(!!a.item.mark) - Number(!!b.item.mark))[0]?.item
}

const use = item => ({ type: 'use', usage: item.action, itemId: item.id })
const stop = reason => ({ reason })

// 从当前位置广搜已看过的地面。门后的区域要走进门才能发现，不能直接取地图出口抄近路。
function route(map, start, fight, loot, skipped, unlocked, memory) {
  const trail = fight || !memory?.trail || map.visible[memory.trail] ? null : memory.trail
  const first = new Map([[start, start]])
  const queue = [start]
  let frontier, exit, pickup, pursuit
  for (let i = 0; i < queue.length; i++) {
    const pos = queue[i]
    const next = neighbours(map, pos)
    if (trail != null && adjacent(map, pos, trail) && visible(map, pos, trail, 2)) pursuit ??= first.get(pos)
    if (fight && neighbours(map, pos, true).some(p => map.visible[p] && map.entities[p]?.arcana != null && visible(map, pos, p, 2))) {
      return { type: 'move', to: first.get(pos) }
    }
    const heap = map.heaps[pos]
    if (loot && (map.visible[pos] || memory?.seenLoot?.[pos]) && heap?.items.length && !skipped.has(heap.id)) pickup ??= first.get(pos)
    if (map.grid[pos] === T.EXIT && unlocked) exit = first.get(pos)
    if (pos !== start && next.some(p => !map.visited[p])) frontier ??= first.get(pos)
    for (const p of next) {
      if (first.has(p) || !map.visited[p] || !passable(map, p) || map.entities[p]) continue
      first.set(p, pos === start ? p : first.get(pos))
      queue.push(p)
    }
  }
  if (fight) return stop('敌人暂时无法接近')
  const to = pursuit ?? pickup ?? exit ?? frontier
  if (to == null) return stop('没有可继续探索的道路')
  return to === start ? { type: 'stairs' } : { type: 'move', to }
}

// 每次仅提出一个普通命令。预览不改世界、不使用随机数；满包时跳过本轮已尝试的堆。
export function nextAction(world, skipped = new Set()) {
  const hero = $hero(world)
  if (!hero || world.ending || hero.hp <= 0) return stop('旅程结束')
  const map = world.curLevel, options = settings(world), bag = carried(world)
  const enemies = Object.values(map.entities).filter(e => e.arcana != null && e.hp > 0 && map.visible[e.pos])
  if (enemies.length && !options.fight) return stop('发现敌人')
  const potion = bag.find(i => i.key === 'salve')
  if (options.heal && hero.hp <= hero.maxHp / 2 && potion) return use(potion)
  if (hero.hp <= hero.maxHp / 4) return stop('HP 已降至四分之一或更低，请接手')
  if (options.gear) {
    for (const [slot, field] of [['weapon', 'max'], ['body', 'armor']]) {
      const old = worn(world, slot)
      if (old?.cursed) continue
      const better = bag.filter(i => !i.cursed && i.occupies?.includes(slot) && i[field] > (old?.[field] ?? 0))
        .sort((a, b) => b[field] - a[field])[0]
      if (better) return { type: 'equip', itemId: better.id }
    }
  }
  const enemy = enemies.find(e => adjacent(map, hero.pos, e.pos) && visible(map, hero.pos, e.pos, 2))
  if (enemy) return { type: 'attack', id: enemy.id }
  if (options.eat && hero.vp <= hero.vt * 0.65) {
    const food = meal(world, hero, bag)
    if (food) return use(food)
  }
  if (hero.vp <= hero.vt * 0.1 && !hero.vStage) return stop('VP 过低，请检查食物')
  // 饱到九成进食会升阶，所以「自动升阶」就是在这个位置主动吃一口。
  if (options.rise && hero.vp >= hero.vt * 0.9 && hero.vStage < (world.depth >= 10 ? 5 : 2)) {
    const food = bag.find(item => item.vp)
    if (food) return use(food)
  }
  if (!enemies.length) {
    const heap = map.heaps[hero.pos]
    if (options.loot && heap?.items.length && !skipped.has(heap.id)) return { type: 'pickup' }
    const stain = options.collect && stains(world)[0]
    if (stain && bag.some(item => item.vessel)) return { type: 'vCollect', ...stain }
  }
  const final = world.depth === lastDepth
  const level = floor(world)
  const action = route(map, hero.pos, enemies.length > 0, options.loot, skipped, !final || level?.unlocked,
    { trail: options.fight ? level?.trail : null, seenLoot: level?.seenLoot })
  if (action.type === 'stairs' && (final || !options.descend)) return stop(final ? '请亲自登车' : '已到下层楼梯')
  return action
}

// 转弯后短暂看不到敌人时，先走到最后目击处，避免追敌和拾取来回拉扯。
export const rememberTarget = ({ world, char }) => {
  const level = floor(world)
  if (!level || char.id !== world.heroId) return
  const map = world.curLevel
  if (settings(world).loot) {
    level.seenLoot ??= {}
    for (const pos of Object.keys(map.heaps)) if (map.visible[pos]) level.seenLoot[pos] = true
  }
  if (map.visible[level.trail]) delete level.trail
  if (!char.assist?.fight) return
  const target = Object.values(map.entities).find(e => e.arcana != null && e.hp > 0 && map.visible[e.pos])
  if (target) level.trail = target.pos
}

export const assist = defineSystem({ name: 'vAuto', queries: {
  settings, nextAction,
  meal: world => meal(world, $hero(world), carried(world)),
  heap: world => world.curLevel.heaps[$hero(world).pos]?.id
} })

// 运行标记只属于本次界面，读档不会自行开始。每步通过宿主提交，照常推进调度、刷新和存档。
const running = new WeakMap()
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

export const play = async ({ queries, command, close }) => {
  const { hero } = queries.vanitas.status()
  if (running.has(hero)) return
  const session = { cancelled: false }
  running.set(hero, session)
  const cancel = () => { session.cancelled = true }
  // 在 click 捕获阶段接管，避免按下「停止」到抬手之间按钮已变回「自动」而重开面板。
  const events = ['click', 'keydown', 'pagehide']
  for (const name of events) globalThis.addEventListener?.(name, cancel, true)
  globalThis.addEventListener?.('blur', cancel)
  close()
  const skipped = new Set()
  let reason = '达到本次行动上限'
  try {
    for (let n = 0; n < 2000; n++) {
      if (queries.vanitas.status()?.hero !== hero) return
      if (session.cancelled) { reason = '已接手'; break }
      const action = queries.vAuto.nextAction(skipped)
      if (action.reason) { reason = action.reason; break }
      if (action.type === 'pickup') skipped.add(queries.vAuto.heap())
      const result = await command(action)
      if (result?.turn?.gameOver || result?.turn?.win) return
      if (result?.status !== 'completed' || result.result?.ok === false) {
        reason = result?.reason || '操作未完成'
        break
      }
      await pause(queries.vAuto.settings().fast ? 45 : 160)
    }
  } finally {
    running.delete(hero)
    for (const name of events) globalThis.removeEventListener?.(name, cancel, true)
    globalThis.removeEventListener?.('blur', cancel)
  }
  if (queries.vanitas.status()?.hero === hero) await command({ type: 'vAutoNote', reason })
}

export const autoButton = ({ queries }) => {
  const hero = queries.vanitas.status()?.hero
  const session = running.get(hero)
  if (session) return { type: 'button', text: '停止', primary: true, onClick: () => { session.cancelled = true } }
  return { type: 'button', text: '自动', open: 'vanitas.auto' }
}

const labels = {
  eat: '自动进食 · VP ≤ 65%', loot: '自动拾取', fight: '自动战斗', collect: '自动采血',
  heal: '半血用回复药', gear: '换更强的非咒缚武器和护甲', rise: '自动升阶 · V2，末两层 V5', descend: '自动下楼', fast: '快速执行'
}
export const autoView = {
  title: '自动操作',
  render({ queries, command }) {
    const prefs = queries.vAuto.settings(), food = queries.vAuto.meal()
    return [
      '探索时按下列开关行动。默认遇敌停步，点击地图或按任意键接手。',
      { type: 'button', text: '开始自动探索', primary: true, onClick: play },
      { type: 'row', children: [
        { type: 'button', text: '全部开启', command: { type: 'vAssist', patch: Object.fromEntries(Object.keys(defaults).map(key => [key, true])) } },
        { type: 'button', text: '恢复默认', command: { type: 'vAssist', patch: defaults } }
      ] },
      { type: 'button', text: food ? `现在吃 · ${food.display.name}` : '没有合适的食物', disabled: !food, command: food && use(food) },
      { type: 'grid', columns: 2, children: Object.entries(labels).map(([key, label]) => ({
        type: 'toggle', label, value: prefs[key],
        onChange: value => command({ type: 'vAssist', patch: { [key]: value } })
      })) },
      '自动进食不会替换当前刻印。自动战斗只做普通攻击，不保证躲招。低血量时停步，最后登车由你决定。'
    ]
  }
}
