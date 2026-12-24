// 会话共享状态：Vue 响应式界面状态、当前 runtime、日志 / 提示与资源管理器。
// 其它会话模块只从这里取共享对象，不再各自持有副本。
import { computed, reactive, shallowReactive, shallowRef } from 'vue'
import { heroOf as worldHero, itemOf as worldItem } from '../../engine/api/query.js'
import { REASON } from '../../engine/api/command.js'
import { loadAssets } from '../render/assets.js'
import { SAVE_SLOT_IDS } from './save-slots.js'

export const MAX_LOGS = 400
export const MAX_HISTORY = 12
export const SLOT_COUNT = 6

export const logs = reactive([])
const manager = shallowRef(null)
export const assetManager = () => manager.value
let loadingContent
export function prepareAssets(content) {
  if (typeof Image === 'undefined' || loadingContent === content) return
  loadingContent = content
  manager.value = null
  loadAssets(content).then(result => {
    if (loadingContent === content) manager.value = result
  })
}

let runtime = null
export const getRuntime = () => runtime
export const setRuntime = (next) => { runtime = next }

let logSeq = 0
let toastTimer = 0

export const game = shallowReactive({
  ready: false,
  bootError: null,
  resumeError: null,
  settingsRev: 0,
  screen: 'boot',
  world: null,
  rev: 0,
  busy: false,
  logs,
  panel: null,
  view: null,
  modal: null,
  select: null,
  picker: null,
  toast: null,
  end: null,
  hasSave: false,
  saveMeta: null,
  saveSlots: reactive(SAVE_SLOT_IDS.map(id => ({ id, meta: null }))),
  activeSaveId: null,
  pendingSaveSlot: null,
  lastEndedSlot: null,
  maxDepth: null,
  history: [],
  seed: null,
  // 快捷栏只放物品 id；判断能不能用、怎么用都在会话层，见 quick-slots.js。
  quickSlots: reactive(Array.from({ length: SLOT_COUNT }, () => null))
})

// 引擎世界是普通对象，字段原地变更不会触发 Vue 的依赖追踪。
// 每次行动后 game.rev 自增；由它承载的 computed 才看得到世界的新样子。
export function tracked(fn) {
  return computed(() => {
    void game.rev
    return fn()
  })
}

export function heroOf(world = game.world) {
  return worldHero(world)
}

export function itemOf(id, world = game.world) {
  return worldItem(world, id)
}

export function pushLog(text) {
  if (text == null) return
  const line = String(text)
  // 时间可以带小数（速度倍率会产生非整数耗时），界面上只显示整回合。
  logs.push({ id: ++logSeq, text: line, turn: Math.round(game.world?.now ?? 0) })
  if (logs.length > MAX_LOGS) logs.splice(0, logs.length - MAX_LOGS)
}

export function toast(text, kind = 'info') {
  if (!text) return
  const id = ++logSeq
  game.toast = { id, text, kind }
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    if (game.toast?.id === id) game.toast = null
  }, kind === 'achievement' ? 1200 : 2400)
}

export function dismissToast() {
  game.toast = null
  clearTimeout(toastTimer)
}

const REASONS = {
  [REASON.INVALID_ACTION]: '这样做不行',
  [REASON.GAME_ENDED]: '这一局已经结束了',
  [REASON.UNKNOWN_COMMAND]: '无法执行这个操作',
  [REASON.NO_TARGET]: '没有可选的目标',
  [REASON.OUT_OF_RANGE]: '够不到那里'
}

export function reasonText(reason) {
  if (!reason) return '操作没有生效'
  if (REASONS[reason]) return REASONS[reason]
  return /[\u4e00-\u9fa5]/.test(reason) ? reason : `操作失败：${reason}`
}
