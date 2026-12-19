<script setup>
import { computed, reactive } from 'vue'
import { contentUI, game, tracked, viewContext } from '../session/game.js'
import ContentNode from './ContentNode.vue'

const input = defineProps({
  view: { type: [String, Object, Array], required: true },
  ui: Object,
  context: Object,
  props: Object,
  modal: Boolean,
  depth: { type: Number, default: 0 }
})

const ui = tracked(() => input.ui ?? contentUI())
const entry = computed(() => typeof input.view === 'string' ? ui.value.views?.[input.view] : input.view)
// 同一个挂载点的局部状态跨回合保留，切换到另一个 View 时重建。
const identity = computed(() => entry.value?.id ?? input.view)
const state = computed(() => {
  void identity.value
  return reactive(Object.create(null))
})

// 只在根部取会话能力。子 View、Slot 和设置页沿用传入的权限，不补齐缺失的操作。
function sessionContext() {
  const { queries, options, definitions, achievements, command, open, close, submit, cancel } = viewContext()
  const pending = game.modal
  if (input.modal && pending) {
    return {
      queries, options, definitions,
      submit: (value) => game.modal === pending && submit(value),
      cancel: () => game.modal === pending && cancel()
    }
  }
  const blocked = () => game.busy || game.modal || game.select || game.end
  if (blocked()) return { queries, options, definitions, achievements, busy: true }
  return {
    queries, options, definitions, achievements,
    command: (action) => !blocked() && command(action),
    open: (id, props) => !blocked() && open(id, props),
    close: () => !blocked() && close()
  }
}

const ctx = tracked(() => {
  const base = input.context ?? sessionContext()
  const local = state.value
  return {
    ...base,
    state: local,
    setState: (patch) => Object.assign(local, patch),
    props: { ...base.props, ...entry.value?.props, ...input.props }
  }
})

// render 可以是函数或静态树；Slot 也可直接指向完整 View id。
const body = computed(() => {
  const def = entry.value
  if (input.depth > 32) return '内容嵌套过深'
  if (!def) return `找不到视图：${input.view}`
  try {
    const context = ctx.value
    if (typeof def.visible === 'function' ? !def.visible(context) : def.visible === false) return null
    if (typeof def.render === 'function') return def.render(context)
    if (Array.isArray(def) || def.type) return def
    if (def.view) return { type: 'view', view: def.view }
    return def.render ?? def.node ?? def.nodes ?? def.children ?? def.body
  } catch (error) {
    if (input.context?.fallbackOnError) throw error
    console.error('内容视图渲染失败', def.id, error)
    return '无法显示此内容'
  }
})
</script>

<template>
  <div v-if="body != null && body !== false" class="content-view" :aria-busy="ctx.busy || undefined">
    <ContentNode :node="body" :context="ctx" :ui="ui" :depth="depth" />
  </div>
</template>

<style scoped>
.content-view {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: start;
  gap: 8px;
  min-width: 0;
  font: 14px/1.45 var(--font-pixel);
  color: var(--ink);
  text-shadow: 1px 1px #10110e;
  image-rendering: pixelated;
  overflow-wrap: anywhere;
}
.content-view:empty { display: none; }
</style>
