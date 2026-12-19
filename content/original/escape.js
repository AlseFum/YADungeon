import { defineSystem, STOP, $hero } from '../../engine/api/content.js'

const atBottom = world => world.depth >= world.runtime.content.config.maxDepth

export const originalEscape = defineSystem({
  name: 'originalEscape',
  fields: ['amulet'],
  queries: {
    stairsHint(world, dir) {
      if (world.sealed) return { label: '楼梯被封印', visible: false }
      if (world.branch !== 0) return { label: dir > 0 ? '下一层' : '上一层', visible: true }
      if (dir > 0) {
        if (atBottom(world)) return { label: '取走护符', visible: !world.amulet }
        return { label: '下一层', visible: true }
      }
      if (world.depth === 1) return { label: '带着护符回到地面', visible: !!world.amulet }
      return { label: '上一层', visible: true }
    }
  }
})

// 在引擎拒绝第 0 层之前处理地面入口。其他包可在 resolve 改道进入支线。
export const escapeRule = ctx => {
  const { world, runtime, dir, from, target } = ctx
  if (from.branch !== 0 || target?.branch !== from.branch || target.depth !== from.depth + dir) return
  if (dir < 0 && from.depth === 1) {
    if (!world.amulet) runtime.log?.('需要先在最深层取得护符。')
    else {
      ctx.result = ctx.endRun('original.escape')
      if (ctx.result) runtime.log?.('你带着护符回到了地面！')
    }
    return STOP
  }
  if (dir > 0 && atBottom(world)) {
    world.amulet = true
    const hero = $hero(world)
    if (hero) hero.hp = hero.maxHp
    runtime.log?.('你取得了护符！伤势也恢复了。返回第一层入口。')
    ctx.result = true
    return STOP
  }
}

const stats = [
  { key: 'gold', label: '带回金币', unit: '枚' },
  { key: 'recipes', label: '炼成配方', unit: '种' }
]

export const escape = {
  name: '重见天日',
  description: '你带着护符回到了地面！',
  outcome: 'win',
  collect({ world }) {
    return { gold: world.gold, recipes: world.alchemyRecipes?.length ?? 0 }
  },
  ui: { view: 'original.escapeEnding', stats }
}

// 只依赖结算快照，战绩页不需要恢复整局。
export const escapeEnding = {
  title: escape.name,
  layout: 'page',
  render({ props: { ending } }) {
    return [
      { type: 'text', text: ending.description },
      {
        type: 'grid', columns: 2,
        children: stats.map(({ key, label, unit }) => ({ type: 'stat', label, value: `${ending.data[key]} ${unit}` }))
      }
    ]
  }
}
