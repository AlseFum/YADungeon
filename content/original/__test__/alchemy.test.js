import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble } from '../../../engine/api/index.js'
import { T } from '../../../engine/api/content.js'
import { on } from '../../../lib/pipeline.js'
import { heroOf, neighbours, passable } from '../../../engine/api/query.js'

function freeAdjacent({ world }) {
  const map = world.curLevel
  const pos = neighbours(map, heroOf(world).pos).find(p => passable(map, p) && !map.entities[p])
  assert.ok(pos != null, '英雄周围没有可用格子')
  return pos
}

const potion = { type: 'brew', recipeId: 'brew-potion' }
const experiment = 'original.experimentMode'
const atTable = async (rt, batches = 1) => {
  rt.world.curLevel.grid[freeAdjacent(rt)] = T.ALCHEMY
  await rt.command({ type: 'give', kind: 'item.bottle', quantity: batches })
  await rt.command({ type: 'give', kind: 'item.seed-dewheart', quantity: batches * 2 })
}
const actionSlot = (rt, id) => rt.content.ui.slots['play.actions'].find(entry => entry.id === `original.${id}`)
const render = (rt, id, props = {}) => rt.content.ui.views[id].render({ queries: rt.queries, props })
const buttons = nodes => nodes.flatMap(node => node.type === 'button' ? node : buttons(node.children ?? []))

test('工坊与选方窗口都按实物图标展示产物、种子和空瓶', async () => {
  const rt = assemble().newRun({ seed: 27, hero: true })
  await atTable(rt)
  for (const view of ['original.workshop', 'original.recipePicker']) {
    const nodes = render(rt, view)
    const icon = nodes[0].children[0].texture
    for (const material of ['original.sewers', 'original.prison']) {
      assert.equal(icon({ map: { material } }), rt.content.materials[material].alchemy)
    }
    const cards = nodes[1].type === 'grid' ? nodes[1].children : nodes.slice(1, -1)
    const recipes = rt.queries.alchemy.recipes()
    assert.equal(cards.length, recipes.length)
    for (const { children } of cards) {
      const button = children.find(node => node.type === 'button')
      const recipe = recipes.find(row => row.id === (button.submit ?? button.command.recipeId))
      const inputs = children.slice(0, -2)
      assert.equal(children.at(-2), button)
      assert.equal(button.text, '→')
      assert.equal(button.disabled, !recipe.craftable)
      const output = children.at(-1)
      assert.equal(output.quantity, 1)
      assert.equal(output.kind, recipe.output)
      assert.ok([...inputs, output].every(i => i.type === 'item' && i.compact))
      assert.deepEqual(inputs.map(i => [i.kind, i.have, i.quantity]), recipe.inputs.map(i => [i.kind, i.have, i.quantity]))
      for (const node of [output, ...inputs]) {
        const item = rt.content.arcts[node.kind]
        assert.ok(item.display.texture)
        assert.match(node.desc, /\S/)
        assert.equal(node.desc, item.desc)
      }
    }
  }
})

test('炼金等待选方，弹窗只提交配方 id；确认前不扣料、不能重入，确认后执行一次同名动作', async () => {
  let request, submit
  const app = {
    modal(spec) {
      request = spec
      return new Promise(resolve => { submit = resolve })
    }
  }
  const rt = assemble({ app }).newRun({ seed: 27, hero: true })
  const brew = actionSlot(rt, 'brew')
  assert.equal(brew.visible(rt), false)
  await atTable(rt)
  assert.equal(brew.visible(rt), true)
  const seen = []
  on(rt.bus, 'wait:rest', () => assert.fail('不应借用 wait'))
  on(rt.bus, 'brew:after', ctx => { seen.push(ctx.result) })
  const before = rt.toSnapshot()
  const pending = rt.command(brew.render(rt).command)
  assert.equal(request.view, 'original.recipePicker')
  assert.equal((await rt.command(potion)).status, 'rejected')
  assert.equal(rt.world.pendingIntent, null)
  assert.equal(rt.toSnapshot(), before)
  const choices = buttons(render(rt, request.view, request.props))
  assert.ok(choices.every(button => !button.command))
  assert.ok(choices.some(button => button.cancel))
  const enabled = choices.filter(button => button.submit && !button.disabled)
  assert.deepEqual(enabled.map(button => button.submit), [potion.recipeId])
  submit({ ok: true, value: enabled[0].submit })
  const result = await pending
  assert.equal(result.status, 'completed')
  assert.equal(result.turn.cost, 1)
  assert.equal(seen.length, 1)
  assert.equal(seen[0].output, 'item.potion')
  assert.equal(rt.world.items[seen[0].itemId].kind, 'item.potion')
  assert.equal(rt.queries.alchemy.recipes()[0].craftable, false)
})

test('取消、非法提交、缺料、离台、背包满都不耗回合；显式配方绕过弹窗', async () => {
  let calls = 0
  const app = { modal() { return ++calls === 1 ? { ok: false, reason: 'cancel' } : { ok: true, value: 'fake' } } }
  const rt = assemble({ app }).newRun({ seed: 27, hero: true })
  const reject = async (input, reason) => {
    const before = rt.toSnapshot()
    const denied = await rt.command(input)
    assert.equal(denied.status, 'rejected')
    assert.match(denied.reason, reason)
    assert.equal(rt.toSnapshot(), before)
  }
  await reject({ type: 'brew' }, /炼金台/)
  assert.equal(calls, 0)
  await reject(potion, /炼金台/)
  rt.world.curLevel.grid[freeAdjacent(rt)] = T.ALCHEMY
  await reject(potion, /材料不够/)
  await atTable(rt, 2)
  await reject({ type: 'brew' }, /cancel/)
  await reject({ type: 'brew' }, /没有这个配方/)
  await reject({ type: 'brew', recipeId: '' }, /没有这个配方/)
  rt.world.bagCapacity = heroOf(rt.world).belongings.backpack.length
  await reject(potion, /背包/)
  rt.world.bagCapacity++
  assert.equal((await rt.command(potion)).turn.cost, 1)
  assert.equal(calls, 2)
})

test('材料齐全时，炼金动作也只在炼金台旁显示', async () => {
  const rt = assemble().newRun({ seed: 27, hero: true })
  const grid = rt.world.curLevel.grid
  const pos = freeAdjacent(rt)
  const tile = grid[pos]
  await atTable(rt)
  const actions = ['brew', 'workshop'].map(id => actionSlot(rt, id))
  for (const action of actions) assert.equal(action.visible(rt), true)
  grid[pos] = tile
  for (const action of actions) assert.equal(action.visible(rt), false)
})

test('裁决替换炼金意图后只执行替代动作，不预扣材料、不记进度', async () => {
  const rt = assemble().newRun({ seed: 27, hero: true })
  await atTable(rt)
  const before = rt.queries.alchemy.recipes()
  on(rt.bus, 'action:before', ctx => {
    if (ctx.intent?.type === 'brew') ctx.action = { type: 'wait' }
  })
  assert.equal((await rt.command(potion)).turn.cost, 1)
  assert.deepEqual(rt.queries.alchemy.recipes(), before)
  assert.equal(rt.queries.alchemy.proficiency().value, 0)
})

test('采集入口随野生植物和背包变化，指定格与默认目标均走 harvest 动作', async () => {
  const rt = assemble().newRun({ seed: 27, hero: true })
  const action = actionSlot(rt, 'harvest')
  const pos = freeAdjacent(rt)
  const spawn = { type: 'spawn', kind: 'plant.stoneleaf', pos }
  const harvest = { type: 'harvest', pos }
  const seen = []
  on(rt.bus, 'harvest:after', ctx => { seen.push(ctx.result) })
  on(rt.bus, 'wait:rest', () => assert.fail('不应借用 wait'))
  await rt.command(spawn)
  assert.equal(action.visible(rt), true)
  assert.deepEqual(action.render(rt).command, harvest)
  assert.equal((await rt.command(harvest)).turn.cost, 1)
  assert.equal(action.visible(rt), false)
  await rt.command(spawn)
  rt.world.bagCapacity = heroOf(rt.world).belongings.backpack.length
  const before = rt.toSnapshot()
  assert.equal(action.visible(rt), false)
  assert.match((await rt.command(harvest)).reason, /背包/)
  assert.equal(rt.toSnapshot(), before)
  rt.world.bagCapacity++
  assert.equal((await rt.command({ type: 'harvest' })).turn.cost, 1)
  assert.deepEqual(seen, Array(2).fill({ plant: spawn.kind, seed: 'item.seed-stoneleaf' }))
})

test('工坊与角色页读取同一局的配方进度，实验提示可以关闭且不改变消耗和产出', async () => {
  const rt = assemble().newRun({ seed: 27, hero: true })
  await atTable(rt, 2)
  const workshop = actionSlot(rt, 'workshop').render(rt).open
  const tab = rt.content.ui.slots['hero.tabs'].find(entry => entry.id === 'original.alchemy')
  assert.equal(workshop, 'original.workshop')
  assert.equal(tab.view, 'original.alchemyDetail')
  assert.equal(rt.content.options[experiment].ui.slot, 'newRun.rules')
  assert.equal(rt.world.options[experiment], true)
  assert.match(JSON.stringify(render(rt, workshop)), /够炼 2 瓶/)
  const button = buttons(render(rt, workshop)).find(entry => !entry.disabled)
  assert.deepEqual(button.command, potion)
  assert.equal((await rt.command(button.command)).turn.cost, 1)
  assert.match(JSON.stringify(render(rt, workshop)), /够炼 1 瓶/)
  rt.updateOptions({ [experiment]: false })
  assert.doesNotMatch(JSON.stringify(render(rt, workshop)), /够炼/)
  assert.equal((await rt.command(button.command)).turn.cost, 1)
  rt.resumeRun(rt.toSnapshot())
  assert.deepEqual(rt.queries.alchemy.proficiency(), { value: 1, max: 6 })
  assert.ok(!rt.content.ui.slots['hud.meters'].some(entry => entry.id === 'original.alchemy'))
  assert.ok(!render(rt, tab.view).some(node => node.type === 'progress'))
  assert.match(JSON.stringify(render(rt, tab.view)), /露心药水/)
  assert.equal(rt.queries.alchemy.recipes()[0].craftable, false)
  assert.equal(rt.world.options[experiment], false)
})
