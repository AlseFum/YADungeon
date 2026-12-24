import assert from 'node:assert/strict'
import test from 'node:test'
import { act, hero, put, reject, room, run, spawn, stock } from './helpers.js'
import { autoButton, autoView, play } from '../auto.js'
import { spill } from '../harvest.js'

test('自动开关不耗时，保存偏好而不保存运行状态，默认遇敌停步', async () => {
  const rt = room(), auto = rt.queries.vAuto
  const foe = spawn(rt, 0)
  rt.world.curLevel.visible[foe.pos] = true
  assert.equal(auto.nextAction().reason, '发现敌人')
  await reject(rt, 'vAssist', { patch: { fight: 1 } })
  await act(rt, 'vAssist', { patch: { fight: true } })
  assert.equal(rt.world.now, 0)
  rt.resumeRun(rt.toSnapshot())
  assert.equal(autoButton(rt).text, '自动')
  assert.deepEqual(auto.nextAction(), { type: 'attack', id: foe.id })
  hero(rt).hp = 10
  assert.equal(auto.nextAction().itemId, stock(rt, 'salve').id)
  await act(rt, 'vAssist', { patch: { heal: false } })
  assert.match(auto.nextAction().reason, /HP/)
})

test('进食保护旧刻印；关掉自动进食后可采血，容器耗尽不再采集', async () => {
  const rt = room(), auto = rt.queries.vAuto, h = hero(rt)
  h.vp = 62
  h.marks[1] = '夜视'
  put(rt, 'meat.15')
  const choice = auto.nextAction()
  assert.equal(choice.usage, 'eat')
  await rt.command(choice)
  assert.equal(h.marks[1], '夜视')
  assert.ok(h.vp > 80)
  await act(rt, 'vAssist', { patch: { eat: false, collect: true } })
  h.vp = 45
  put(rt, 'bottle')
  for (const source of [0, 1, 2]) spill(rt.world, h.pos, source)
  for (let n = 0; n < 2; n++) {
    const next = auto.nextAction()
    assert.equal(next.type, 'vCollect')
    await rt.command(next)
  }
  assert.equal(h.samples, 2)
  assert.notEqual(auto.nextAction().type, 'vCollect')
  assert.equal(rt.queries.vBlood.stains().length, 1)
})

test('点停止后不再提交行动，停止提示不耗回合', async () => {
  const rt = run(), commands = []
  await play({ queries: rt.queries, close() {}, async command(input) {
    commands.push(input.type)
    const result = await rt.command(input)
    if (commands.length === 1) {
      const stop = autoButton(rt)
      assert.equal(stop.text, '停止')
      stop.onClick()
    }
    return result
  } })
  assert.deepEqual(commands, ['move', 'vAutoNote'])
  assert.equal(rt.world.now, 1)
  assert.equal(autoButton(rt).text, '自动')
})

test('一键测试配置下只走正常命令，探索、拾取、吃饭、换层、击败世界，登车前停下', async () => {
  const rt = run(), skipped = new Set(), seen = new Set()
  const all = autoView.render(rt).find(node => node.type === 'row').children.find(node => node.text === '全部开启')
  assert.equal((await rt.command(all.command)).status, 'completed')
  for (let i = 0; i < 2000; i++) {
    const auto = rt.queries.vAuto
    const next = auto.nextAction(skipped)
    if (next.reason) {
      assert.equal(next.reason, '请亲自登车')
      break
    }
    seen.add(next.type)
    if (next.type === 'pickup') skipped.add(auto.heap())
    assert.equal((await rt.command(next)).status, 'completed')
  }
  for (const action of ['move', 'attack', 'pickup', 'equip', 'stairs', 'vCollect']) assert.ok(seen.has(action), action)
  assert.ok(hero(rt).meals > 0)
  assert.equal(rt.world.depth, 11)
  assert.equal(hero(rt).defeated[21], 1)
  assert.equal(hero(rt).pos, rt.world.curLevel.exit)
  assert.equal(rt.world.ending, null)
  await act(rt, 'stairs')
  assert.equal(rt.world.ending.id, 'vanitas.terminal')
})
