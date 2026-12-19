<script setup>
import { computed, nextTick, ref } from 'vue'
import GameIcon from './GameIcon.vue'

const model = defineModel({ required: true })
const props = defineProps({
  label: { type: String, required: true },
  options: { type: Array, required: true },
  steps: Boolean
})
const dialog = ref(null)
const search = ref('')
const index = computed(() => props.options.findIndex(item => item.value === model.value))
const choices = computed(() => {
  const term = search.value.trim().toLowerCase()
  return props.options.filter(item => item.label.toLowerCase().includes(term))
})
const open = async () => {
  search.value = ''
  await nextTick()
  dialog.value.showModal()
  dialog.value.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' })
}
const pick = value => {
  dialog.value.close()
  model.value = value
}
</script>

<template>
  <div class="picker">
    <button v-if="steps" type="button" :aria-label="`上一项${label}`" :disabled="index <= 0" @click="model = options[index - 1].value">‹</button>
    <button type="button" class="trigger" aria-haspopup="dialog" :aria-label="`${label}，${options[index]?.label ?? '未选择'}`" :disabled="!options.length" @click="open">
      <span>{{ options[index]?.label ?? label }}</span><GameIcon name="chevron" :size="14" />
    </button>
    <button v-if="steps" type="button" :aria-label="`下一项${label}`" :disabled="index >= options.length - 1" @click="model = options[index + 1].value">›</button>
    <dialog ref="dialog" :aria-label="label" @keydown.stop @click.self="dialog.close()">
      <section>
        <header>{{ label }}<button type="button" autofocus @click="dialog.close()">取消</button></header>
        <input v-if="options.length > 8" v-model="search" type="search" :placeholder="`搜索${label}`" :aria-label="`搜索${label}`">
        <div class="choices">
          <button v-for="item in choices" :key="item.value" type="button" :aria-pressed="item.value === model" @click="pick(item.value)">
            {{ item.label }}<GameIcon v-if="item.value === model" name="checked" />
          </button>
          <p v-if="!choices.length" role="status">没有匹配项</p>
        </div>
      </section>
    </dialog>
  </div>
</template>

<style scoped>
.picker, header, button { display: flex; align-items: center; gap: 4px; }
.picker { min-width: 0; max-width: 100%; }
button, input { min-height: 48px; border: 1px solid var(--line); background: var(--panel-3); color: var(--ink); padding: 0 10px; }
button { justify-content: space-between; cursor: pointer; }
.picker > button:not(.trigger) { width: 48px; justify-content: center; font-size: 24px; }
.trigger { flex: 1; min-width: 0; gap: 8px; }
.trigger span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
button:disabled { opacity: .45; cursor: default; }
button:active:enabled, button[aria-pressed=true] { color: var(--gold-hi); border-color: var(--gold); background: var(--panel-2); }
dialog { margin: auto; padding: 0; width: min(400px, 94vw); background: var(--panel); color: var(--ink); border: 2px solid var(--gold-deep); }
dialog::backdrop { background: #080906b8; }
section { display: flex; flex-direction: column; gap: 8px; padding: 8px; max-height: 80dvh; }
header { justify-content: space-between; color: var(--gold-hi); padding-left: 8px; font: 16px var(--font-pixel); }
input { font-size: 16px; user-select: text; }
.choices { overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; }
.choices button { width: 100%; text-align: left; overflow-wrap: anywhere; font-size: 15px; }
.choices button + button { margin-top: 4px; }
@media (max-width: 540px), (pointer: coarse) {
  dialog { margin: auto auto 0; width: 100%; max-width: none; }
  section { padding-bottom: max(8px, env(safe-area-inset-bottom)); }
}
</style>
