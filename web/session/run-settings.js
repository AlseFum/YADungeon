// 下次选包与开局参数草稿、本局参数读写。偏好只存浏览器，不进入世界存档。
import { DEFAULT_MANIFEST, listPacks, optionState, previewContent, resolveOptions } from '../../engine/api/index.js'
import { KEYS, readJson, writeJson } from './storage.js'
import { getRuntime, game, toast } from './state.js'
import { saveNow } from './save.js'

export { optionState }

export const packCatalog = () => listPacks().map(({ id, label, description, requires, after, conflicts }) => ({
  id, label: label ?? id, description, requires: requires ?? [], after: after ?? [], conflicts: conflicts ?? [], required: id === 'core'
}))

let preferences = null
export function runSettings() {
  const saved = preferences ?? readJson(KEYS.runSettings)
  return {
    manifest: Array.isArray(saved?.manifest) ? [...saved.manifest] : [...DEFAULT_MANIFEST],
    values: { ...saved?.values }
  }
}

export function previewSettings(manifest, values = {}) {
  if (!manifest.includes('core')) throw new Error('请启用地牢核心')
  const preview = previewContent(manifest)
  return { ...preview, values: resolveOptions(preview.options, values, { mode: 'draft' }) }
}

export function saveRunSettings(manifest, values) {
  const preview = previewSettings(manifest, values)
  // 隐藏或禁用项可能来自之前的职业，恢复为新草稿的默认值。可编辑输入仍严格校验。
  const input = { ...preview.values }
  for (const def of Object.values(preview.options)) {
    if (optionState(def, input).enabled && Object.hasOwn(values, def.id)) input[def.id] = values[def.id]
  }
  preview.values = resolveOptions(preview.options, input)
  game.settingsRev++
  preferences = { manifest: [...preview.manifest], values: { ...preview.values } }
  if (!writeJson(KEYS.runSettings, preferences)) toast('浏览器存储不可用，设置仅在本次打开期间有效', 'bad')
  return preview
}

export function currentSettings() {
  const runtime = getRuntime()
  if (game.screen !== 'game' || !runtime?.world || game.end) return null
  const { packs, options, ui } = runtime.content
  return { manifest: [...packs], options, ui, values: { ...runtime.world.options } }
}

export function updateRunOptions(patch) {
  const runtime = getRuntime()
  if (!currentSettings()) throw new Error('还没有开局')
  runtime.updateOptions(patch)
  game.rev++
  saveNow()
  return currentSettings()
}
