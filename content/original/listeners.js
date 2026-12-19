// original 包的伤害与开局监听器：护身状态、护甲、开局携带、饥饿与经验。
// 数据只走 ctx；监听器不改其它阶段，也不直接扣血。
import { $arct, $hero, $statuses, canSee, drawLoot, generalRng, give, sightOf, T, TYPE } from '../../engine/api/content.js'
import { createItem, isAlive } from '../../engine/arct/index.js'
import { plantAt } from './actions.js'
import { LOOT } from './loot.js'
import { SEED_OF_PLANT } from './plants.js'
import { survivalListeners } from './survival.js'

// wardReduce(ctx): void —— ctx.amount 是这一阶段之后仍要结算的伤害。
export function wardReduce(ctx) {
  if (!ctx?.target || ctx.type !== TYPE.PHYSICAL || !(ctx.amount > 0)) return
  const ward = $statuses(ctx.world, ctx.target).find((status) => status.kind === 'status.ward')
  if (!ward) return
  ctx.amount = Math.max(0, ctx.amount - (ward.ward ?? 2))
}

// givePotion(ctx): void —— 开局只补自己这一件，core 发的法杖不归这里管。
export function givePotion({ runtime, hero }) {
  if (!hero) return
  const arct = runtime.content?.arcts?.['item.potion']
  if (arct) give(runtime.world, hero, arct)
  else runtime.log?.('内容里没有 item.potion：开局没发出来')
}

const merge = (...tables) => {
  const out = {}
  for (const table of tables) {
    for (const [point, listeners] of Object.entries(table)) (out[point] ??= []).push(...listeners)
  }
  return out
}

// 只在原版追兵决定行动前刷新视野。追到最后目击点开门后，下一回合前仍可被突袭。
const updateAwareness = ({ world, char }) => {
  if (!char.originalAwareness || char.hostile === false || char.state === 'sleeping' || !isAlive(char)) return
  const hero = $hero(world)
  const sees = hero && isAlive(hero) && canSee(world.curLevel, char.pos, hero.pos, sightOf(world, char))
  char.state = sees ? 'hunting' : 'wandering'
  if (sees) char.lastSeen = hero.pos
}

const surprise = ctx => {
  const { defender } = ctx
  if (defender.originalAwareness && (defender.state === 'sleeping' || defender.state === 'wandering')) {
    ctx.guaranteedHit = true
  }
}

const alertOnHit = ({ defender }) => {
  if (defender.originalAwareness) defender.state = 'hunting'
}

// 移动会踩平草，随后触发并移除植物。提前记下来源，只在成功移动后判定。
function rememberSeedSource(ctx) {
  const { world, to } = ctx
  if (ctx.entity?.id !== world.heroId) return
  const map = world.curLevel
  const plant = plantAt(world, to)
  const tile = map.grid[to]
  if (!plant && tile !== T.GRASS && tile !== T.TALL_GRASS) return
  ctx.seedSource = { map, plant, tile }
}

function dropTrampledSeed({ world, to, result, seedSource }) {
  if (!result || !seedSource) return
  const { map, plant, tile } = seedSource
  if (world.curLevel !== map) return
  // 即使第一次没掉落，生长法杖重新催生的草也不能反复抽取。
  const checked = world.seedChecked ??= {}
  const key = `${world.branch}:${world.depth}:${to}`
  if (checked[key]) return
  checked[key] = true
  if (map.ground[to] != null || map.heaps[to] != null || plant?.planted) return
  const chance = plant ? 0.5 : tile === T.TALL_GRASS ? 0.2 : 0.1
  if (!generalRng(world).chance(chance)) return
  const kind = plant ? SEED_OF_PLANT[plant.kind] : drawLoot(world, LOOT, { category: 'seeds' })
  const arct = kind && $arct(world, kind)
  if (arct) map.ground[to] = createItem(world, arct, { pos: to })
}

export const LISTENERS = merge({
  'step:move': [{ fn: rememberSeedSource, order: -10 }],
  'step:trigger': [{ fn: dropTrampledSeed, order: 10 }],
  'action:propose': [{ fn: updateAwareness, order: -10 }],
  'attack:accuracy': [{ fn: surprise, order: -10 }, { fn: alertOnHit, order: 10 }],
  'damage:reduce': [{ fn: wardReduce, order: 10, name: 'original-ward' }],
  'run:beforeStart': [{ fn: givePotion, order: 10, name: 'original-starting' }]
}, survivalListeners)
