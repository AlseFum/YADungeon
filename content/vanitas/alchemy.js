import { $hero, defineSystem } from '../../engine/api/content.js'
import { reach } from './harvest.js'
import { carried, floor, receive, relic, spec, takeOne } from './inventory.js'

// 每道配方至多需要一种可选原料。玩家可以指定来源，不让炼金台默默吃掉预留的刻印。
const recipe = (key, needs, amount = 1, fate = null) => ({
  id: fate ? `${key}.${fate}` : key, key, needs, amount, fate
})
export const recipes = [
  recipe('salve', { blood: 1 }),
  recipe('wine', { blood: 2 }),
  recipe('candle', { bone: 3 }),
  recipe('boneSword', { bone: 3 }),
  recipe('bloodBlade', { blood: 1, bone: 2 }),
  recipe('hollow', { bone: 4, token: 1 }),
  recipe('silver', { blood: 2, token: 1 }),
  recipe('coat', { bone: 2 }),
  recipe('mail', { bone: 4, token: 1 }),
  recipe('lamp', { bone: 1, blood: 1 }),
  recipe('ring', { bone: 2, token: 1 }),
  recipe('signet', { token: 2 })
]

export const atBench = world => !!floor(world)?.sites.some(s => s.type === 'bench' && reach(world, s.pos))

const flexible = { meat: '任意肉块', blood: '任意血液', token: '任意信物' }
const matches = (item, key) => {
  if (key === 'meat') return item.meat
  if (key === 'token') return item.token != null
  if (key === 'blood') return item.blood != null
  if (key.startsWith('blood.')) return item.blood != null && key === `blood.${item.blood}`
  return key === item.key
}

function ingredient(world, stock, key, quantity, choice) {
  const candidates = stock.filter(item => matches(item, key))
  const ref = spec(world, key) ?? spec(world, key === 'token' ? 'token.0' : key === 'blood' ? 'blood.0' : 'meat.0')
  const selectable = key in flexible || key.startsWith('blood.')
  const options = selectable ? candidates.map(item => ({ id: item.id, label: `${item.display.name} ×${item.quantity ?? 1}` })) : []
  const pick = options.find(opt => opt.id === choice) ?? options[0]
  const name = flexible[key] ?? ref.display.name.split('·')[0]
  const have = candidates.reduce((sum, item) => sum + (item.quantity ?? 1), 0)
  const items = pick ? candidates.filter(item => item.id === pick.id) : candidates
  return { name, quantity, have, options, pick, ref, items }
}

function plan(world, stock, recipe, choice) {
  const { key, id, amount, fate } = recipe
  const output = spec(world, key)
  const inputs = Object.entries(recipe.needs).map(([k, n]) => ingredient(world, stock, k, n, choice))
  const name = (fate === 'bless' ? '祝福·' : fate === 'curse' ? '咒缚·' : '') + output.display.name
  const pick = inputs.find(i => i.pick)?.pick
  return { id, inputs, output, name, amount, fate, pick, ready: inputs.every(i => i.have >= i.quantity) }
}

const rows = (world, choice) => {
  const stock = carried(world)
  return recipes.map(recipe => plan(world, stock, recipe, choice))
}

const prepare = (world, { recipeId, choice }) => {
  if (!atBench(world)) return { error: '请靠近炼金台' }
  const recipe = recipes.find(r => r.id === recipeId)
  if (!recipe) return { error: '没有这道配方' }
  const row = plan(world, carried(world), recipe, choice)
  if (!row.ready) return { error: '缺少素材' }
  if (choice != null && row.pick?.id !== choice) return { error: '指定的素材不在背包里' }
  return row
}

const brew = ctx => {
  const { world, actor, runtime } = ctx
  const row = prepare(world, ctx.intent)
  if (row.error) return
  const level = floor(world)
  const refund = !level.brewed && relic(world, 1) && row.inputs[0].items[0].blood == null
  const empty = []
  for (const input of row.inputs) {
    for (let n = 0; n < input.quantity; n++) {
      if (refund && !n && input === row.inputs[0]) continue
      const item = input.items.find(item => world.items[item.id])
      if (item.returns) empty.push(item.returns)
      takeOne(world, actor, item)
    }
  }
  const fields = { quantity: row.amount }
  if (row.fate) {
    fields.display = { ...row.output.display, name: row.name }
    fields.cursed = row.fate === 'curse'
    fields.blessed = row.fate === 'bless'
  }
  receive(world, row.output.key, fields)
  for (const key of empty) receive(world, key)
  level.brewed = true
  if (!actor.recipes.includes(row.id)) actor.recipes.push(row.id)
  actor.brews++
  runtime.log(`炼成${row.name} ×${row.amount}。${empty.length ? '空容器已返还。' : ''}`)
  ctx.result = true
}

export const alchemy = defineSystem({
  name: 'vAlchemy',
  queries: { atBench, rows, known: world => $hero(world).recipes },
  commands: { vBrew: [['vanitas:formula', ctx => {
    const { error } = prepare(ctx.world, ctx.payload)
    if (error) return ctx.reject(error)
  }]] },
  actions: { vBrew: [['vanitas:brew', brew]] }
})
