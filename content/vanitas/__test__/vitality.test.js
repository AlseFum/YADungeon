import test from 'node:test'
import assert from 'node:assert/strict'
import { applyDamage, equip } from '../../../engine/api/content.js'
import { floor, worn } from '../inventory.js'
import { stages, vpRate } from '../vitality.js'
import { act, count, hero, put, reject, room, run, spawn, use } from './helpers.js'

test('旅人无等级经验；速度、攻击和 VP 按实际用时结算，V6 不能继续升阶', async () => {
  const rt = room(), h = hero(rt)
  assert.equal(h.maxHp, 40)
  assert.equal(h.vt, 100)
  assert.equal(h.vStage, 1)
  assert.equal(h.level, undefined)
  assert.equal(h.xp, undefined)
  put(rt, 'bread', 8)
  const sword = worn(rt.world, 'weapon')
  sword.min = sword.max = 10
  for (let i = 1; i <= 6; i++) {
    const start = h.vp
    const turn = await act(rt, 'wait')
    assert.ok(Math.abs(turn.cost - 1 / stages[i].speed) < 0.001)
    assert.ok(Math.abs(start - h.vp - turn.cost * stages[i].cost) < 0.002)
    const foe = spawn(rt, 0)
    foe.hp = foe.maxHp = 100
    foe.defenseSkill = 0
    await act(rt, 'attack', { id: foe.id })
    assert.equal(100 - foe.hp, Math.round(10 * stages[i].attack))
    applyDamage(rt.world, foe, 100, { source: h })
    await act(rt, 'wait')
    if (i < 6) {
      h.vp = 95
      await use(rt, 'bread')
      assert.equal(h.vStage, i + 1)
    }
  }
  assert.equal(h.vStage, 6)
  assert.equal(rt.world.achievements['vanitas.crown'].unlocked, true)
  h.vp = 95
  await use(rt, 'bread')
  assert.equal(h.vStage, 6)
  assert.equal(h.xp, undefined)
})

test('高 VP 回血、低位降阶退款、未到九成不会升阶、V0 饥饿致死并可回看', async () => {
  const rt = room(), h = hero(rt)
  h.hp = 20
  for (let i = 0; i < 5; i++) await act(rt, 'wait')
  assert.equal(h.hp, 22)
  h.vp = 60
  for (let i = 0; i < 7; i++) await act(rt, 'wait')
  assert.equal(h.hp, 23)
  h.vp = 10.5
  h.marks[1] = '余福'
  await act(rt, 'wait')
  assert.deepEqual([h.vStage, h.vp, h.hp], [0, 40, 23])
  h.vp = 0.1
  put(rt, 'bread')
  await use(rt, 'bread')
  assert.equal(h.vStage, 0)
  h.vp = 0
  h.hp = 2
  await act(rt, 'wait')
  assert.equal(h.hp, 1)
  await act(rt, 'wait')
  assert.equal(rt.world.ending.id, 'vanitas.dusk')
  rt.resumeRun(rt.toSnapshot())
  assert.ok(rt.world.gameOver)
  await reject(rt, 'wait')
})

test('九成以下吃不会升阶；满溢升阶时刻在新的一阶，降阶与读档都保留', async () => {
  const rt = room(), h = hero(rt)
  h.vp = 79
  await use(rt, 'fig')
  assert.equal(h.marks[1], null)
  assert.equal(h.vStage, 1)
  put(rt, 'meat.9')
  await use(rt, 'meat.9')
  assert.deepEqual([h.vStage, h.marks[1], h.marks[2]], [2, null, '节食'])
  // V2 的消耗 0.7 乘上本阶「节食」的七成。
  assert.ok(Math.abs(vpRate(rt.world, h, 'wait') - 0.49) < 1e-9)
  h.vp = 10
  await act(rt, 'wait')
  assert.equal(h.vStage, 1)
  rt.resumeRun(rt.toSnapshot())
  assert.deepEqual([hero(rt).vStage, hero(rt).marks[2]], [1, '节食'])
  assert.equal(rt.world.achievements['vanitas.first'].unlocked, true)
  const back = hero(rt)
  back.vp = 95
  put(rt, 'bread')
  await use(rt, 'bread')
  assert.deepEqual([back.vStage, back.marks[2]], [2, '节食'])
  assert.ok(Math.abs(vpRate(rt.world, back, 'attack') - 0.49) < 1e-9)
})

test('三种行李：外套减伤、提灯视野、小药箱补给', async () => {
  const coat = run({ options: { 'vanitas.keepsake': 'coat' } })
  assert.equal(worn(coat.world, 'body').key, 'coat')
  const lamp = run({ options: { 'vanitas.keepsake': 'lamp' } })
  assert.equal(worn(lamp.world, 'misc').key, 'lamp')
  assert.equal(lamp.queries.vanitas.status().hero.sight, 10)
  const kit = run({ options: { 'vanitas.keepsake': 'kit' } })
  assert.equal(worn(kit.world, 'body'), undefined)
  assert.equal(count(kit, 'bottle'), 2)
  assert.equal(count(kit, 'meat.1'), 1)
})

test('遗物改写降阶、相邻刻印和致死；第二次致死不会重复消耗阶段', async () => {
  const rt = room(), h = hero(rt)
  const wear = i => assert.ok(equip(rt.world, h, put(rt, `relic.${i}`)))
  wear(4)
  h.vp = 0.4
  await act(rt, 'wait')
  assert.deepEqual([h.vStage, h.vp, h.hp], [1, 0, 39])
  wear(21)
  h.marks[0] = h.marks[2] = '石衣'
  assert.equal(rt.queries.vanitas.status().armor, 3)
  wear(6)
  h.vStage = 3
  applyDamage(rt.world, h, 100)
  assert.equal(h.vStage, 2)
  assert.equal(floor(rt.world).reborn, true)
  rt.resumeRun(rt.toSnapshot())
  applyDamage(rt.world, hero(rt), 100)
  assert.ok(rt.world.gameOver)
})
