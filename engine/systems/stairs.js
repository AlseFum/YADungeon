// 内容可在 resolve 后改写 target，在 change 前 STOP。换层整体同步提交。
import { attachInstances, buildLevel, detachInstances, restoreLevel, stashLevel } from '../world/world.js'
import { $hero } from '../world/ref.js'
import { defineSystem } from '../runtime/system.js'
import { STOP, emit } from '../../lib/pipeline.js'
import { observe } from '../world/map/vision.js'
import { T, passable } from '../world/map/terrain.js'

const stairs = defineSystem({
  name: 'stairs',
  asyncActions: (_, runtime) => !!runtime?.app?.loadLevel,
  fields: ['depth', 'sealed'],
  commands: { stairs: [['stairs:tile', checkTile]] },
  actions: {
    stairs: [
      ['stairs:check', check], ['stairs:resolve', resolve], ['stairs:guard', guard],
      ['stairs:leave'], ['stairs:change', changeLevel], ['stairs:enter'], ['stairs:finish']
    ]
  }
})
export default stairs

export const stairsHero = (runtime) => stairs.run('stairs', runtime.world, { runtime })

function checkTile(ctx) {
  const tile = ctx.world.curLevel.grid[ctx.actor.pos]
  if (tile !== T.ENTRANCE && tile !== T.EXIT) return ctx.reject('这里没有楼梯')
  ctx.intent = { type: 'stairs' }
}

function check(ctx) {
  const { world } = ctx
  const hero = $hero(world)
  if (!hero || world.gameOver || world.win || world.ending || world.sealed) return STOP
  const tile = world.curLevel.grid[hero.pos]
  if (tile !== T.ENTRANCE && tile !== T.EXIT) return STOP
  ctx.tile = tile
  ctx.hero = hero
  ctx.dir = tile === T.EXIT ? 1 : -1
  ctx.from = Object.freeze({ branch: world.branch ?? 0, depth: world.depth })
}

function resolve(ctx) {
  const { from, dir } = ctx
  ctx.target = { branch: from.branch, depth: from.depth + dir, landing: dir > 0 ? 'entrance' : 'exit' }
}

function guard({ target, world }) {
  const { branch, depth, landing } = target ?? {}
  if (!Number.isSafeInteger(branch) && !(typeof branch === 'string' && branch.trim())) return STOP
  if (!Number.isSafeInteger(depth) || depth < 1) return STOP
  if (String(branch) === String(world.branch ?? 0) && depth === world.depth) return STOP
  if (landing !== 'entrance' && landing !== 'exit' && !(Number.isSafeInteger(landing) && landing >= 0)) return STOP
}

function changeLevel(ctx) {
  const { world, runtime, hero, target } = ctx
  // leave 仍可改目标。提交前再次校验，包括跳过 guard 的 GOTO。
  if (guard(ctx) || world.ending || world.gameOver || world.win || world.sealed || !hero || hero !== $hero(world)) return STOP
  const { branch, depth } = target
  const key = `${branch}:${depth}`
  if (world.levels[key] === null) {
    if (!runtime.app?.loadLevel) return STOP
    return runtime.app.loadLevel(key).then(level => {
      if (!level?.curLevel || world !== runtime.world || world.ending) return STOP
      const missing = Object.values(level.entities).find(row => row.kind && !runtime.content.arcts[row.kind])
      if (missing) {
        runtime.log?.(`缺少 ${missing.kind}，请恢复原内容包`)
        return STOP
      }
      world.levels[key] = level
      return commit(ctx, key)
    }, () => {
      runtime.log?.('无法读取目标楼层，请重试。')
      return STOP
    })
  }
  return commit(ctx, key)
}

function commit(ctx, key) {
  const { world, runtime, hero, target: { branch, depth, landing } } = ctx
  const stored = world.levels[key]
  const previous = { ...world }
  const oldPos = hero.pos
  const oldDue = hero.due
  let committed = false
  try {
    stashLevel(world)
    world.branch = branch
    world.depth = depth
    // 水合会改槽位，建图会创建物品、抽掉落；隔离这些写入，不复制整座地牢。
    if (stored) {
      world.levels[key] = structuredClone(stored)
      restoreLevel(world)
    } else {
      world.items = { ...world.items }
      world.loot = structuredClone(world.loot)
      world.rng = structuredClone(world.rng)
      buildLevel(runtime, world)
    }
    const map = world.curLevel
    const pos = typeof landing === 'number' ? landing : map.grid.indexOf(landing === 'entrance' ? T.ENTRANCE : T.EXIT)
    if (pos < 0 || pos >= map.grid.length || !passable(map, pos) || map.entities[pos]) return STOP
    hero.pos = pos
    hero.due = world.now
    map.entities[pos] = hero
    attachInstances(world, runtime)
    observe(world)
    committed = true
  } finally {
    if (!committed) {
      detachInstances(world, runtime)
      runtime.scheduler.reset(previous.now)
      Object.assign(world, previous)
      delete world.levels[`${previous.branch ?? 0}:${previous.depth}`]
      if (stored) world.levels[key] = stored
      hero.pos = oldPos
      hero.due = oldDue
      attachInstances(world, runtime)
    }
  }
  ctx.result = true
  emit(runtime.bus, 'level:entered', ctx)
  runtime.log?.(`进入第 ${world.depth} 层`)
}
