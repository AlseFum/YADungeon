import { GOTO, $hero, give } from '../../../engine/api/content.js'

export const floors = [1, 6, 100, 1000, 10000]

export const endings = {
  summit: {
    name: '深渊征服者', outcome: 'win', description: '你带回了深渊的坐标。',
    collect: ({ world }) => ({ depth: world.depth, visited: Object.keys(world.levels).length + 1 }),
    ui: { view: 'report' }
  },
  retreat: {
    name: '提前撤离', outcome: 'neutral', description: '你带着样本结束了考察。',
    collect: ({ world }) => ({ depth: world.depth, gold: world.gold }),
    ui: { stats: [{ key: 'depth', label: '撤离楼层', unit: '层' }, { key: 'gold', label: '带回金币', unit: '枚' }] }
  },
  lost: { name: '迷失深渊', outcome: 'loss', description: '最后一支火把熄灭了。' }
}

const tools = {
  'item.demo-compass': ['深层罗盘', '选择目标楼层，可反复使用。', 'staff', 'floors'],
  'item.demo-seal': ['结局印章', '选择胜利、撤离或失败，确认后结束本局。', 'stone', 'endings']
}

export const toolItems = Object.fromEntries(Object.entries(tools).map(([kind, [name, desc, frame]]) => [kind, {
  usage: ['use'], action: 'use', consumable: false, desc: () => desc,
  display: { name, glyph: '◆', color: '#80d6ff', texture: `core.items#${frame}` },
  on_use(item, world, { targetCell }) {
    if (kind === 'item.demo-compass') return floors.includes(targetCell) && world.runtime.actions.stairs.stairs({ compassDepth: targetCell })
    return Object.hasOwn(endings, targetCell) && world.runtime.endRun(`demo.${targetCell}`)
  }
}]))

// 在命令检查阶段弹窗，取消不消耗回合。
async function choose(ctx) {
  const item = ctx.world.items[ctx.payload.itemId]
  const tool = tools[item?.kind]
  if (!tool || ctx.payload.usage && ctx.payload.usage !== 'use') return
  const view = `demo.${tool[3]}`
  const answer = await ctx.ui.modal({ view, props: { depth: ctx.world.depth } })
  if (!answer.ok) return ctx.reject('cancel')
  const value = answer.value
  if (view === 'demo.floors' ? !floors.includes(value) || value === ctx.world.depth : !Object.hasOwn(endings, value)) return ctx.reject('无效选择')
  ctx.intent.targetCell = value
}

// 仅罗盘使用的入口。跳过脚下格检查，目标校验、读层和提交仍走楼梯管线。
function jump(ctx) {
  if (!floors.includes(ctx.compassDepth)) return
  const { world } = ctx
  ctx.hero = $hero(world)
  ctx.from = Object.freeze({ branch: world.branch, depth: world.depth })
  ctx.dir = Math.sign(ctx.compassDepth - world.depth)
  ctx.target = { branch: world.branch, depth: ctx.compassDepth, landing: 'entrance' }
  return GOTO('stairs:guard')
}

export const toolListeners = {
  'use:check': [{ order: 10, fn: choose }],
  'stairs:check': [{ order: -10, fn: jump }]
}

export function startTools({ hero, runtime, world }) {
  if (!hero) return
  for (const kind of Object.keys(tools)) give(world, hero, runtime.content.arcts[kind])
}

const cancel = { type: 'button', text: '取消', cancel: true }

export const toolViews = {
  floors: {
    title: '深层罗盘',
    render: ({ props }) => [
      { type: 'text', text: `当前在第 ${props.depth} 层。跳过的楼层不会生成。` },
      ...floors.filter(d => d !== props.depth).map(d => ({ type: 'button', text: `前往第 ${d} 层`, submit: d })), cancel
    ]
  },
  endings: {
    title: '结局印章',
    render: () => [
      { type: 'text', text: '选择后立即结算，清除本局存档并写入战绩。' },
      ...Object.entries(endings).map(([id, e]) => ({ type: 'button', text: `${({ win: '胜利', neutral: '中立', loss: '失败' })[e.outcome]} · ${e.name}`, submit: id })), cancel
    ]
  },
  report: {
    title: '深渊征服者', layout: 'page',
    render: ({ props: { ending } }) => [
      { type: 'text', text: ending.name }, { type: 'text', text: ending.description },
      { type: 'stat', label: '终点', value: `第 ${ending.data.depth} 层` },
      { type: 'stat', label: '实际到访', value: `${ending.data.visited} 层` },
      { type: 'slot', name: 'ending.extra' }
    ]
  }
}
