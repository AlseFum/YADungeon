// 视图只读系统查询。工坊下达命令，弹窗只把配方 id 交还给等待中的命令。
const text = value => ({ type: 'text', text: value })
const workshopButton = () => ({ type: 'button', icon: 'flask', text: '炼金工坊', open: 'original.workshop' })
const nearAlchemy = ({ queries }) => queries.alchemy.nearAlchemy()

function recipeRow(recipe, picking) {
  const { id, outputName, inputs, batches, craftable } = recipe
  return { type: 'row', children: [
    ...inputs.map(entry => ({
      type: 'item', compact: true, kind: entry.kind, label: entry.name,
      have: entry.have, quantity: entry.quantity, desc: entry.desc
    })),
    {
      type: 'button', text: '→', compact: true, disabled: !craftable,
      ariaLabel: `炼制${outputName}`, hint: batches > 0 ? `够炼 ${batches} 瓶` : undefined,
      ...(picking ? { submit: id } : { command: { type: 'brew', recipeId: id } })
    },
    { type: 'item', compact: true, kind: recipe.output, label: outputName, quantity: 1, desc: recipe.outputDesc }
  ] }
}

const alchemyTexture = ({ map }) => map?.material === 'original.prison' ? 'original.prisonTiles#alchemy' : 'core.tiles#alchemy'

function recipeList({ queries, props }, picking) {
  const { nearAlchemy, recipes } = queries.alchemy
  const atTable = nearAlchemy()
  const hint = atTable
    ? props?.hint ?? '每次炼制一瓶，消耗一回合。'
    : '靠近炼金台后才能炼制。'
  const rows = [...recipes()].sort((a, b) => Number(b.craftable) - Number(a.craftable))
  const header = { type: 'row', children: [
    { type: 'image', texture: alchemyTexture, width: 48, height: 48, alt: '炼金台' },
    { type: 'column', children: [text(hint), text(`可炼配方 ${rows.filter(row => row.craftable).length} / ${rows.length}`)] }
  ] }
  const cards = rows.map(recipe => recipeRow(recipe, picking))
  if (picking) return [header, ...cards, { type: 'button', text: '取消炼制', cancel: true }]
  return [header, { type: 'grid', columns: 2, children: cards }, { type: 'slot', name: 'original.workshop.footer' }]
}

export const ui = {
  views: {
    workshop: { title: '炼金工坊', layout: 'page', render: ctx => recipeList(ctx, false) },
    recipePicker: { title: '选择配方', render: ctx => recipeList(ctx, true) },
    alchemyDetail: {
      title: '炼金',
      render(ctx) {
        const recipes = ctx.queries.alchemy.recipes()
        const known = recipes.filter(recipe => recipe.brewed).map(recipe => recipe.name)
        return [
          text(known.length ? `已炼成：${known.join('、')}` : '尚未炼成过药剂。'),
          text('踩过草丛或植物有机会掉落种子，也可以采集身旁的植物。带上种子和空瓶，在炼金台旁炼制药剂。'),
          workshopButton()
        ]
      }
    }
  },
  slots: {
    'hero.tabs': [{ id: 'alchemy', title: '炼金', view: 'original.alchemyDetail' }],
    'play.actions': [
      {
        id: 'harvest',
        visible: ({ queries }) => !!queries.alchemy.adjacentPlant(),
        render({ queries }) {
          const plant = queries.alchemy.adjacentPlant()
          return { type: 'button', icon: 'seed', text: `采集${plant.name}`, command: { type: 'harvest', pos: plant.pos } }
        }
      },
      {
        id: 'brew',
        visible: nearAlchemy,
        render: () => ({ type: 'button', icon: 'journal', text: '选方炼制', command: { type: 'brew' } })
      },
      { id: 'workshop', visible: nearAlchemy, render: workshopButton }
    ]
  }
}
