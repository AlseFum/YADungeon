// 即时结算与历史回看共用同一份纯数据，不从当前游戏补取历史数据。
import { readonly } from 'vue'
import { achievementRows, previewContent } from '../../engine/api/index.js'
import { getRuntime, heroOf, prepareAssets } from './state.js'

export function runRecord({ world, content }) {
  const hero = heroOf(world)
  const ending = world.ending ? structuredClone(world.ending) : null
  let deepest = world.depth ?? 1
  for (const key of Object.keys(world.levels ?? {})) {
    const depth = Number(key.slice(key.lastIndexOf(':') + 1))
    if (Number.isSafeInteger(depth)) deepest = Math.max(deepest, depth)
  }
  return {
    deepest,
    ending,
    won: ending ? ending.outcome === 'win' : !!world.win,
    achievements: achievementRows(content.achievements, world.achievements).filter(row => row.unlocked),
    depth: world.depth ?? 1,
    gold: world.gold ?? 0,
    turns: Math.round(world.now ?? 0),
    hp: Math.max(0, hero?.hp ?? 0),
    maxHp: hero?.maxHp ?? 30,
    seed: world.rng?.seed ?? null,
    name: world.name ?? '无名冒险者',
    at: Date.now()
  }
}

export const outcomeOf = run => run.ending?.outcome ?? (run.won ? 'win' : 'loss')
export const endingName = run => run.ending?.name || ({ win: '走出了地牢', loss: '倒在半路', neutral: '冒险结束' })[outcomeOf(run)]

export function endingStats(run) {
  const { ui, data } = run.ending ?? {}
  const stats = Array.isArray(ui?.stats) && ui.stats.filter(row => typeof row?.key === 'string')
  if (stats?.length) return stats.map(({ key, label, unit }) => {
    const value = Object.hasOwn(data ?? {}, key) ? data[key] : null
    return { label: label ?? key, value: value == null ? '—' : `${value}${unit ?? ''}` }
  })
  return [
    { label: '抵达', value: `第 ${run.depth ?? 1} 层` },
    { label: '金币', value: run.gold ?? 0 },
    { label: '回合', value: run.turns ?? 0 },
    { label: '生命', value: `${run.hp ?? 0} / ${run.maxHp ?? 30}` }
  ]
}

export function endingPresentation(record, history) {
  const { ending } = record
  if (!ending) return null
  let content
  if (history) {
    if (!Array.isArray(ending.manifest) || !ending.manifest.length) return null
    try {
      content = previewContent(ending.manifest)
      prepareAssets(content)
    } catch {
      // 缺包或依赖变更：仍能用快照里的名称、描述和统计定义回看。
      return null
    }
  } else content = getRuntime()?.content
  const ui = content?.ui
  if (!ui) return null
  const view = ending.ui?.view
  return {
    ui,
    view: typeof view === 'string' && Object.hasOwn(ui.views ?? {}, view) ? view : null,
    context: { fallbackOnError: true, props: readonly({ ending, record, history }) }
  }
}
