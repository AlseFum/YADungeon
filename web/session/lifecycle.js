// 页面生命周期与屏幕切换：启动、开局、读档、返回标题、选择/面板与快捷位触发。
import { assemble, COMMAND, KIND, REASON } from '../../engine/api/index.js'
import { label } from '../../engine/api/query.js'
import { getRuntime, setRuntime, game, logs, pushLog, toast, prepareAssets, heroOf, itemOf } from './state.js'
import { beginSave, initStorage, loadLevel, loadSave, resolveLoadSlot, saveNow, saveMetaOf } from './save.js'
import { loadQuickSlots, resetQuickSlots, pruneQuickSlots, openQuickPicker, defaultActionOf } from './quick-slots.js'
import { normalizeSaveSlot, SAVE_SLOT_IDS } from './save-slots.js'
import { requestModal, openView } from './content-ui.js'
import { runSettings } from './run-settings.js'
import { restoreLocalPacks } from './local-packs.js'
import { act, checkEnd } from './run.js'

let bootPromise = null

function afterWorld(message) {
  const runtime = getRuntime()
  game.resumeError = null
  prepareAssets(runtime.content)
  game.world = runtime.world
  game.maxDepth = runtime.content?.config?.maxDepth ?? null
  game.seed = game.world?.rng?.seed ?? null
  game.rev += 1
  game.view = null
  game.screen = 'game'
  game.panel = null
  game.end = null
  game.select = null
  game.picker = null
  game.busy = false
  pruneQuickSlots()
  if (message) pushLog(message)
  if (!checkEnd()) saveNow()
}

export function boot() {
  if (bootPromise) return bootPromise
  bootPromise = (async () => {
    await initStorage()
    await restoreLocalPacks()
    loadQuickSlots()
    try {
      const runtime = await assemble({
        app: {
          loadLevel,
          achievement: entry => toast(entry.name, 'achievement'),
          // 行动中的结局由 act 收尾，直接触发时等本轮监听器全部执行完再取战绩。
          ended: ending => queueMicrotask(() => {
            if (!game.busy && game.screen === 'game' && game.world?.ending === ending) checkEnd()
          }),
          modal: requestModal,
          open: openView,
          log: (text) => pushLog(text),
          // 引擎要一个目标格时，把 Promise 挂起，等玩家点地图或取消。
          select: (request) =>
            new Promise((resolve) => {
              game.select = {
                kind: request?.kind ?? KIND.OPTION,
                title: request?.title ?? '选择目标',
                from: request?.from ?? heroOf()?.pos ?? null,
                resolve
              }
              // 目标选择发生在 command 的 await 里，必须立刻收面板；否则背包挡住地图。
              game.panel = null
            })
        },
        onWarn: (warning) => console.warn('[content]', warning)
      })
      setRuntime(runtime)
      game.maxDepth = runtime.content?.config?.maxDepth ?? null
      prepareAssets(runtime.content)
      game.ready = true
      game.screen = 'title'
    } catch (error) {
      console.error(error)
      game.bootError = error?.message ?? String(error)
      game.ready = false
    }
  })()
  return bootPromise
}

export function parseSeed(text) {
  const value = String(text ?? '').trim()
  if (!value) return (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0
  if (/^\d+$/.test(value)) return Number(value) >>> 0
  // 任意字符串 → 稳定 32 位种子
  let hash = 2166136261
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

const activeRunSlot = () => {
  const id = normalizeSaveSlot(game.activeSaveId)
  return id != null && game.world && !game.end ? id : null
}

// 开局设置和实际开局共用选槽规则。首轮保存完成前，当前局也占用一个槽。
const selectNewRunSlot = (slotId, { overwrite = false } = {}) => {
  const active = activeRunSlot()
  const available = id => id !== active && !saveMetaOf(id)
  if (slotId !== undefined) {
    const id = normalizeSaveSlot(slotId)
    if (id != null && (overwrite || available(id))) return id
    toast(id == null ? '无效的存档槽' : '这个存档槽已有冒险，请先删除它。', 'bad')
    return null
  }
  const preferred = normalizeSaveSlot(game.end ? game.lastEndedSlot : game.pendingSaveSlot)
  if (preferred != null && available(preferred)) return preferred
  const id = SAVE_SLOT_IDS.find(available)
  if (id == null) toast('存档槽已满，请先删除一个旧存档。', 'bad')
  return id ?? null
}

// 标题页点「新的冒险」或空存档槽：先选定槽，再进开局设置。
export function prepareNewRun(slotId) {
  if (game.busy) return false
  const id = selectNewRunSlot(slotId)
  if (id == null) return false
  game.pendingSaveSlot = id
  game.resumeError = null
  game.screen = 'start'
  return true
}

export function startRun(seedText = '', slotId, options = {}) {
  const runtime = getRuntime()
  if (!runtime || game.busy) return false
  const id = selectNewRunSlot(slotId, options)
  if (id == null) return false
  const seed = parseSeed(seedText)
  const { manifest, values } = runSettings()
  logs.splice(0, logs.length)
  runtime.newRun({ hero: true, seed, manifest, options: values })
  beginSave(id)
  game.pendingSaveSlot = null
  game.lastEndedSlot = null
  resetQuickSlots()
  afterWorld('你推开地牢的门。火把在身后熄灭，只剩向下的路。')
  const target = Number.isFinite(game.maxDepth) ? ` · 目标：抵达第 ${game.maxDepth} 层` : ''
  pushLog(`种子 ${seed}${target}`)
  return true
}

export const resumeRun = async slotId => {
  const runtime = getRuntime()
  if (!runtime || game.busy) return false
  const id = resolveLoadSlot(slotId)
  if (id == null) {
    toast(slotId === undefined ? '没有可继续的存档' : '无效的存档槽', 'bad')
    return false
  }
  game.busy = true
  const previous = game.activeSaveId
  try {
    const raw = await loadSave(id, { lazy: true })
    if (!raw) {
      toast('没有可继续的存档', 'bad')
      return false
    }
    logs.splice(0, logs.length)
    game.activeSaveId = id
    try {
      runtime.resumeRun(raw, { manifest: runSettings().manifest })
    } catch (error) {
      game.activeSaveId = previous
      throw error
    }
    beginSave(id, runtime.world.levels)
    loadQuickSlots(id)
    game.pendingSaveSlot = null
    game.lastEndedSlot = null
    afterWorld(`你回到了第 ${runtime.world?.depth ?? 1} 层。`)
    toast('已读取本地存档', 'good')
    return true
  } catch (error) {
    game.resumeError = `已保留原存档。${error.message || '无法读取，请检查内容包设置'}`
    return false
  } finally {
    game.busy = false
  }
}

export function resolveSelect(pos) {
  const pending = game.select
  if (!pending) return
  game.select = null
  pending.resolve({ ok: true, value: pos })
}

export function cancelSelect() {
  const pending = game.select
  if (!pending) return
  game.select = null
  pending.resolve({ ok: false, reason: REASON.CANCEL })
}

export function openPanel(name) {
  if (game.select || game.modal || game.view || game.end) return
  game.picker = null
  game.panel = game.panel === name ? null : name
}

export function closePanel() {
  game.panel = null
  game.picker = null
}

export function togglePanel(name) {
  openPanel(name)
}

// triggerQuickSlot(index): boolean —— 空位打开背包挑选；有位就执行默认动作
export function triggerQuickSlot(index) {
  const item = itemOf(game.quickSlots[index])
  if (!item) {
    openQuickPicker(index)
    return false
  }
  const action = defaultActionOf(item)
  if (!action) {
    toast(`${label(item)}没有可用的操作`, 'bad')
    return false
  }
  game.picker = null
  act({ type: COMMAND.USE, itemId: item.id, usage: action })
  return true
}

export function backToTitle() {
  if (game.busy) return
  game.view = null
  if (game.world && !game.end) saveNow()
  game.screen = 'title'
  game.panel = null
  game.picker = null
  game.end = null
  game.select = null
}

export function restart() {
  if (!getRuntime()) return
  return startRun(String(game.seed ?? ''), activeRunSlot() ?? undefined, { overwrite: true })
}

export function itemName(item) {
  return label(item)
}

export function describeItem(item) {
  if (!item) return ''
  const desc = typeof item.desc === 'function' ? item.desc(item, game.world, { char: heroOf() }) : item.desc
  return desc ?? '一件说不上名字的旧物。'
}
