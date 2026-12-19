import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble } from '../api/index.js'
import { createChar, isActive, runTurn } from '../arct/char.js'
import { $hero } from '../world/ref.js'
import { on } from '../../lib/pipeline.js'

test('角色新钩子接收自身、世界与参数，执行的是裁决后的动作', async () => {
  const rt = assemble({ manifest: ['core'] }).newRun({ hero: true })
  const calls = []
  const arct = rt.content.arcts.declare('char', 'test.actor', {
    maxHp: 10,
    may_act: self => !self.paused,
    chooseAction(self, world, args) {
      assert.equal(self, actor)
      assert.equal(world, rt.world)
      assert.deepEqual(args, {})
      return { type: 'wait' }
    },
    async performAction(self, world, { action }) {
      assert.equal(self, actor)
      assert.equal(world, rt.world)
      calls.push(action.type)
      return true
    }
  })
  const actor = createChar(rt.world, arct)
  assert.equal(actor.state, undefined)
  on(rt.bus, 'action:before', ctx => { ctx.action = { type: 'replaced' } })
  await runTurn(rt, arct, actor, { spend() {} })
  actor.paused = true
  await runTurn(rt, arct, actor, { spend() {} })
  await rt.command({ type: 'doaction', actorId: actor.id, action: { type: 'direct' } })
  assert.deepEqual(calls, ['replaced', 'direct'])
})

test('旧包的钩子参数顺序不变，自定义角色与原版共存时保留自身状态', async () => {
  const rt = assemble().newRun({ seed: 3, hero: true })
  const arct = rt.content.arcts.declare('char', 'test.legacy', {
    maxHp: 100,
    may_active: self => ({ certain: true, active: !self.paused }),
    purposeAction: () => ({ type: 'custom' }),
    doAction(self, action, world) {
      assert.equal(self, actor)
      assert.equal(world, rt.world)
      assert.equal(action.type, 'custom')
      self.acted = true
      return true
    }
  })
  const actor = createChar(rt.world, arct, { state: 'wandering' })
  await runTurn(rt, arct, actor, { spend() {} })
  assert.equal(actor.acted, true)
  actor.paused = true
  assert.equal(isActive(rt, arct, actor), false)
  on(rt.bus, 'attack:accuracy', ctx => { assert.equal(ctx.guaranteedHit, undefined) }, { order: -1 })
  rt.actions.combat.attack({ attacker: $hero(rt.world), defender: actor })
  assert.equal(actor.state, 'wandering')
  assert.equal(actor.lastSeen, undefined)
})

test('原版追兵的警觉和最后目击点随读档恢复，突袭只保证首次命中', () => {
  const rt = assemble().newRun({ seed: 3, hero: true })
  const mob = createChar(rt.world, rt.content.arcts['mob.snake'], { hp: 100, lastSeen: 12 })
  assert.equal(mob.state, 'wandering')
  mob.state = 'sleeping'
  const resumed = assemble().resumeRun(rt.toSnapshot())
  const defender = resumed.world.entities[mob.id]
  assert.equal(defender.state, 'sleeping')
  assert.equal(defender.lastSeen, 12)
  const guaranteed = []
  on(resumed.bus, 'attack:accuracy', ctx => { guaranteed.push(!!ctx.guaranteedHit) }, { order: -1 })
  const attacker = $hero(resumed.world)
  resumed.actions.combat.attack({ attacker, defender })
  assert.equal(defender.state, 'hunting')
  resumed.actions.combat.attack({ attacker, defender })
  assert.deepEqual(guaranteed, [true, false])
})
