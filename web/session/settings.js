import { computed, reactive, watch } from 'vue'
import { KEYS, readJson, writeJson } from './storage.js'

const DEFAULTS = {
  motion: true,
  grid: false,
  autoInteract: false,
  showLog: true
}

export const settings = reactive({ ...DEFAULTS })

// 系统级“减少动态效果”优先于游戏内开关：画布动画不会被 CSS 媒体查询关掉，
// 所以必须在 JS 里单独判断，否则设置页的过渡停了、地图上的位移还在动。
export const systemMotion = reactive({ reduced: false })
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  const query = window.matchMedia('(prefers-reduced-motion: reduce)')
  systemMotion.reduced = query.matches
  const onChange = (event) => {
    systemMotion.reduced = event.matches
  }
  if (query.addEventListener) query.addEventListener('change', onChange)
  else query.addListener?.(onChange)
}

export const motionOn = computed(() => settings.motion && !systemMotion.reduced)

let loaded = false
export function loadSettings() {
  if (loaded) return settings
  loaded = true
  const stored = readJson(KEYS.settings, null)
  if (stored && typeof stored === 'object') {
    for (const key of Object.keys(DEFAULTS)) {
      if (key in stored) settings[key] = stored[key]
    }
  }
  watch(settings, () => writeJson(KEYS.settings, { ...settings }), { deep: true })
  return settings
}

export function resetSettings() {
  Object.assign(settings, DEFAULTS)
}
