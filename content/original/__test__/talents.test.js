import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble } from '../../../engine/api/index.js'
import { applyDamage, TYPE } from '../../../engine/api/content.js'
import { heroOf } from '../../../engine/api/query.js'
import { gainExperience } from '../survival.js'

const start = () => assemble().newRun({ seed: 2, hero: true })
const learn = (rt, talentId) => rt.command({ type: 'learnTalent', talentId })
const foes = world => Object.values(world.entities).filter(e => e.kind.startsWith('mob.'))

test('击杀连升，面板按等级和余额限制加点，加点不推进时间', async () => {
  const rt = start()
  const { world, queries } = rt
  const hero = heroOf(world)
  const view = state => rt.content.ui.views['original.talents'].render({ queries, state })
  assert.equal(view().balance, '天赋点 0')
  const [mob] = foes(world)
  mob.xp = 27
  applyDamage(world, mob, 100, { source: hero })
  assert.equal(hero.level, 3)
  assert.deepEqual(queries.survival.xp(), { value: 2, max: 20 })
  assert.equal(view().balance, '天赋点 2')
  assert.deepEqual(view().rows.map(row => row.items.length), [3, 3])
  const preview = view(view().rows[1].items[1].setState)
  assert.equal(preview.action.disabled, true)
  assert.equal(preview.action.command.talentId, 'arcana')
  assert.equal((await learn(rt, 'might')).status, 'rejected')
  assert.equal((await learn(rt, '__proto__')).status, 'rejected')
  const now = rt.scheduler.now
  hero.hp -= 10
  const button = view().action
  assert.equal(button.disabled, false)
  assert.equal((await rt.command(button.command)).status, 'completed')
  assert.equal((await learn(rt, 'vitality')).status, 'completed')
  assert.deepEqual([hero.hp, hero.maxHp], [46, 56])
  assert.equal((await learn(rt, 'agility')).status, 'rejected')
  assert.equal(rt.scheduler.now, now)
  gainExperience(world, hero, 18)
  assert.equal((await learn(rt, 'vitality')).status, 'rejected')
  assert.equal(view().balance, '天赋点 1')
  assert.deepEqual([hero.hp, hero.maxHp], [54, 64])
})

test('无天赋记录的存档可补点，持续加成在升级、重读后只生效一次', async () => {
  const rt = start()
  const hero = heroOf(rt.world)
  gainExperience(rt.world, hero, 70)
  delete hero.talents
  rt.resumeRun(rt.toSnapshot())
  assert.equal(rt.queries.survival.talents().points, 4)
  for (const id of ['precision', 'agility', 'might', 'vitality']) {
    assert.equal((await learn(rt, id)).status, 'completed')
  }
  const potion = await rt.command({ type: 'give', kind: 'item.experience-potion' })
  await rt.command({ type: 'use', usage: 'use', itemId: potion.result.id })
  heroOf(rt.world).hp = 33
  const resumed = assemble().resumeRun(rt.toSnapshot())
  const h = heroOf(resumed.world)
  assert.deepEqual([h.level, h.attackSkill, h.defenseSkill, h.str, h.maxHp, h.hp], [6, 17, 12, hero.baseStr + 1, 75, 33])
  assert.equal(resumed.queries.survival.talents().points, 1)
})

test('术法只强化魔法，振奋只对有经验的击杀回血', async () => {
  const rt = start()
  const { world } = rt
  const hero = heroOf(world)
  gainExperience(world, hero, 70)
  for (const id of ['arcana', 'arcana', 'rally', 'rally']) await learn(rt, id)
  hero.hp = 20
  const [first, second] = foes(world)
  assert.equal(applyDamage(world, first, 1, { source: hero, type: TYPE.MAGIC }).hpLoss, 3)
  assert.equal(applyDamage(world, first, 1, { source: hero, type: TYPE.PHYSICAL }).hpLoss, 1)
  applyDamage(world, first, 100, { source: hero })
  assert.equal(hero.hp, 24)
  second.xp = 0
  applyDamage(world, second, 100, { source: hero })
  assert.equal(hero.hp, 24)
})
