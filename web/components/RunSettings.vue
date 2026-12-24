<script setup>
import { vSlideSwitch } from '../components/slide-switch.js'
import { computed, ref, shallowRef } from 'vue'
import {
  currentSettings, optionState, packCatalog, previewSettings, runSettings,
  saveRunSettings, updateRunOptions
} from '../session/game.js'
import GameIcon from './GameIcon.vue'
import IconButton from './IconButton.vue'
import RunOption from './RunOption.vue'
import LocalPacks from './LocalPacks.vue'
import '../styles/run-settings.css'

const props = defineProps({
  current: Boolean,
  starting: Boolean,
  packs: Boolean
})
const groupNames = {
  'newRun.hero': '角色',
  'newRun.rules': '规则',
  'newRun.world': '世界',
  'newRun.advanced': '高级',
  newRun: '开局',
  runtime: '局内'
}
const groupIcons = { 'newRun.hero': 'stats', 'newRun.world': 'depth', 'newRun.rules': 'journal', 'newRun.advanced': 'prefs' }
const catalog = shallowRef(packCatalog())
const names = computed(() => new Map(catalog.value.map(pack => [pack.id, pack.label || pack.id])))
const packNames = ids => ids.map(id => names.value.get(id) || id).join('、')
const manifest = shallowRef([])
const preview = shallowRef(null)
const values = shallowRef({})
const error = ref('')
const notice = ref('')
const fields = ref(null)
let saved

// 只在切换内容包时重新装配，允许逐字输入数字。切包后使用修正过的选项，避免保留已移除的职业。
const refresh = () => {
  error.value = notice.value = ''
  try {
    preview.value = props.current ? saved : previewSettings(manifest.value, { ...saved.values, ...values.value })
    if (!preview.value) error.value = '当前没有进行中的冒险。'
    else values.value = { ...preview.value.values }
  } catch (err) {
    preview.value = null
    error.value = err.message || String(err)
  }
}
const reset = () => {
  saved = props.current ? currentSettings() : runSettings()
  values.value = {}
  const original = saved?.manifest || []
  const missing = catalog.value.filter(pack => pack.required && !original.includes(pack.id))
  manifest.value = props.current ? original : [...missing.map(pack => pack.id), ...original]
  refresh()
  if (preview.value) saved = { manifest: original, values: preview.value.values }
}
reset()

const packs = computed(() => [
  ...catalog.value,
  ...manifest.value.filter(id => !names.value.has(id)).map(id => ({ id, description: '内容包不可用，请取消勾选。' }))
])
const imported = () => {
  catalog.value = packCatalog()
  refresh()
}
const togglePack = (id, checked) => {
  manifest.value = checked ? [...manifest.value, id] : manifest.value.filter(item => item !== id)
  refresh()
}

const locked = def => Object.hasOwn(def, 'lock') || def.edit === 'locked' || def.edit === 'preset'
const profession = computed(() => {
  const options = preview.value?.options ?? {}
  const def = options['core.profession'] ?? Object.values(options).find(d => d.ui?.summary && optionState(d, values.value).visible)
  return def?.choices?.find(choice => choice.id === values.value[def.id])
})
const groups = computed(() => {
  const result = new Map()
  const defs = preview.value?.options || {}
  for (const def of Object.values(defs)) {
    const state = optionState(def, values.value)
    if (!state.visible) continue
    if (props.starting && def.id === 'core.profession' && def.choices?.length === 1 && profession.value) continue
    let reason = ''
    if (locked(def)) reason = def.reason || (def.edit === 'preset' ? '由预设指定' : '内容包已固定此项')
    else if (props.current && def.edit !== 'runtime') reason = def.reason || '只能在开局前修改'
    else if (!state.enabled) {
      const depends = def.dependsOn?.map(id => defs[id]?.label || id).join('、')
      reason = def.reason || (depends ? `需先调整${depends}` : '当前条件未满足')
    }
    const slot = def.ui?.slot || '其他'
    if (!result.has(slot)) result.set(slot, [])
    result.get(slot).push({ def, reason })
  }
  for (const rows of result.values()) {
    rows.sort((a, b) => (a.def.ui?.order ?? 0) - (b.def.ui?.order ?? 0))
  }
  return result
})
const change = (id, value) => {
  error.value = notice.value = ''
  values.value = { ...values.value, [id]: value }
}
const patch = computed(() => {
  const result = {}
  for (const rows of groups.value.values()) {
    for (const { def, reason } of rows) {
      if (reason) continue
      const value = values.value[def.id]
      if (JSON.stringify(value) !== JSON.stringify(saved.values[def.id])) result[def.id] = value
    }
  }
  return result
})
const dirty = computed(() => Object.keys(patch.value).length > 0 || JSON.stringify(manifest.value) !== JSON.stringify(saved?.manifest))
const save = () => {
  if (!preview.value) return false
  const invalid = fields.value?.querySelector('input:invalid')
  if (invalid) {
    error.value = '请检查玩法参数中的数字范围和格式。'
    if (!props.packs) {
      const section = invalid.closest('details')
      if (section) section.open = true
      invalid.reportValidity()
    }
    return false
  }
  try {
    if (props.current) {
      if (dirty.value) updateRunOptions(patch.value)
      reset()
      notice.value = '已应用到本局。'
    } else {
      const result = saveRunSettings(preview.value.manifest, values.value)
      saved = preview.value = result
      manifest.value = result.manifest
      values.value = { ...result.values }
      error.value = ''
      notice.value = '已保存下次开局设置。'
    }
    return true
  } catch (err) {
    error.value = err.message || String(err)
    return false
  }
}

defineExpose({ profession, save })
</script>

<template>
  <div class="run-settings">
    <p v-if="!starting" class="run-hint">
      <template v-if="current">仅修改本局可调整的参数，不影响下次开局。</template>
      <template v-else>下次开局和读档都会加载所选内容包。玩法参数仅用于新局，读档沿用存档中的参数。</template>
    </p>
    <p v-if="preview && !starting" class="run-order">
      {{ current ? '本局' : '下次开局' }} · 加载顺序
      <span>{{ preview.manifest.map(id => names.get(id) || id).join(' → ') || '无' }}</span>
    </p>
    <LocalPacks v-if="props.packs" :manifest="manifest" :dirty="dirty" @imported="imported" />
    <div v-if="props.packs" class="setting-list">
      <label v-for="pack in packs" :key="pack.id" class="setting-row">
        <span class="setting-row__text">
          <strong>{{ pack.label || pack.id }} <small v-if="pack.required" class="run-lock">必选</small></strong>
          <span v-if="pack.description" class="run-hint">{{ pack.description }}</span>
          <span v-if="pack.requires?.length" class="run-hint">依赖：{{ packNames(pack.requires) }}</span>
          <span v-if="pack.after?.length" class="run-hint">在这些包之后加载：{{ packNames(pack.after) }}</span>
          <span v-if="pack.conflicts?.length" class="run-lock">冲突：{{ packNames(pack.conflicts) }}</span>
        </span>
        <input
          v-slide-switch type="checkbox" class="switch" role="switch" :disabled="pack.required"
          :checked="manifest.includes(pack.id)" @change="togglePack(pack.id, $event.target.checked)"
        />
      </label>
    </div>
    <div v-show="!props.packs" ref="fields" class="run-fields">
      <p v-if="preview && !groups.size" class="run-hint">已加载的内容包没有可显示的玩法参数。</p>
      <component v-for="[slot, rows] in groups" :key="slot" :is="starting ? 'section' : 'details'"
        :open="starting ? undefined : true" :class="starting ? 'journey-group' : 'run-group'">
        <component :is="starting ? 'h3' : 'summary'">
          <GameIcon :name="groupIcons[slot] ?? 'prefs'" :size="16" />
          {{ groupNames[slot] || slot }}
          <small v-if="!starting">{{ rows.length }} 项</small>
          <GameIcon v-if="!starting" class="run-chevron" name="chevron" :size="12" />
        </component>
        <RunOption
          v-for="{ def, reason } in rows" :key="def.id" :def="def" :reason="reason"
          :preview="preview" :values="values" @change="change(def.id, $event)"
        />
      </component>
    </div>
    <p v-if="error" role="alert" class="run-error">{{ error }}</p>
    <template v-if="!starting">
      <p v-if="!error" role="status" class="run-hint">{{ dirty ? '草稿未保存，关闭设置会放弃更改。' : notice }}</p>
      <div class="settings-actions">
        <IconButton variant="primary" :disabled="!preview || !dirty" :label="current ? '确认应用到本局' : '确认保存'" @click="save" />
        <IconButton variant="ghost" :disabled="!dirty" label="撤销更改" @click="reset" />
      </div>
    </template>
  </div>
</template>
