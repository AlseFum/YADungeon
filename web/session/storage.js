// 浏览器设置与快捷位的 localStorage 封装。
// 存储不可用（隐私模式、配额满）时静默降级，游戏本身仍可玩。

const PREFIX = 'yadungeon.web.v2.'
export const KEYS = {
  debugMacros: `${PREFIX}debug-macros`,
  settings: `${PREFIX}settings`,
  localPacks: `${PREFIX}local-packs`,
  runSettings: `${PREFIX}run-settings`
}

export const quickSlotsKey = slotId => `yadungeon.web.saves.v2.quick-slots:${slotId}`

export function readJson(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key)
    return raw == null ? fallback : JSON.parse(raw)
  } catch {
    return fallback
  }
}

export function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function remove(key) {
  try {
    localStorage.removeItem(key)
  } catch {
    /* ignore */
  }
}
