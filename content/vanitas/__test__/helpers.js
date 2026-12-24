import assert from 'node:assert/strict'
import { assemble, query } from '../../../engine/api/index.js'
import { $mount, give, T } from '../../../engine/api/content.js'
import { spawnFoe } from '../foes.js'
import { carried, floor, spec } from '../inventory.js'

export const manifest = ['core', 'vanitas']
export const run = (options = {}) => assemble({ manifest }).newRun({ hero: true, seed: 42, ...options })
export const hero = rt => query.heroOf(rt.world)
export const stock = (rt, key) => carried(rt.world).find(item => item.key === key)
export const count = (rt, key) => carried(rt.world).filter(item => item.key === key).reduce((n, item) => n + (item.quantity ?? 1), 0)
export const put = (rt, key, quantity = 1) => give(rt.world, hero(rt), spec(rt.world, key), { quantity })
export const place = (rt, pos) => assert.ok(rt.actions.move.place({ entity: hero(rt), pos }))
export const pose = (rt, type) => place(rt, floor(rt.world).sites.find(s => s.type === type).pos)

export const act = async (rt, type, args) => {
  const result = await rt.command({ type, ...args })
  assert.equal(result.status, 'completed', `${type}: ${result.reason}`)
  return result.turn
}
export const use = (rt, key) => {
  const item = stock(rt, key)
  assert.ok(item, `缺少 ${key}`)
  return act(rt, 'use', { itemId: item.id, usage: item.action })
}
export const reject = async (rt, type, args) => {
  const before = rt.toSnapshot()
  const result = await rt.command({ type, ...args })
  assert.equal(result.status, 'rejected')
  assert.equal(rt.toSnapshot(), before, `${type} 被拒绝仍改变了世界`)
}
export const room = () => {
  const rt = run({ fill: T.EMPTY, width: 11, height: 11 })
  place(rt, 60)
  rt.world.curLevel.specials.push({ type: 'vanitas', sites: [{ type: 'bench', pos: 59 }], blood: [], omen: 'harvest' })
  return rt
}
export const spawn = (rt, i, reversed = false, pos = 61) => {
  const foe = spawnFoe(rt.world, rt.content.arcts, pos, i, reversed)
  assert.ok(foe, `无法放置 ${i} @ ${pos}`)
  $mount(rt.world, foe.kind, foe, rt)
  return foe
}
