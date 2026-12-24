import test from 'node:test'
import assert from 'node:assert/strict'
import { applyDamage, attack, T } from '../../../engine/api/content.js'
import { cards } from '../cards.js'
import { floor, worn } from '../inventory.js'
import { foeLore } from '../foes.js'
import { act, hero, place, reject, room, spawn } from './helpers.js'

test('22 张牌的两种朝向均有对应图鉴、贴图、行动、复原和正确的素材来源', async () => {
  assert.equal(cards.length, 22)
  const textures = new Set()
  for (const [i, card] of cards.entries()) for (const reversed of [false, true]) {
    const rt = room(), foe = spawn(rt, i, reversed)
    textures.add(foe.display.texture)
    assert.equal(foe.display.name, `${reversed ? '逆位·' : ''}${card.name}`)
    assert.notEqual(foeLore[i].upright, foeLore[i].reversed)
    await act(rt, 'wait')
    rt.resumeRun(rt.toSnapshot())
    const enemy = rt.world.entities[foe.id]
    assert.equal(enemy.reversed, reversed)
    assert.equal(enemy.display.texture, foe.display.texture)
    await act(rt, 'wait')
    applyDamage(rt.world, enemy, 999, { source: hero(rt) })
    assert.equal(hero(rt).defeated[i], 1)
    assert.deepEqual(floor(rt.world).blood[0].sources, [i])
    const keys = rt.world.curLevel.heaps[enemy.pos].items.map(id => rt.world.items[id].key)
    assert.ok(keys.includes(`meat.${i}`))
    if (reversed) assert.ok(keys.includes(`token.${i}`))
  }
  assert.equal(textures.size, 44)
})

test('魔术师的火圈和水银幕要求相反的躲避策略，蓄势可存读；关门后射线失效', async () => {
  for (const reversed of [false, true]) for (const dodge of [false, true]) {
    const rt = room(), foe = spawn(rt, 1, reversed, 63)
    await reject(rt, 'attack', { id: foe.id })
    await reject(rt, 'move', { to: foe.pos })
    await act(rt, 'wait')
    assert.equal(foe.cast.aim, 60)
    rt.resumeRun(rt.toSnapshot())
    if (dodge) await act(rt, 'move', { dx: 0, dy: 1 })
    else await act(rt, 'wait')
    assert.equal(hero(rt).hp, reversed === dodge ? 37 : 40)
  }
  const rt = room(), enemy = spawn(rt, 1, false, 64)
  await act(rt, 'wait')
  assert.ok(enemy.cast)
  rt.world.curLevel.grid[62] = T.DOOR
  await act(rt, 'wait')
  assert.equal(hero(rt).hp, 40)
  assert.equal(enemy.cast, undefined)
})

test('双方无法穿过闭合墙角出手；高阶段连动时可立即走进击杀落点', async () => {
  const rt = room(), enemy = spawn(rt, 0, false, 72)
  rt.world.curLevel.grid[61] = rt.world.curLevel.grid[71] = T.WALL
  await reject(rt, 'attack', { id: enemy.id })
  assert.equal(enemy.chooseAction(enemy, rt.world), null)
  rt.world.curLevel.grid[61] = rt.world.curLevel.grid[71] = T.EMPTY
  hero(rt).vStage = 6
  enemy.due = 5
  enemy.hp = 1
  enemy.defenseSkill = 0
  await act(rt, 'attack', { id: enemy.id })
  await act(rt, 'move', { to: 72 })
  assert.equal(hero(rt).pos, 72)
  assert.ok(rt.world.curLevel.heaps[72])
})

test('皇后影子不能再召唤或掉落；正位皇帝只用印玺格挡一次；力量半血加伤', async () => {
  const rt = room(), queen = spawn(rt, 3, true)
  await act(rt, 'wait')
  const shadow = Object.values(rt.world.entities).find(e => e.noLoot)
  assert.ok(shadow)
  applyDamage(rt.world, shadow, 999, { source: hero(rt) })
  assert.equal(floor(rt.world).blood.length, 0)
  await act(rt, 'wait')
  assert.ok(queen.called)
  assert.equal(Object.values(rt.world.entities).filter(e => e.noLoot).length, 0)
  const emperor = spawn(rt, 4, false, 59)
  assert.equal(applyDamage(rt.world, emperor, 5).hpLoss, 1)
  assert.equal(applyDamage(rt.world, emperor, 5).hpLoss, 5)
  const lion = spawn(rt, 8, false, 49)
  lion.min = lion.max = 4
  lion.hp = 2
  const h = hero(rt), hp = h.hp
  h.defenseSkill = 0
  attack(rt.world, lion, h)
  assert.equal(hp - h.hp, 6)
})

test('征兆缩短追击；战车不冲过墙；「世界」半血后改变蓄招', async () => {
  const rt = room(), level = floor(rt.world)
  const foe = spawn(rt, 7, false, 64)
  level.omen = 'silence'
  await act(rt, 'wait')
  assert.equal(foe.cast, undefined)
  level.omen = 'sleep'
  await act(rt, 'wait')
  assert.equal(foe.cast, undefined)
  level.omen = 'harvest'
  await act(rt, 'wait')
  assert.equal(foe.cast.pattern, 'rush')
  rt.world.curLevel.grid[62] = T.WALL
  await act(rt, 'wait')
  assert.equal(foe.pos, 64)
  assert.equal(hero(rt).hp, 40)
  const boss = spawn(rt, 21)
  await act(rt, 'wait')
  assert.equal(boss.cast.pattern, 'spot')
  place(rt, 49)
  await act(rt, 'wait')
  boss.hp = 40
  for (let n = 0; n < 3; n++) await act(rt, 'wait')
  assert.equal(boss.cast.pattern, 'near')
})

test('死亡与审判依次显露旧剑真名，祝福及剑身数值随存档保留', () => {
  const rt = room()
  worn(rt.world, 'weapon').blessed = true
  for (const [i, name, min] of [[13, '送葬者', 10], [20, '无人送葬', 15]]) {
    applyDamage(rt.world, spawn(rt, i, false, i === 13 ? 61 : 59), 999, { source: hero(rt) })
    rt.resumeRun(rt.toSnapshot())
    const weapon = worn(rt.world, 'weapon')
    assert.equal(weapon.display.name, `祝福·${name}`)
    assert.equal(weapon.min, min)
  }
})
