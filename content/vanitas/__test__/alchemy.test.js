import test from 'node:test'
import assert from 'node:assert/strict'
import { applyDamage, equip, unequip, T } from '../../../engine/api/content.js'
import { recipes } from '../alchemy.js'
import { spill } from '../harvest.js'
import { floor, setFate, worn } from '../inventory.js'
import { act, count, hero, place, pose, put, reject, room, run, spawn, stock, use } from './helpers.js'

test('采血不混入普通拾取，支持同格多来源、跨层及空瓶返还', async () => {
  const rt = run({ depth: 2 }), pos = hero(rt).pos
  const collect = (arcana, vesselId) => act(rt, 'vCollect', { arcana, pos, vesselId })
  put(rt, 'bottle')
  for (const i of [4, 0, 1]) spill(rt.world, pos, i)
  await reject(rt, 'pickup')
  await reject(rt, 'vCollect', { arcana: 8, pos })
  await reject(rt, 'vCollect', { arcana: 4, pos, vesselId: stock(rt, 'fig').id })
  await collect(4)
  await collect(0)
  assert.equal(rt.queries.vBlood.vessels().length, 0)
  await reject(rt, 'vCollect', { arcana: 1, pos })
  assert.ok(rt.actions.travel.travel({ dir: 1 }))
  rt.resumeRun(rt.toSnapshot())
  assert.ok(rt.actions.travel.travel({ dir: -1 }))
  place(rt, pos)
  assert.deepEqual(rt.queries.vBlood.stains(), [{ pos, arcana: 1 }])
  assert.equal(count(rt, 'blood.0'), 1)
  pose(rt, 'bench')
  await act(rt, 'vBrew', { recipeId: 'salve', choice: stock(rt, 'blood.4').id })
  assert.equal(count(rt, 'bottle'), 1)
  assert.equal(count(rt, 'blood.4'), 0)
  assert.equal(count(rt, 'blood.0'), 1)
  assert.equal(count(rt, 'salve'), 2)
  place(rt, pos)
  await collect(1)
  assert.equal(count(rt, 'blood.1'), 1)
  assert.equal(rt.world.curLevel.grid[pos], T.ENTRANCE)
  await reject(rt, 'vCollect', { pos, arcana: 1 })
})

test('塔罗遗物采用极小概率单独判定；逆位掉落血迹与信物', async () => {
  const rt = room(), h = hero(rt)
  rt.world.rng = { seed: 324 }
  const enemy = spawn(rt, 0, true)
  applyDamage(rt.world, enemy, 200, { source: h })
  const loot = rt.world.curLevel.heaps[enemy.pos].items.map(id => rt.world.items[id].key)
  for (const key of ['relic.0', 'meat.0', 'token.0']) assert.ok(loot.includes(key))
  assert.equal(rt.world.curLevel.grid[enemy.pos], T.VANITAS_BLOOD)
  await act(rt, 'vCollect', { arcana: 0, pos: enemy.pos })
  assert.equal(rt.world.curLevel.grid[enemy.pos], T.EMPTY)
  await act(rt, 'move', { to: enemy.pos })
  await act(rt, 'pickup')
  assert.equal(count(rt, 'bottle'), 0)
  assert.ok(equip(rt.world, h, stock(rt, 'relic.0')))
  const before = h.vp
  const { cost } = await act(rt, 'move', { to: 61 })
  assert.ok(cost > 0)
  assert.equal(h.vp, before)
})

test('满包不得丢失血迹或容器，台旁才可炼金，拒绝伪造的原料选择', async () => {
  const rt = room()
  const bag = rt.world.items[hero(rt).belongings.backpack[0]]
  put(rt, 'bottle', 2)
  for (let i = 0; i < 44; i++) put(rt, `token.${i % 22}`, 60)
  rt.world.bagCapacity = 1
  bag.bag.capacity = bag.contents.length
  spill(rt.world, 61, 7)
  // 匣子和背包都满了：血没有地方放，采集被拒绝，血迹留在原地。
  await reject(rt, 'vCollect', { pos: 61, arcana: 7 })
  assert.equal(rt.queries.vBlood.stains().length, 1)
  bag.bag.capacity += 1
  await act(rt, 'vCollect', { pos: 61, arcana: 7, vesselId: stock(rt, 'bottle').id })
  assert.equal(count(rt, 'blood.7'), 1)
  await reject(rt, 'vBrew', { recipeId: 'salve', choice: stock(rt, 'bottle').id })
  await reject(rt, 'vBrew', { recipeId: 'nonexistent' })
  await reject(rt, 'vBrew', { recipeId: 'silver' })
  await reject(rt, 'vBrew', { recipeId: 'guest.seed' })
  await act(rt, 'vBrew', { recipeId: 'salve', choice: stock(rt, 'blood.7').id })
  assert.equal(count(rt, 'salve'), 2)
  assert.equal(floor(rt.world).brewed, true)
})

test('所有配方原料、物品和数量都能通过真实命令结算', async () => {
  assert.equal(new Set(recipes.map(r => r.id)).size, recipes.length)
  for (const recipe of recipes) {
    const rt = room()
    for (const [key, qty] of Object.entries(recipe.needs)) {
      const generic = { meat: 'meat.4', token: 'token.6', blood: 'blood.12' }
      put(rt, generic[key] ?? key, qty)
    }
    const before = count(rt, recipe.key)
    const row = rt.queries.vAlchemy.rows().find(r => r.id === recipe.id)
    assert.ok(row.ready, recipe.id)
    await act(rt, 'vBrew', { recipeId: recipe.id, choice: row.pick?.id })
    assert.equal(count(rt, recipe.key), before + recipe.amount, recipe.id)
    if (recipe.fate) assert.equal(stock(rt, recipe.key).cursed, recipe.fate === 'curse')
  assert.deepEqual(hero(rt).recipes, [recipe.id])
  }
  assert.equal(recipes.length, 12)
})

test('跨堆消耗、指定血液、咒缚与白蜡烛解咒，满背包时产物留在脚下', async () => {
  const rt = room(), h = hero(rt)
  put(rt, 'blood.1')
  const choice = put(rt, 'blood.2')
  put(rt, 'bone')
  put(rt, 'bone')
  const bones = count(rt, 'bone')
  await act(rt, 'vBrew', { recipeId: 'bloodBlade', choice: choice.id })
  assert.equal(count(rt, 'blood.1'), 1)
  assert.equal(count(rt, 'blood.2'), 0)
  assert.equal(count(rt, 'bone'), bones - 2)
  setFate(stock(rt, 'bloodBlade'), 'curse')
  assert.ok(equip(rt.world, h, stock(rt, 'bloodBlade')))
  assert.equal(unequip(rt.world, h, 'weapon'), false)
  put(rt, 'bone')
  await act(rt, 'vBrew', { recipeId: 'candle' })
  await use(rt, 'candle')
  assert.equal(worn(rt.world, 'weapon').display.name, '血刃')
  assert.ok(unequip(rt.world, h, 'weapon'))
  put(rt, 'bone', 3)
  rt.world.bagCapacity = h.belongings.backpack.length - 2
  await act(rt, 'vBrew', { recipeId: 'boneSword' })
  const itemId = rt.world.curLevel.heaps[h.pos].items[0]
  assert.equal(rt.world.items[itemId].key, 'boneSword')
  rt.resumeRun(rt.toSnapshot())
  assert.equal(rt.world.curLevel.heaps[h.pos].items[0], itemId)
})
