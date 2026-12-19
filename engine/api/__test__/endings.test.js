import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble, REASON } from '../index.js'
import { Packs } from '../../packs/registry.js'
import { mayDie } from '../../arct/char.js'
import { STOP } from '../../../lib/pipeline.js'

function pack(t, id, decl) {
  Packs.set(id, { id, load: () => decl })
  t.after(() => Packs.delete(id))
  return id
}

test('不同包独立收集、同步结算一次，快照不保留引用，恢复时不重放事件', async t => {
  const events = []
  const stats = [{ key: 'score', label: '分数' }]
  const manifest = ['core', pack(t, 'trial', {
    endings: { retire: {
      name: '撤离', outcome: 'neutral', ui: { view: 'report', stats },
      collect: ({ world, endRun }) => {
        assert.equal(endRun('core.death'), false)
        return world.stats
      }
    } },
    ui: { views: { report: { layout: 'page' } } },
    endingCollectors: { summary: ({ ending }) => ending.data.score },
    listeners: {
      'ending:check': () => events.push('check'),
      'ending:resolve': ctx => events.push(ctx.ending.id),
      'ending:collect': ctx => events.push(ctx.ending.data.score),
      'run:ended': ({ world, ending }) => {
        assert.equal(ending, world.ending)
        events.push('ended')
      },
      'ending:finish': () => events.push('finish')
    }
  }), pack(t, 'extra', { endingCollectors: { summary: { collect: () => ({ count: 4 }) } } })]
  const rt = assemble({ manifest }).newRun({ hero: true })
  rt.world.stats.score = 12
  assert.equal(rt.endRun('trial.retire'), true)
  assert.equal(rt.endRun('core.death'), false)
  rt.world.stats.score = 18
  const expected = {
    id: 'trial.retire', name: '撤离', description: '', outcome: 'neutral', manifest,
    ui: { view: 'trial.report', stats }, data: { score: 12 },
    extras: { 'trial.summary': 12, 'extra.summary': { count: 4 } }
  }
  assert.deepEqual(rt.world.ending, expected)
  rt.resumeRun(rt.toSnapshot())
  assert.deepEqual(rt.world.ending, expected)
  assert.equal(rt.world.win, false)
  assert.equal(rt.world.gameOver, true)
  assert.equal((await rt.command({ type: 'wait' })).reason, REASON.GAME_ENDED)
  assert.equal((await rt.scheduler.process(null, 2)).steps, 0)
  assert.equal((await rt.scheduler.tick(10)).cost, 0)
  assert.deepEqual(events, ['check', 'trial.retire', 12, 'ended', 'finish'])
})

test('英雄死亡走 core.death，读档后不能重复结算', () => {
  const rt = assemble({ manifest: ['core'] }).newRun({ hero: true })
  const hero = rt.world.entities[rt.world.heroId]
  hero.hp = 0
  assert.equal(mayDie(rt, null, hero), true)
  assert.equal(rt.world.ending.id, 'core.death')
  assert.equal(rt.world.ending.outcome, 'loss')
  assert.equal(rt.world.gameOver, true)
  rt.resumeRun(rt.toSnapshot())
  assert.equal(rt.world.ending.id, 'core.death')
  assert.equal(rt.world.gameOver, true)
  assert.equal(rt.endRun('core.death'), false)
  rt.newRun({ hero: true })
  assert.equal(rt.world.ending, null)
  assert.equal(rt.world.gameOver, false)
})

test('系统上下文可以结算，取消和异常可重试，胜利事件兼容', t => {
  let cancel = true
  let wins = 0
  const manifest = ['core', pack(t, 'trial', {
    endings: { win: { outcome: 'win' }, bad: { outcome: 'loss', collect: async () => ({}) } },
    listeners: {
      'ending:check': () => cancel ? STOP : null,
      'run:win': () => wins++,
      'stairs:check': { order: -1, fn: ctx => {
        ctx.result = ctx.endRun('trial.win')
        return STOP
      } }
    }
  })]
  const rt = assemble({ manifest }).newRun({ hero: true })
  assert.equal(rt.endRun('trial.win'), false)
  cancel = false
  assert.throws(() => rt.endRun('trial.missing'), /unknown ending/)
  assert.throws(() => rt.endRun('trial.bad'), /synchronous JSON/)
  assert.equal(rt.world.ending, null)
  assert.equal(rt.actions.stairs.stairs(), true)
  assert.equal(rt.world.win, true)
  assert.equal(rt.world.gameOver, false)
  assert.equal(wins, 1)
})

test('无效结局、收集器和缺失视图在装配时拒绝', t => {
  for (const [id, decl, error] of [
    ['bad-end', { endings: { test: { outcome: 'invalid' } } }, /outcome/],
    ['bad-extra', { endingCollectors: { test: {} } }, /collect/],
    ['bad-view', { endings: { test: { outcome: 'win', ui: { view: 'missing' } } } }, /missing/]
  ]) assert.throws(() => assemble({ manifest: ['core', pack(t, id, decl)] }), error)
})
