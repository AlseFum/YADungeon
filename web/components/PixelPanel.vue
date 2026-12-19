<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { textureStyle } from '../session/texture.js'
import GameIcon from './GameIcon.vue'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

defineProps({
  title: { type: String, default: '' },
  icon: { type: String, default: '' },
  tone: { type: String, default: 'default' },
  closable: { type: Boolean, default: true }
})
defineEmits(['close'])

const root = ref(null)
let previousFocus = null

// 面板是真正的模态：焦点进门后循环在面板内，关闭时回到触发按钮。
function onKeydown(event) {
  if (event.key !== 'Tab' || !root.value) return
  const items = [...root.value.querySelectorAll(FOCUSABLE)]
    .filter((el) => el.getClientRects().length > 0)
  if (!items.length) {
    event.preventDefault()
    return
  }
  const first = items[0]
  const last = items[items.length - 1]
  if (event.shiftKey && (document.activeElement === first || document.activeElement === root.value)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

onMounted(() => {
  previousFocus = document.activeElement
  const first = root.value?.querySelector(FOCUSABLE)
  ;(first ?? root.value)?.focus({ preventScroll: true })
})

onBeforeUnmount(() => {
  if (previousFocus?.isConnected && previousFocus !== document.body) {
    previousFocus.focus({ preventScroll: true })
  }
})
</script>

<template>
  <section
    ref="root"
    class="pixel-panel"
    :style="textureStyle('core.window')"
    :class="`pixel-panel--${tone}`"
    role="dialog"
    aria-modal="true"
    :aria-label="title || '面板'"
    tabindex="-1"
    @keydown="onKeydown"
  >
    <span class="pixel-panel__corner tl" aria-hidden="true" />
    <span class="pixel-panel__corner tr" aria-hidden="true" />
    <span class="pixel-panel__corner bl" aria-hidden="true" />
    <span class="pixel-panel__corner br" aria-hidden="true" />
    <header v-if="title" class="pixel-panel__head">
      <GameIcon v-if="icon" :name="icon" :size="15" />
      <h2>{{ title }}</h2>
      <div v-if="$slots.meta" class="pixel-panel__meta"><slot name="meta" /></div>
      <button v-if="closable" class="pixel-panel__close" type="button" aria-label="关闭" @click="$emit('close')">
        <GameIcon name="close" :size="24" />
      </button>
    </header>
    <div class="pixel-panel__body">
      <slot />
    </div>
    <footer v-if="$slots.footer" class="pixel-panel__foot">
      <slot name="footer" />
    </footer>
  </section>
</template>
