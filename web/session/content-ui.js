// 内容包提供的界面：视图、插槽、等待式弹窗与主页视图数据。
import { achievementRows, REASON } from '../../engine/api/index.js'
import { getRuntime, game, tracked, prepareAssets } from './state.js'
import { act } from './run.js'
import { runSettings, previewSettings } from './run-settings.js'

const emptyUI = { slots: {}, views: {} }
export const contentUI = () => getRuntime()?.content?.ui ?? emptyUI

export function openView(view, props = {}) {
  if (game.modal || game.select || game.end || !contentUI().views[view]) return false
  game.view = { view, props }
  return true
}

export function requestModal({ view, props = {} }) {
  if (!contentUI().views[view]) throw new Error(`没有这个页面：${view}`)
  if (game.select || game.modal || game.end) return { ok: false, reason: REASON.CANCEL }
  return new Promise(resolve => { game.modal = { view, props, resolve } })
}

const answerModal = answer => {
  const pending = game.modal
  if (!pending) return
  game.modal = null
  pending.resolve(answer)
}

const runAchievements = tracked(() => achievementRows(getRuntime()?.content?.achievements, game.world?.achievements))

export function viewContext() {
  const runtime = getRuntime()
  return {
    queries: runtime?.queries,
    options: runtime?.world?.options ?? {},
    definitions: runtime?.content?.options ?? {},
    get achievements() { return runAchievements.value },
    command: act,
    open: openView,
    close: () => { game.view = null },
    submit: value => answerModal({ ok: true, value }),
    cancel: () => answerModal({ ok: false, reason: REASON.CANCEL })
  }
}

// 主页只展示所选包的成就定义。
export function titleContent() {
  void game.settingsRev
  const { manifest, values } = runSettings()
  let preview
  try {
    preview = previewSettings(manifest, values)
  } catch {
    // 旧选包失效时仍能从标题页进入设置修复。
    preview = previewSettings(['core'])
  }
  prepareAssets(preview)
  return {
    preview,
    ui: preview.ui ?? emptyUI,
    context: {
      hasSave: game.hasSave, definitions: preview.options, options: preview.values,
      achievements: preview.achievements ?? []
    }
  }
}
