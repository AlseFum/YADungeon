import { emit } from '../../lib/pipeline.js'
import { TICK } from '../runtime/scheduler.js'
import { handle } from '../runtime/action.js'
import { vfxEmit } from '../runtime/vfxqueue.js'
import { isFunction, isObject } from '../../lib/type.js'
import { $statuses } from '../world/ref.js'
import { entityCategory, removeEntity, spawnEntity } from './entity.js'
import { broadcastStatus, removeStatus } from './status.js'

export const hpOf = (char) => char.hp ?? 0
export const maxHpOf = (char) => char.maxHp ?? 0
export const isAlive = (char) => hpOf(char) > 0 && !char.dead

export function isActive(runtime, charArct, char) {
  const mayAct = char.may_act ?? charArct?.may_act ?? char.may_active ?? charArct?.may_active
  const verdict = mayAct?.(char, runtime.world, {})
  if (typeof verdict === 'boolean') return verdict
  if (verdict?.certain) return verdict.active === true
  return isAlive(char)
}

export async function runTurn(runtime, charArct, char, actor) {
  const world = runtime.world
  if (isActive(runtime, charArct, char)) await handle(charArct, char, world)
  mayDie(runtime, charArct, char)
  if (mayVanish(runtime, charArct, char)) return
  actor.spend(TICK)
}

// 先摘掉宿主身上的 status（触发 on_detach），再把实体本身交给 removeEntity。
// $statuses 返回的是新数组，removeStatus 一边过滤 char.statuses 一边迭代也安全。
// 槽位 / 调度 / entities 表的清理只有 removeEntity 一份，别在这里重写。
export const removeChar = (world, char) => {
  world = world.world ?? world
  for (const status of $statuses(world, char)) removeStatus(world, status)
  removeEntity(world, char)
}

// 只执行扣血。旧签名 hurt(runtime, arct, char, amount, source?, type?) 的 arct 从未参与计算。
export const hurt = (world, char, amount, options = {}, ...legacy) => {
  if (world?.world && typeof amount === 'object') {
    return hurt(world.world, amount, options, { source: legacy[0], type: legacy[1] })
  }
  const { source = null, type: damageType = 'physical' } = options
  if (!isAlive(char)) return 0
  const loss = Math.max(0, Math.min(hpOf(char), Math.round(amount)))
  if (loss > 0) {
    char.hp -= loss
    const sourceCell = Number.isInteger(source?.pos) ? source.pos : null
    const width = world.curLevel?.width ?? 0
    const ranged = sourceCell != null && sourceCell !== char.pos && width > 0
      && Math.abs((sourceCell % width) - (char.pos % width)) + Math.abs(Math.floor(sourceCell / width) - Math.floor(char.pos / width)) > 1
    vfxEmit(world, 'damage', {
      targetId: char.id, sourceId: source?.id ?? null, sourceCell, ranged, cell: char.pos, amount: loss, heroId: world.heroId, damageType
    })
    char.on_hurt?.(char, world, { amount: loss, source, type: damageType })
  }
  return loss
}

export function mayDie(runtime, charArct, char, source = null) {
  const world = runtime.world
  if (char.dead || isAlive(char)) return false
  if (broadcastStatus(world, char, 'on_dying', { source })) return false
  char.dead = true
  char.hp = 0
  char.on_death?.(char, world, { source })
  if (char.dead && runtime.bus) emit(runtime.bus, 'char:killed', { runtime, world, endRun: runtime.endRun, target: char, source })
  if (char.dead) vfxEmit(world, 'died', { entityId: char.id, kind: char.kind, cell: char.pos })
  return true
}

export function mayVanish(runtime, charArct, char) {
  if (!char.dead) return false
  if (char.on_vanish?.(char, runtime.world, {}) === false) return false
  if (!char.dead) return false
  removeChar(runtime.world, char)
  return true
}

export const charCategory = {
  category: 'char',
  base: entityCategory,
  // 先走 entity 的校验，再补 char 自己的契约。
  norm(spec) {
    spec = entityCategory.norm(spec)
    const kind = spec.kind
    if (!Number.isFinite(spec.maxHp) || spec.maxHp <= 0) throw new TypeError(`${kind}: char must declare a positive maxHp`)
    if (!isFunction(spec.chooseAction ?? spec.purposeAction)) throw new TypeError(`${kind}: char must declare chooseAction`)
    if (!isFunction(spec.performAction ?? spec.doAction)) throw new TypeError(`${kind}: char must declare performAction`)
    return spec
  },
  mount(arct, instance, runtime) {
    return runtime.scheduler.addEntity(
      instance,
      (actor) => runTurn(runtime, arct, instance, actor),
      { priority: arct.actPriority }
    )
  },
  meta(arct, require, ...args) {
    const inherited = entityCategory.meta(arct, require, ...args)
    if (!inherited) return null
    const meta = { ...inherited, category: 'char' }
    if (require === 'intro') {
      meta.maxHp = arct.maxHp ?? 0
      meta.actPriority = arct.actPriority ?? null
    }
    return meta
  }
}

// ===== about char instance =====
export function createChar(world, arct, fields = {}) {
  const char = spawnEntity(world, arct, fields)
  if (!isObject(char.belongings)) char.belongings = { backpack: [] }
  else char.belongings.backpack ??= []
  char.maxHp ??= arct.maxHp ?? 0
  char.hp ??= char.maxHp
  return char
}
