import { $hero, T, adjacent, defineSystem, generalRng } from '../../engine/api/content.js'
import { bagLimitOf, findBagContaining, findBagForItem } from '../../engine/arct/index.js'
import { cards } from './cards.js'
import { carried, floor, receive, relic, scatter, spec, takeOne } from './inventory.js'

export const reach = (world, pos) => {
  const hero = $hero(world)
  return !!hero && (hero.pos === pos || adjacent(world.curLevel, hero.pos, pos))
}

// 血迹属于本层，绝不是一个可以用普通 pickup 拾走的物品。重叠血迹共享底色，采完最后一份才恢复地面。
export const spill = (world, pos, arcana) => {
  const level = floor(world)
  if (!level) return
  const map = world.curLevel
  const tile = map.grid[pos]
  const stain = level.blood.find(b => b.pos === pos)
  if (stain) stain.sources.push(arcana)
  else {
    level.blood.push({ pos, tile, sources: [arcana] })
    if ([T.EMPTY, T.GRASS, T.WORN_GRASS, T.RUBBLE].includes(tile)) map.grid[pos] = T.VANITAS_BLOOD
  }
}

export const dropSpoils = ({ world, runtime, target }) => {
  const i = target.arcana
  if (i == null || target.noLoot || !floor(world)) return
  const rng = generalRng(world)
  const hero = $hero(world)
  const drop = (key, quantity = 1) => scatter(world, runtime.content.arcts, target.pos, key, { quantity })
  if (hero) {
    hero.kills++
    hero.defeated[i] = (hero.defeated[i] ?? 0) + 1
    if (target.reversed) hero.reversedKills++
  }
  if (i === 21) {
    floor(world).unlocked = true
    runtime.log('「世界」松开了手。去终点站的楼梯，门已开。')
  }
  spill(world, target.pos, i)
  const harvest = floor(world).omen === 'harvest'
  const rare = rng.chance(target.reversed ? 0.009 : 0.004)
  if (rare) {
    drop(`relic.${i}`)
    runtime.log(`灰尘里有什么在发光。遗物「${cards[i].relic}」。`)
  }
  if (target.reversed || rng.chance(0.55)) drop(`token.${i}`)
  if (harvest || rng.chance(0.6)) drop(`meat.${i}`)
  if (rng.chance(0.7)) drop('bone', rng.chance(0.35) ? 2 : 1)
  runtime.log(`${target.display.name}倒下了。靠近血迹可以采血。`)
}

export const stains = world => (floor(world)?.blood ?? []).filter(b => reach(world, b.pos))
  .flatMap(b => [...new Set(b.sources)].map(arcana => ({ pos: b.pos, arcana })))

// 采血不能把没有容器的血掉在地上。先预判空管取走后能否放回装满的管子。
const fits = (world, hero, vessel, blood) => {
  const bag = findBagContaining(world, hero, vessel)
  if ((vessel.quantity ?? 1) === 1 && (!bag || bag.bag.accepts(blood))) return true
  if (findBagForItem(world, hero, blood)) return true
  return hero.belongings.backpack.length < bagLimitOf(world, hero) || hero.belongings.backpack.some(id => {
    const stack = world.items[id]
    return stack.kind === blood.kind && (stack.quantity ?? 1) < blood.stackable
  })
}

const sample = (world, hero, { pos, arcana, vesselId }) => {
  const stain = floor(world)?.blood.find(b => b.pos === pos && b.sources.includes(arcana))
  if (!stain || !reach(world, pos)) return { error: '身边没有这份血迹' }
  const vessels = carried(world, hero).filter(v => v.vessel && (vesselId == null || v.id === vesselId))
  if (!vessels.length) return { error: '需要空瓶。血迹会留在这里。' }
  for (const vessel of vessels) {
    const blood = spec(world, `blood.${arcana}`)
    if (fits(world, hero, vessel, blood)) return { stain, vessel, blood }
  }
  return { error: '请先给采集到的血腾出一个空位' }
}

const collect = ctx => {
  const { world, actor, intent: { pos, arcana } } = ctx
  const { stain, vessel, blood, error } = sample(world, actor, ctx.intent)
  if (error) return
  if (!relic(world, 14)) takeOne(world, actor, vessel)
  receive(world, blood.key)
  stain.sources.splice(stain.sources.indexOf(arcana), 1)
  if (!stain.sources.length) {
    const level = floor(world)
    level.blood.splice(level.blood.indexOf(stain), 1)
    if (world.curLevel.grid[pos] === T.VANITAS_BLOOD) world.curLevel.grid[pos] = stain.tile
  }
  actor.samples++
  ctx.runtime.log(`用${vessel.display.name}收集了${cards[arcana].name}之血。`)
  ctx.result = true
}

export const harvest = defineSystem({
  name: 'vBlood',
  queries: { stains, vessels: world => carried(world).filter(item => item.vessel) },
  commands: { vCollect: [['vanitas:sample', ctx => {
    const { error } = sample(ctx.world, ctx.actor, ctx.payload)
    if (error) return ctx.reject(error)
  }]] },
  actions: { vCollect: [['vanitas:collect', collect]] }
})
