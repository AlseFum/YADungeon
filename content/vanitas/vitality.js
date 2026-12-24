import { $hero, applyDamage, canSee, emit, neighbours } from '../../engine/api/content.js'
import { floor, receive, relic, worn } from './inventory.js'

// 每单位地牢时间的损耗。速度改变调度耗时，VP 和自然恢复都按同一段时间结算。
export const stages = [
  { attack: 0.8, speed: 0.9, cost: 0.25 },
  { attack: 1, speed: 1, cost: 0.5 },
  { attack: 1.15, speed: 1.05, cost: 0.7 },
  { attack: 1.35, speed: 1.1, cost: 1 },
  { attack: 1.6, speed: 1.2, cost: 1.5 },
  { attack: 1.9, speed: 1.35, cost: 2.25 },
  { attack: 2.3, speed: 1.5, cost: 3.5 }
]

export const marked = (world, mark) => {
  const { marks, vStage } = $hero(world)
  return marks[vStage] === mark || (relic(world, 21) && (marks[vStage - 1] === mark || marks[vStage + 1] === mark))
}
export const heal = (hero, amount) => {
  if (hero.hp > 0) hero.hp = Math.min(hero.maxHp, hero.hp + Math.round(amount))
}
export const feed = (hero, vp) => { hero.vp = Math.min(hero.vt, hero.vp + vp) }
export const nearby = (world, pos) => neighbours(world.curLevel, pos, true)
  .map(p => world.curLevel.entities[p]).filter(e => e?.arcana != null && e.hp > 0)

export const drain = (world, hero, amount) => {
  hero.vp = Math.max(0, Math.round((hero.vp - amount) * 1000) / 1000)
  if (hero.vp > hero.vt / 10 || hero.vStage === 0 || relic(world, 4)) return
  const refund = Math.round(hero.vt * (marked(world, '余福') ? 0.3 : 0.2))
  hero.vStage--
  feed(hero, refund)
  world.runtime.log(`V Stage ↓ ${hero.vStage}，返还 ${refund} VP。`)
}

export const ration = (world, hero, item) => {
  const amount = Math.round(item.vp * (hero.frugal ? 1.25 : 1))
  // 饱到九成再进食会把这一阶顶上去；满溢的部分才留下刻印。
  const rising = hero.vp >= hero.vt * 0.9 && hero.vStage < stages.length - 1
  const imprint = !hero.frugal && item.mark && hero.vp + amount > hero.vt ? item.mark : null
  return { amount, imprint, rising }
}

export const eat = (item, world, { char }) => {
  const { amount, imprint, rising } = ration(world, char, item)
  char.meals++
  feed(char, amount)
  if (relic(world, 5)) heal(char, amount / 4)
  world.runtime.log(`吃下${item.display.name}，补充 ${amount} VP。`)
  if (rising) {
    char.vStage++
    char.peak = Math.max(char.peak, char.vStage)
    world.runtime.log(`饱到极处，V Stage ↑ ${char.vStage}。`)
    emit(world.runtime.bus, 'vanitas:risen', { world, runtime: world.runtime, hero: char })
  }
  if (imprint) {
    char.marks[char.vStage] = imprint
    if (relic(world, 18) && char.vStage > 0) char.marks[char.vStage - 1] = imprint
    world.runtime.log(`V${char.vStage} 刻下了「${imprint}」。`)
    emit(world.runtime.bus, 'vanitas:marked', { world, runtime: world.runtime, hero: char, imprint })
  }
  return true
}

export const reveal = (world, pos, radius = 0) => {
  const map = world.curLevel
  if (pos == null) return
  const cells = [pos]
  if (radius) cells.push(...neighbours(map, pos, true))
  for (const p of cells) {
    map.mapped[p] = true
    map.knownTiles[p] = map.grid[p]
  }
}

export const illuminate = world => {
  if (relic(world, 2)) {
    for (const site of floor(world)?.sites ?? []) reveal(world, site.pos, 1)
  }
  if (relic(world, 17)) reveal(world, world.curLevel.exit, 1)
}

export const sight = (world, hero, now = world.now) => {
  const dark = floor(world)?.omen === 'night'
  const blind = hero.blindUntil > now && !relic(world, 2)
  hero.sight = blind ? 2 : (dark ? 4 : 8)
    + (marked(world, '夜视') ? 3 : 0) + (worn(world, 'misc')?.light ?? 0)
}

export const duration = (world, hero, type) => {
  let cost = 1 / stages[hero.vStage].speed
  if (type === 'move' && marked(world, '远行')) cost *= 0.8
  if ((type === 'vBrew' || type === 'vCollect') && marked(world, '巧手')) cost *= 0.5
  if (hero.slowUntil > world.now) cost *= relic(world, 8) ? 0.75 : 1.5
  if (hero.swiftUntil > world.now) cost *= 0.75
  return Math.round(cost * 1000) / 1000
}

export const vpRate = (world, hero, type) => {
  let rate = stages[hero.vStage].cost * world.options['vanitas.pace']
  if (relic(world, 0)) {
    if (type === 'move') return 0
    if (type === 'attack') rate *= 2
  }
  if (type === 'wait' && marked(world, '静止')) return 0
  if (marked(world, '节食')) rate *= 0.7
  if (marked(world, '贪欲')) rate *= 1.2
  if (worn(world, 'ring')?.frugal) rate *= 0.8
  if (floor(world)?.omen === 'famine') rate *= 1.4
  if (relic(world, 9) && !Object.values(world.curLevel.entities).some(enemy =>
    enemy.arcana != null && enemy.hp > 0 && canSee(world.curLevel, hero.pos, enemy.pos, hero.sight))) rate *= 0.25
  return rate
}

const begin = ctx => {
  if (ctx.char.id !== ctx.world.heroId) return
  ctx.duration = duration(ctx.world, ctx.char, ctx.action.type)
  ctx.rate = vpRate(ctx.world, ctx.char, ctx.action.type)
}

const passTime = ({ world, char: hero, action, duration, rate }) => {
  if (hero.id !== world.heroId || world.ending || hero.hp <= 0) return
  // runTurn 固定在行动结束后加一；在这里仅补差额。due 挂在角色上，换层也不会丢。
  hero.due += duration - 1
  drain(world, hero, duration * rate)
  const full = hero.vp >= hero.vt * 0.8
  if (hero.vp === 0) {
    hero.starving += duration
    const loss = Math.floor(hero.starving + 1e-8)
    if (loss) {
      hero.starving -= loss
      applyDamage(world, hero, loss, { type: 'hunger' })
    }
  } else if (hero.vp >= hero.vt * 0.5 || relic(world, 12)) {
    hero.recovery += duration * (full ? 0.4 : 0.15) * (marked(world, '慈悲') ? 2 : 1)
    const restored = Math.floor(hero.recovery + 1e-8)
    hero.recovery -= restored
    heal(hero, restored)
  }
  if (hero.dead) return
  hero.stepped = action.type === 'move'
  if (hero.stepped && relic(world, 7)) hero.force = Math.min(12, hero.force + 2)
  sight(world, hero, world.now + duration)
}

export const newFloor = (world, hero) => {
  const level = floor(world)
  if (!level) return
  sight(world, hero)
  illuminate(world)
  if (level.entered) return
  level.entered = true
  if (relic(world, 3)) receive(world, 'fig')
}

export const vitalityListeners = {
  'action:before': begin,
  'action:after': passTime,
  'item:equipped': ({ world, hero }) => { illuminate(world); sight(world, hero) },
  'item:unequipped': ({ world, hero }) => sight(world, hero)
}
