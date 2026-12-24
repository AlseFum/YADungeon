import { $hero, defineSystem, STOP, T, usageOf } from '../../engine/api/content.js'
import { lastDepth } from './cards.js'
import { armor } from './combat.js'
import { omens } from './dungeon.js'
import { carried, floor, relic } from './inventory.js'
import { startBag } from './items.js'
import { newFloor, ration, stages, vpRate, duration } from './vitality.js'

const enter = ({ world, runtime, hero }) => {
  if (!hero) return
  newFloor(world, hero)
  const level = floor(world)
  if (!level) return
  const [name, note] = omens[level.omen]
  runtime.log(`第 ${world.depth} 层 · ${level.name}。${name}：${note}`)
  if (world.depth === lastDepth && !level.unlocked) runtime.log('末班车到了。击败「世界」才能离开。')
}

const start = ctx => {
  const { world, hero } = ctx
  if (!hero) return
  Object.assign(hero, {
    vp: 85, vt: 100, vStage: 1, peak: 1, marks: stages.map(() => null),
    meals: 0, recovery: 0, starving: 0, vowPower: 0, force: 0, veilHits: 0, echoHits: 0,
    kills: 0, reversedKills: 0, defeated: {}, samples: 0, brews: 0, recipes: [], calls: [], wishes: []
  })
  world.name = 'Vanitas · 旅人'
  startBag(world, hero)
  enter(ctx)
  ctx.runtime.log('先找通往下一层的楼梯。右侧「自动」可开启探索与补给。')
}

export const declareTraveler = arcts => {
  arcts.declare('char', 'hero', {
    ...arcts.hero, overrides: true,
    display: { name: '末班车的旅人', texture: 'vanitas.traveler', glyph: '@', unicode: '@', color: '#ffdb7c' },
    maxHp: 40, min: 2, max: 4, str: 10, attackSkill: 16, defenseSkill: 5,
    on_death(hero, world) { world.runtime.endRun('vanitas.dusk') },
    on_vanish() { return false }
  })
}

function ending(name, description, outcome = 'win') {
  return {
    name, description, outcome,
    collect: ({ world, hero }) => ({
      depth: world.depth, peak: hero.peak, kills: hero.kills, deck: Object.keys(hero.defeated).length,
      brews: hero.brews, time: Math.round(world.now)
    }),
    ui: { stats: [
      { key: 'depth', label: '所在楼层' }, { key: 'peak', label: '最高 V Stage' },
      { key: 'deck', label: '击败的牌面', unit: ' / 22' }, { key: 'brews', label: '炼金次数' },
      { key: 'time', label: '旅途用时' }
    ] }
  }
}

export const endings = {
  dusk: ending('Vanitas · 末班车已过', '你把灯放在长椅上。下一位旅人经过时，灯油还是满的。', 'loss'),
  terminal: ending('Vanitas · 终点站', '车厢里只有一面蒙尘的镜子。你擦去灰尘，窗外已是黎明。')
}

const stairsHint = (world, dir) => {
  if (dir < 0) return { visible: world.depth > 1, label: '上一层' }
  if (world.depth < lastDepth) return { visible: true, label: '下一层' }
  return { visible: !!floor(world)?.unlocked, label: '登上末班车' }
}

const stopAtDoor = ctx => {
  if (ctx.dir !== 1 || ctx.world.depth < lastDepth) return
  if (floor(ctx.world)?.unlocked) ctx.result = ctx.endRun('vanitas.terminal')
  else ctx.runtime.log('车门没有打开。「世界」还在站台上。')
  return STOP
}

function status(world) {
  const hero = $hero(world)
  if (!hero) return null
  const level = floor(world)
  const details = []
  if (hero.slowUntil > world.now) details.push(relic(world, 8) ? '挣脱' : '迟缓')
  if (hero.blindUntil > world.now && !relic(world, 2)) details.push('失明')
  if (hero.swiftUntil > world.now) details.push('疾行')
  if (hero.furyUntil > world.now) details.push('酒意')
  const visible = Object.values(world.curLevel.entities).filter(e => e.arcana != null && e.hp > 0 && world.curLevel.visible[e.pos])
  return {
    hero, depth: world.depth, level, details, visible, armor: armor(world),
    cost: vpRate(world, hero, 'wait'), speed: duration(world, hero, 'attack'), canRecover: relic(world, 12)
  }
}

export const journey = defineSystem({
  name: 'vanitas',
  queries: { status, stairsHint, food: (world, item) => ration(world, $hero(world), item) }
})

export const journeyListeners = {
  'run:beforeStart': start,
  'level:entered': enter,
  'stairs:tile': { order: 10, fn: ctx => {
    const { world, actor } = ctx
    const dir = world.curLevel.grid[actor.pos] === T.EXIT ? 1 : -1
    if (!stairsHint(world, dir).visible) return ctx.reject(dir > 0 ? '先击败「世界」' : '来时的路已消失')
  } },
  'stairs:guard': { order: -10, fn: stopAtDoor },
  'use:check': { order: 10, fn: ctx => {
    const item = carried(ctx.world, ctx.actor).find(i => i.id === ctx.intent.itemId)
    if (!item) return ctx.reject('物品不在行李中')
    ctx.intent.usage ??= item.action
    if (!usageOf(item, { world: ctx.world, char: ctx.actor }).includes(ctx.intent.usage)) return ctx.reject('这件物品不能这样使用')
  } },
  'pickup:check': { order: -10, fn: ctx => {
    if (ctx.payload.pos != null && ctx.payload.pos !== ctx.actor.pos) return ctx.reject('只能拾取脚下的物品')
  } }
}

export const achievements = {
  first: { name: '杯满', description: '以溢出的 VP 留下一道刻印。', event: 'vanitas:marked' },
  crown: { name: '钟快了五拍', description: '抵达 V6。', event: 'action:after', check: ({ char }) => char.vStage === 6 },
  red: { name: '一滴也不浪费', description: '成功采血五次。', event: 'vanitas:collect', check: ctx => ctx.result, target: 5 },
  craft: { name: '另一种用途', description: '炼成六种不同的配方。', event: 'vanitas:brew', target: 6, progress: ctx => ctx.actor.recipes.length },
  deck: { name: '完整的牌组', description: '击败全部 22 种塔罗敌人。', event: 'char:killed', target: 22,
    progress: ({ world }) => Object.keys($hero(world)?.defeated ?? {}).length },
  dawn: { name: '车窗外的晨光', description: '登上末班车。', event: 'run:win' }
}
