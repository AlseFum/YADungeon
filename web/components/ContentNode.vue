<script setup>
import { computed, ref } from 'vue'
import { textureStyle } from '../session/texture.js'
import GameIcon from './GameIcon.vue'
import OptionPicker from './OptionPicker.vue'
import RankBoard from './RankBoard.vue'
import ItemGlyph from './ItemGlyph.vue'
import ContentSlot from './ContentSlot.vue'
import ContentView from './ContentView.vue'

const props = defineProps({
  node: null,
  context: { type: Object, required: true },
  ui: { type: Object, required: true },
  depth: { type: Number, required: true }
})

const resolve = (value) => typeof value === 'function' ? value(props.context) : value
const node = computed(() => resolve(props.node))
const itemDialog = ref(null)
const stackLabel = computed(() => {
  const { label, have, quantity } = node.value
  return have == null ? `产出 ${label} ×${quantity}` : `${label}，需要 ${quantity}，持有 ${have}`
})
const texture = computed(() => {
  const n = node.value
  if (!n?.texture) return null
  return textureStyle(n.texture, n.width, n.height, { props: props.context.props, state: props.context.state })
})
const children = computed(() => {
  const n = node.value
  if (n.type !== 'list') return n.children ?? n.items
  const items = resolve(n.items) ?? []
  if (!items.length) return n.empty
  return n.renderItem ? items.map((item, index) => n.renderItem(item, index, props.context)) : items
})
const nested = computed(() => ({ ui: props.ui, context: props.context, depth: props.depth + 1 }))
const subject = computed(() => {
  const n = node.value
  const value = n[n.type] ?? n.value ?? n.id
  if (value && typeof value === 'object') return value
  const query = props.context.queries?.[n.type]
  if (typeof query === 'function' && value != null) return query(value) ?? {}
  return { kind: n.kind ?? value, display: n.display }
})

// 动作随上下文授权。submit 和 setValue 的 false、0、null 都是有效值。
const action = computed(() => {
  const n = node.value
  const ctx = props.context
  if (n.cancel) return ctx.cancel
  if ('submit' in n) return ctx.submit && (() => ctx.submit(resolve(n.submit)))
  if (n.command) return ctx.command && (() => ctx.command(resolve(n.command)))
  if (n.open) return ctx.open && (() => ctx.open(n.open, resolve(n.props)))
  if (n.close) return ctx.close
  if ('setValue' in n) return ctx.setValue && (() => ctx.setValue(resolve(n.setValue)))
  if (n.setState) return () => ctx.setState(resolve(n.setState))
  if (n.onClick) return () => n.onClick(ctx)
})
const disabled = computed(() => props.context.busy || !!resolve(node.value.disabled))

// 显式 bind 只更新当前 View；设置页的无绑定控件读写宿主提供的选项值。
const field = computed({
  get() {
    const n = node.value
    const ctx = props.context
    const key = n.bind ?? (ctx.setValue ? null : n.key ?? n.name ?? 'value')
    if (key != null && Object.hasOwn(ctx.state, key)) return ctx.state[key]
    return 'value' in n ? resolve(n.value) : ctx.value
  },
  set(value) {
    if (disabled.value) return
    const n = node.value
    const ctx = props.context
    if (n.onChange) n.onChange(value, ctx)
    else if (n.bind == null && ctx.setValue) ctx.setValue(value)
    else ctx.state[n.bind ?? n.key ?? n.name ?? 'value'] = value
  }
})
const choices = computed(() => resolve(node.value.options ?? node.value.values) ?? props.context.option?.choices ?? [])
const optionValue = (choice) => {
  if (!choice || typeof choice !== 'object') return choice
  return 'value' in choice ? choice.value : choice.id
}
</script>

<template>
  <template v-if="depth > 32">内容嵌套过深</template>
  <template v-else-if="node != null && typeof node !== 'boolean'">
    <span v-if="typeof node !== 'object'" class="cv-text">{{ node }}</span>
    <template v-else-if="Array.isArray(node)">
      <ContentNode v-for="(child, index) in node" :key="child?.key ?? index" :node="child" v-bind="nested" />
    </template>
    <template v-else-if="resolve(node.visible) !== false">
      <div
        v-if="['row', 'column', 'group', 'grid', 'list'].includes(node.type)"
        :class="['cv-layout', `cv-${node.type}`]"
        :style="[texture, node.type === 'grid' ? { '--columns': node.columns ?? node.cols ?? 2 } : null]"
      >
        <h3 v-if="node.title"><GameIcon v-if="node.icon" :name="node.icon" :size="18" />{{ resolve(node.title) }}</h3>
        <ContentNode :node="children" v-bind="nested" />
      </div>
      <RankBoard v-else-if="node.type === 'rankBoard'" :node="node" :busy="context.busy" @select="context.setState($event)">
        <ContentNode :node="node.action" v-bind="nested" />
      </RankBoard>
      <hr v-else-if="node.type === 'divider'" class="cv-divider">
      <span v-else-if="node.type === 'text'" class="cv-text" :style="{ color: node.color }">{{ resolve(node.text ?? node.value) }}</span>
      <GameIcon v-else-if="node.type === 'icon'" :name="node.name ?? node.icon" :size="node.size" />
      <span v-else-if="node.type === 'image' && texture" role="img" :aria-label="node.alt" class="cv-image" :style="texture" />
      <img v-else-if="node.type === 'image'" class="cv-image" :src="node.src" :alt="node.alt ?? ''" :width="node.width" :height="node.height">
      <div v-else-if="node.type === 'progress'" class="cv-meter" :class="{ 'cv-meter--compact': node.compact }">
        <div v-if="!node.compact" class="cv-stat">
          <span>{{ node.label }}</span><strong>{{ node.value }} / {{ node.max ?? 100 }}</strong>
        </div>
        <div v-if="node.compact" class="cv-track" role="meter" :aria-label="node.label ?? '进度'"
          :aria-valuenow="node.value" :aria-valuemax="node.max ?? 100" aria-valuemin="0">
          <div :style="{ width: `${Math.min(100, Math.max(0, 100 * node.value / (node.max || 100)))}%`, background: node.color || 'var(--teal)' }" />
        </div>
        <progress v-else :value="node.value" :max="node.max ?? 100" :aria-label="node.label ?? '进度'" :style="{ '--meter-color': node.color }" />
      </div>
      <div v-else-if="node.type === 'stat'" class="cv-stat">
        <span>{{ node.label }}</span><strong>{{ resolve(node.value) }}</strong>
      </div>
      <template v-else-if="node.type === 'item' && node.compact">
        <component :is="node.desc ? 'button' : 'span'" class="cv-stack" :class="{ missing: node.have < node.quantity }"
          :type="node.desc ? 'button' : undefined" :role="node.desc ? undefined : 'img'"
          :aria-haspopup="node.desc ? 'dialog' : undefined" :aria-label="stackLabel"
          @click="itemDialog?.showModal()">
          <ItemGlyph :item="subject" :size="32" />
          <strong>{{ node.quantity }}</strong>
        </component>
        <dialog v-if="node.desc" ref="itemDialog" class="cv-intro" :aria-label="node.label"
          @keydown.stop @cancel.stop @click.self="itemDialog.close()">
          <section>
            <header><ItemGlyph :item="subject" :size="44" />{{ node.label }}</header>
            <p>{{ node.desc }}</p>
            <small>{{ node.have == null ? '产出' : '需要' }} ×{{ node.quantity }}<template v-if="node.have != null"> · 持有 {{ node.have }}</template></small>
            <button type="button" class="cv-button" autofocus @click="itemDialog.close()">关闭</button>
          </section>
        </dialog>
      </template>
      <div v-else-if="node.type === 'item' || node.type === 'entity'" class="cv-row cv-object">
        <ItemGlyph :item="subject" :size="node.size ?? 24" />
        <span>{{ node.label ?? node.text ?? subject.display?.name ?? subject.name ?? subject.kind }}</span>
        <small v-if="(node.quantity ?? subject.quantity) > 1">×{{ node.quantity ?? subject.quantity }}</small>
      </div>
      <button
        v-else-if="node.type === 'button'"
        type="button"
        :aria-label="node.ariaLabel" :title="node.hint"
        :style="texture"
        :class="node.compact ? 'cv-arrow' : { 'cv-button': true, 'cv-confirm': 'submit' in node || node.primary }"
        :disabled="disabled || !action"
        :aria-pressed="resolve(node.selected)"
        @click="!disabled && action?.()"
      >
        <GameIcon v-if="node.icon" :name="node.icon" :size="18" />
        {{ resolve(node.text ?? node.label) }}
      </button>
      <OptionPicker v-else-if="node.type === 'optionPicker'" v-model="field"
        :label="node.label" :options="choices" :steps="node.steps" :inert="disabled" />
      <label v-else-if="['input', 'select', 'toggle'].includes(node.type)" class="cv-field">
        <span>{{ node.label ?? node.text ?? context.option?.label ?? context.option?.title }}</span>
        <select v-if="node.type === 'select'" v-model="field" :disabled="disabled">
          <option v-for="(choice, i) in choices" :key="i" :value="optionValue(choice)" :disabled="choice?.disabled">
            {{ choice?.label ?? choice?.title ?? choice?.text ?? optionValue(choice) }}
          </option>
        </select>
        <span v-else-if="node.type === 'toggle'" class="cv-toggle">
          <input v-model="field" type="checkbox" :disabled="disabled">
          <GameIcon :name="field ? 'checked' : 'unchecked'" :size="24" />
        </span>
        <input
          v-else
          v-model="field"
          :type="node.inputType === 'number' ? 'number' : 'text'"
          :min="node.min"
          :max="node.max"
          :step="node.step"
          :placeholder="node.placeholder"
          :disabled="disabled"
        >
      </label>
      <ContentView v-else-if="node.type === 'view'" :view="node.view ?? node.id" :props="resolve(node.props)" v-bind="nested" />
      <ContentSlot v-else-if="node.type === 'slot'" :name="node.name ?? node.slot ?? node.id" :props="resolve(node.props)" v-bind="nested" />
    </template>
  </template>
</template>

<style scoped>
.cv-layout, .cv-row, .cv-field, .cv-stat, .cv-button {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.cv-column, .cv-list, .cv-group { flex-direction: column; align-items: stretch; }
.cv-group {
  padding: 5px 7px 8px;
  border: 8px solid transparent;
  border-image: url('/assets/interfaces/derived/window.png') 6 fill / 8px stretch;
  box-shadow: 0 3px #10110e;
}
.cv-group > h3 {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 0 6px;
  border-bottom: 2px solid #1b1c18;
  box-shadow: 0 1px #66675b;
}
.cv-list > :not(:first-child) { border-top: 1px solid var(--line-soft); }
.cv-object { background: var(--panel-3); padding: 6px; box-shadow: var(--inlay); }
.cv-object small { margin-left: auto; color: var(--gold); }
.cv-row:has(> .cv-stack) { justify-content: center; gap: 5px; padding-block: 6px; container-type: inline-size; }
.cv-arrow { flex: 0 0 48px; height: 48px; padding: 0; border: 0; box-shadow: none; background: transparent; color: var(--gold-hi); font: bold 28px/1 var(--font-ui); cursor: pointer; }
.cv-arrow:enabled:hover { color: var(--teal); }
.cv-arrow:enabled:active { transform: translateX(2px); }
.cv-arrow:disabled { opacity: .38; cursor: default; }
.cv-stack {
  position: relative; display: grid; place-items: center; flex: none;
  width: min(44px, calc((100cqi - 68px) / 4)); aspect-ratio: 1;
}
button.cv-stack { padding: 0; border: 0; background: transparent; color: inherit; cursor: pointer; }
button.cv-stack:is(:hover, :focus-visible) { outline: 1px solid var(--gold); }
.cv-intro { margin: auto; padding: 0; width: min(340px, 90vw); border: 2px solid var(--gold-deep); background: var(--panel); color: var(--ink); text-align: left; }
.cv-intro::backdrop { background: #080906b8; }
.cv-intro section { display: grid; gap: 14px; padding: 18px; }
.cv-intro header { display: flex; align-items: center; gap: 12px; color: var(--gold-hi); font: 18px var(--font-pixel); }
.cv-intro p { margin: 0; line-height: 1.6; }
.cv-intro small { color: var(--gold); }
.cv-stack.missing { color: #ff9883; }
.cv-stack strong { position: absolute; bottom: 0; right: 0; background: #101418e6; padding: 0 3px; font: 14px/16px var(--font-pixel); }
@container (max-width: 190px) {
  .cv-stack :deep(.item-glyph) { transform: scale(.75); }
}
.cv-object > span:first-child { filter: drop-shadow(1px 2px #000); }
.cv-layout h3 { font: 16px var(--font-pixel); color: var(--gold); grid-column: 1 / -1; }
.cv-grid { display: grid; grid-template-columns: repeat(var(--columns), minmax(0, 1fr)); align-items: stretch; }
.cv-row { flex-wrap: wrap; }
.cv-divider { width: 100%; margin: 2px 0; border: 0; border-top: 2px solid #141410; box-shadow: 0 1px var(--line); }
.cv-text { white-space: pre-wrap; }
.cv-image { max-width: 100%; object-fit: contain; }
span.cv-image { flex-shrink: 0; image-rendering: pixelated; }
.cv-meter { flex: 1 1 100px; min-width: 0; }
.cv-meter progress { display: block; width: 100%; height: 10px; accent-color: var(--teal); }
.cv-meter--compact { flex-basis: auto; }
.cv-track { height: 5px; background: #142538; }
.cv-track > div { height: 100%; }
.cv-stat, .cv-field { justify-content: space-between; color: var(--ink-dim); }
.cv-stat { gap: 6px; }
.cv-stat::after { content: ''; flex: 1; border-bottom: 2px dotted var(--line); }
.cv-stat strong { order: 1; color: var(--gold-hi); font-variant-numeric: tabular-nums; }
.cv-button, .cv-field input, .cv-field select {
  min-height: 36px;
  max-width: 100%;
  min-width: 0;
  padding: 6px 10px;
  border: 1px solid var(--line);
  background: var(--panel-3);
  color: var(--ink);
}
.cv-field { min-height: 44px; }
.cv-field select, .cv-field input:not([type=checkbox]) { flex: 1; font-size: 16px; }
.cv-toggle { display: grid; position: relative; width: 44px; height: 44px; place-items: center; }
.cv-toggle input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer; }
.cv-toggle:focus-within { outline: 2px solid var(--gold); }
.cv-toggle:has(:disabled) { opacity: .55; }
.cv-toggle :deep(.game-icon) { pointer-events: none; }
.cv-button { justify-content: center; min-height: 44px; }
.cv-button:hover:enabled { filter: brightness(1.15); }
.cv-button:disabled, .cv-field :disabled { opacity: 0.55; cursor: not-allowed; }
.cv-group > .cv-button:last-child { margin-top: auto; }
@media (max-width: 600px) {
  .cv-grid { grid-template-columns: 1fr; }
}
@media (pointer: coarse) {
  .cv-button, .cv-field input, .cv-field select { min-height: 44px; }
  .cv-button { min-width: min(44px, 100%); }
}
</style>
