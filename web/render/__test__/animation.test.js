import test from 'node:test'
import assert from 'node:assert/strict'
import { BoardAnimation, compileVfx } from '../animation.js'

const world = { depth: 1, branch: 0, curLevel: { width: 10, height: 10 } }
const batch = (id, events) => ({ id, depth: 1, branch: 0, events })
const event = (fields) => ({ visible: true, seq: fields.seq ?? 1, ...fields })

const near = (a, b) => Math.abs(a - b) < 1e-9

test('植物随踩踏者落地散叶并提示效果，视野外不播放', () => {
  const anim = new BoardAnimation()
  const plant = event({ type: 'plant', plant: 'plant.sorrowmoss', targetId: 7, cell: 13, text: '中毒', color: '#a4e956', seq: 2 })
  anim.accept([batch(1, [
    event({ type: 'moved', entityId: 7, from: 12, to: 13 }), plant,
    { ...plant, seq: 3, visible: false, cell: 14 }
  ])], 1000, world)
  assert.equal(anim.particles.length, 0)
  anim.update(1105)
  assert.deepEqual(anim.floatsAt(1105).map(f => [f.cell, f.text]), [[13, '中毒']])
  assert.ok(anim.particles.some(p => p.color === plant.color))
  assert.ok(!compileVfx({ ...plant, type: 'heal', amount: 0, text: '' }, world.curLevel).some(a => a.type === 'float'))
})

test('绑定地图后即使没有批次，sample 也按世界坐标回退', () => {
  const anim = new BoardAnimation()
  anim.bind(world)
  const idle = anim.sample(7, 12, 1000)
  assert.equal(idle.anim, 'idle')
  assert.equal(idle.x, 2)
  assert.equal(idle.y, 1)
})

test('moved 在 from/to 之间插值，结束后回到世界坐标', () => {
  const anim = new BoardAnimation()
  anim.accept([batch(1, [event({ type: 'moved', entityId: 7, from: 12, to: 13 })])], 1000, world)
  const mid = anim.sample(7, 13, 1000 + 105 / 2)
  assert.equal(mid.anim, 'run')
  assert.ok(near(mid.x, 2.5), `x=${mid.x}`)
  assert.ok(near(mid.y, 1))
  const done = anim.sample(7, 13, 1000 + 105)
  assert.equal(done.anim, 'idle')
  assert.ok(near(done.x, 3))
})

test('连走时，早于动画起点的画帧停在本步起点，不抢画世界终点', () => {
  const anim = new BoardAnimation()
  const step = (id, from) => batch(id, [event({ type: 'moved', entityId: 7, from, to: from + 1 })])
  anim.accept([step(1, 12), step(2, 13)], 1000, world)
  const xs = [992, 1000, 1052.5, 1105, 1157.5, 1210].map(t => anim.sample(7, 14, t).x)
  assert.deepEqual(xs, [2, 2, 2.5, 3, 3.5, 4])
  // 下一步入队时旧轨道已回收，但 RAF 仍可能带着更早的时间戳。
  anim.accept([step(3, 14)], 1215, world)
  assert.equal(anim.sample(7, 15, 1209).x, 4)
  assert.equal(anim.sample(7, 15, 1320).x, 5)
})

test('同一实体的轨道串行：受击等位移结束后才开始', () => {
  const anim = new BoardAnimation()
  anim.accept([
    batch(1, [event({ type: 'moved', entityId: 7, from: 12, to: 13 })]),
    batch(2, [event({ seq: 2, type: 'damage', targetId: 7, cell: 13, amount: 3, heroId: 1 })])
  ], 1000, world)
  assert.equal(anim.sample(7, 13, 1050).anim, 'run')
  const hit = anim.sample(7, 13, 1000 + 105 + 50)
  assert.equal(hit.anim, 'hit')
  assert.ok(hit.hit > 0)
  assert.equal(anim.floatsAt(1000 + 105 + 50).length, 1)
})

test('不同实体可以并行', () => {
  const anim = new BoardAnimation()
  anim.accept([
    batch(1, [event({ type: 'moved', entityId: 7, from: 12, to: 13 })]),
    batch(2, [event({ seq: 2, type: 'moved', entityId: 8, from: 20, to: 21 })])
  ], 1000, world)
  assert.equal(anim.sample(7, 13, 1050).anim, 'run')
  assert.equal(anim.sample(8, 21, 1050).anim, 'run')
})

test('died 生成残影，播完后消失', () => {
  const anim = new BoardAnimation()
  anim.accept([batch(1, [event({ type: 'died', entityId: 9, kind: 'mob.rat', cell: 33 })])], 1000, world)
  assert.equal(anim.deadAt(1000 + 100).length, 1)
  const ghost = anim.deadAt(1000 + 100)[0]
  assert.equal(ghost.kind, 'mob.rat')
  assert.equal(ghost.anim, 'die')
  assert.equal(anim.deadAt(1000 + 500).length, 0)
})

test('死亡残影从同批次的伤害动作开始接管，不会先消失', () => {
  const anim = new BoardAnimation()
  anim.accept([
    batch(1, [event({ type: 'damage', targetId: 9, cell: 33, amount: 9, heroId: 1 })]),
    batch(2, [event({ seq: 2, type: 'died', entityId: 9, kind: 'mob.rat', cell: 33 })])
  ], 1000, world)
  const early = anim.deadAt(1000 + 50)
  assert.equal(early.length, 1)
  assert.equal(early[0].anim, 'hit')
  assert.ok(early[0].hit > 0, '受击残影应带着白框强度')
  assert.equal(anim.deadAt(1000 + 200)[0].anim, 'die')
  assert.equal(anim.deadAt(1000 + 600).length, 0)
})

test('死亡残影不会回溯到更早的移动，避免和活实体重叠', () => {
  const anim = new BoardAnimation()
  anim.accept([batch(1, [event({ type: 'moved', entityId: 7, from: 12, to: 13 })])], 1000, world)
  anim.accept([batch(2, [event({ seq: 2, type: 'died', entityId: 7, kind: 'mob.rat', cell: 13 })])], 1050, world)
  assert.equal(anim.deadAt(1000).length, 0, '移动期间不应提前出现残影')
  assert.equal(anim.deadAt(1050).length, 0, '死亡动作排在移动之后，尚未开始')
  assert.equal(anim.deadAt(1105).length, 1, '移动结束后才出现残影')
})

test('不是本层的事件不进入时间线', () => {
  const anim = new BoardAnimation()
  anim.accept([{ ...batch(1, [event({ type: 'moved', entityId: 7, from: 12, to: 13 })]), depth: 2 }], 1000, world)
  assert.equal(anim.sample(7, 12, 1050).anim, 'idle')
  assert.equal(anim.active(1000), false)
})

test('重复批次只消费一次', () => {
  const anim = new BoardAnimation()
  const b = batch(1, [event({ type: 'moved', entityId: 7, from: 12, to: 13 })])
  anim.accept([b], 1000, world)
  anim.accept([b], 1010, world)
  assert.equal(anim.tracks.get(7).length, 1)
})

test('shot 画一条 from→to 的弹道，命中特效等飞到位才出场', () => {
  const anim = new BoardAnimation()
  anim.bind(world)
  anim.accept([batch(1, [event({ type: 'shot', sourceId: 3, from: 0, to: 33, color: '#a8e4ff' })])], 1000, world)
  const bolt = anim.boltsAt(1000 + 60)
  assert.equal(bolt.length, 1)
  assert.equal(bolt[0].color, '#a8e4ff')
  assert.equal(bolt[0].x1, 0)
  assert.equal(bolt[0].y1, 0)
  assert.equal(bolt[0].x2, 3)
  assert.equal(bolt[0].y2, 3)
  // 距离按格算：(0,0)→(3,3) 约 4.24 格。
  const duration = bolt[0].duration
  assert.ok(duration > 90 && duration < 420, `duration=${duration}`)
  assert.equal(anim.boltsAt(1000 + duration).length, 0)

  const burst = anim.bursts[0]
  assert.ok(burst.started > 1000, '命中粒子不能和弹道同时开场')
  assert.ok(burst.started >= 1000 + duration - 40)
  anim.update(1000 + 10)
  assert.ok(!anim.bursts[0].emitted, '粒子还没到时间，不应提前生成')
})

test('shot 缺 map 时按一格算，不会除以 undefined', () => {
  const anim = new BoardAnimation()
  anim.bind(world)
  const atoms = compileVfx({ type: 'shot', from: 0, to: 33 }, undefined)
  assert.equal(atoms.length, 2, '没有 sourceId 就只有弹道和碎裂粒子')
  assert.equal(atoms[0].type, 'bolt')
  assert.ok(atoms[0].duration > 0)
})

test('stunned 挂在被打的生物上：飘字和闪白都要等弹道落地', () => {
  const anim = new BoardAnimation()
  anim.bind(world)
  anim.accept([batch(1, [event({ type: 'shot', sourceId: 3, from: 0, to: 33, color: '#a8e4ff' })])], 1000, world)
  // 引擎一条条发事件，命中通常落在下一批——跨批也要认出“光还没到”。
  anim.accept([batch(2, [event({ seq: 2, type: 'stunned', sourceId: 3, targetId: 7, cell: 33, layers: 2 })])], 1000, world)

  const land = anim.bolts[0].ends
  assert.ok(land > 1000)
  assert.equal(anim.sample(7, 33, 1000 + 10).anim, 'idle', '光还在半路，老鼠不该先晃')
  assert.equal(anim.floats.length, 1)
  assert.equal(anim.floats[0].text, '战栗')
  assert.ok(anim.floats[0].started >= land, `飘字 ${anim.floats[0].started} 早于落地 ${land}`)

  const pose = anim.sample(7, 33, land + 20)
  assert.equal(pose.anim, 'hit')
  assert.ok(pose.hit > 0.5, `hit=${pose.hit}`)
  assert.equal(anim.floatsAt(land + 20).length, 1)
})

test('远程伤害生成从施法者到目标的弹道，近战不生成', () => {
  const anim = new BoardAnimation()
  anim.accept([
    batch(1, [event({ type: 'damage', targetId: 9, sourceId: 3, sourceCell: 0, ranged: true, cell: 33, amount: 4, damageType: 'fire' })])
  ], 1000, world)
  const bolt = anim.boltsAt(1000 + 85)
  assert.equal(bolt.length, 1)
  assert.equal(bolt[0].x1, 0)
  assert.equal(bolt[0].y1, 0)
  assert.equal(bolt[0].x2, 3)
  assert.equal(bolt[0].y2, 3)
  assert.equal(anim.boltsAt(1000 + 170).length, 0)

  const melee = new BoardAnimation()
  melee.accept([
    batch(1, [event({ type: 'damage', targetId: 9, sourceId: 3, sourceCell: 32, ranged: false, cell: 33, amount: 4 })])
  ], 1000, world)
  assert.equal(melee.boltsAt(1000 + 85).length, 0)
})
