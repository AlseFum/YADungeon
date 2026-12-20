// 炼金与采集系统：命令准备意图，裁决后执行同名动作才会摘植物、扣料和记录配方。
import { $arct, $hero, defineSystem, give, neighbours, STOP, T } from '../../engine/api/content.js'
import { label } from '../../engine/arct/display.js'
import { SEED_OF_PLANT } from './plants.js'
import { RECIPES } from './recipes.js'
import { addToBag, bagCount, canAdd, consumeMaterials, harvestPlant, plantAt } from './actions.js'

const nearby = world => {
  const hero = $hero(world)
  return hero ? neighbours(world.curLevel, hero.pos, true) : []
}
const nearAlchemy = world => nearby(world).some(pos => world.curLevel.grid[pos] === T.ALCHEMY)
const kindName = (world, kind) => label($arct(world, kind))

// ---- 采集 ----

function harvestTarget(world, pos) {
  const plant = plantAt(world, pos)
  const seed = SEED_OF_PLANT[plant?.kind]
  if (!seed) return { reason: '这株植物没法采集' }
  if (plant.planted) return { reason: '这株是种下的，采不出种子' }
  if (!canAdd(world, $hero(world), seed)) return { reason: '背包放不下种子了' }
  return { pos, kind: plant.kind, name: label(plant), seed, seedName: kindName(world, seed) }
}

const adjacentPlant = world => {
  for (const pos of nearby(world)) {
    const target = harvestTarget(world, pos)
    if (!target.reason) return target
  }
  return null
}

const checkHarvest = ctx => {
  const { world, payload } = ctx
  const cells = nearby(world)
  const pos = Number.isInteger(payload.pos) ? payload.pos
    : cells.find(cell => SEED_OF_PLANT[plantAt(world, cell)?.kind])
  if (pos == null) return ctx.reject('身边没有可采集的植物')
  if (!cells.includes(pos)) return ctx.reject('够不到那株植物')
  const target = harvestTarget(world, pos)
  if (target.reason) return ctx.reject(target.reason)
  ctx.intent = { type: 'harvest', pos }
}

const collect = ctx => {
  const { world } = ctx
  const { pos } = ctx.intent ?? ctx
  if (!nearby(world).includes(pos)) return STOP
  const target = harvestTarget(world, pos)
  if (target.reason || !addToBag(world, $hero(world), target.seed)) return STOP
  harvestPlant(world, plantAt(world, pos))
  ctx.runtime.log(`采集了${target.name}，得到${target.seedName}。`)
  ctx.result = { plant: target.kind, seed: target.seed }
}

// ---- 炼金 ----

function recipeRow(world, recipe, atTable) {
  const hero = $hero(world)
  const inputs = recipe.inputs.map(entry => {
    const have = bagCount(world, hero, entry.kind)
    return { ...entry, name: kindName(world, entry.kind), desc: $arct(world, entry.kind).desc, have, ok: have >= entry.quantity }
  })
  const missing = inputs.filter(entry => !entry.ok)
  let reason = null
  if (!atTable) reason = '要站在炼金台旁边才能炼制'
  else if (missing.length) reason = `材料不够：${missing.map(e => `${e.name} ${e.have}/${e.quantity}`).join('，')}`
  else if (!canAdd(world, hero, recipe.output, inputs)) reason = '背包放不下产物了'
  return {
    ...recipe, inputs, outputName: kindName(world, recipe.output), outputDesc: $arct(world, recipe.output).desc,
    reason, craftable: !reason,
    brewed: world?.alchemyRecipes?.includes(recipe.id) ?? false,
    batches: world?.options?.['original.experimentMode'] === false ? null
      : Math.min(...inputs.map(entry => Math.floor(entry.have / entry.quantity)))
  }
}

const recipes = world => {
  const atTable = nearAlchemy(world)
  return RECIPES.map(recipe => recipeRow(world, recipe, atTable))
}

const recipeById = (world, id) => {
  const recipe = RECIPES.find(entry => entry.id === id)
  return recipe && recipeRow(world, recipe, nearAlchemy(world))
}

const chooseRecipe = async ctx => {
  if (Object.hasOwn(ctx.payload, 'recipeId')) return
  if (!nearAlchemy(ctx.world)) return ctx.reject('要站在炼金台旁边才能炼制')
  const reply = await ctx.ui.modal({
    view: 'original.recipePicker', props: { hint: '选定配方后立即炼制一瓶，消耗一回合。' }
  })
  if (!reply.ok) return ctx.reject(reply.reason)
  ctx.intent.recipeId = reply.value
}

const checkBrew = ctx => {
  const recipe = recipeById(ctx.world, ctx.intent.recipeId)
  if (!recipe) return ctx.reject('没有这个配方')
  if (recipe.reason) return ctx.reject(recipe.reason)
  ctx.intent = { type: 'brew', recipeId: recipe.id }
}

const craft = ctx => {
  const { world } = ctx
  const hero = $hero(world)
  const recipe = recipeById(world, (ctx.intent ?? ctx).recipeId)
  if (!recipe?.craftable) return STOP
  for (const entry of recipe.inputs) consumeMaterials(world, hero, entry.kind, entry.quantity)
  const output = addToBag(world, hero, recipe.output)
  if (!output) {
    for (const entry of recipe.inputs) give(world, hero, $arct(world, entry.kind), { quantity: entry.quantity })
    return STOP
  }
  if (!recipe.brewed) (world.alchemyRecipes ??= []).push(recipe.id)
  ctx.runtime.log(`炼成了${label(output)}。`)
  ctx.result = { recipeId: recipe.id, output: recipe.output, itemId: output.id }
}

export const alchemy = defineSystem({
  name: 'alchemy',
  fields: ['alchemyRecipes'],
  queries: {
    adjacentPlant, nearAlchemy, recipes,
    proficiency: world => ({ value: world?.alchemyRecipes?.length ?? 0, max: RECIPES.length })
  },
  commands: {
    harvest: [['harvest:check', checkHarvest]],
    brew: [['brew:choose', chooseRecipe], ['brew:check', checkBrew]]
  },
  actions: {
    harvest: [['harvest:collect', collect], ['harvest:after']],
    brew: [['brew:craft', craft], ['brew:after']]
  }
})
