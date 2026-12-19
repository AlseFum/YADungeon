import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble, query } from '../index.js'
import { attack, applyDamage, move, talk, doAttack, proc, doMove, doTalk, TYPE, generalRng } from '../content.js'
import { hurt } from '../../arct/char.js'
import { on } from '../../../lib/pipeline.js'

test('新旧攻击与伤害入口的事件顺序、扣血、随机流一致', () => {
  const simulate = legacy => {
    const runtime = assemble().newRun({ seed: 135, hero: true })
    const { world, bus } = runtime
    const hero = query.heroOf(world)
    const trace = []
    const target = { hp: 100, pos: hero.pos + 1, defenseSkill: 0,
      on_hurt(self, current, { source, type, amount }) {
        assert.equal(current, world)
        assert.equal(self, target)
        assert.equal(source, hero)
        trace.push([type, amount])
      }
    }
    for (const point of ['attack:accuracy', 'attack:hit', 'damage:before', 'damage:after']) {
      on(bus, point, () => { trace.push(point) })
    }
    const ok = legacy ? doAttack(runtime, hero, target) : attack(world, hero, target)
    assert.equal(ok, true)
    const options = { source: hero, type: TYPE.FIRE }
    const result = legacy ? proc(runtime, { target, amount: 3, ...options }) : applyDamage(world, target, 3, options)
    assert.equal(result.hpLoss, 3)
    assert.ok(trace.some(([type]) => type === TYPE.FIRE))
    return { trace, hp: target.hp, next: generalRng(world).float() }
  }
  assert.deepEqual(simulate(false), simulate(true))
  assert.equal(move, doMove)
  assert.equal(talk, doTalk)
})

test('底层扣血支持旧参数，伤害管线拒绝无效数值', () => {
  const runtime = assemble().newRun({ seed: 42, hero: true })
  const hero = query.heroOf(runtime.world)
  const before = hero.hp
  assert.equal(hurt(runtime, null, hero, 1, null, TYPE.FIRE), 1)
  assert.equal(hurt(runtime.world, hero, 1, { type: TYPE.FIRE }), 1)
  assert.equal(applyDamage(runtime.world, hero, NaN).reason, 'invalid-amount')
  assert.equal(hero.hp, before - 2)
})
