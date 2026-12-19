<script setup>
import { game } from '../session/game.js'
import PixelPanel from '../components/PixelPanel.vue'
import ContentSlot from '../components/ContentSlot.vue'
import IconButton from '../components/IconButton.vue'

const emit = defineEmits(['close', 'panel', 'title'])

const items = [
  ['回到游戏', 'close'],
  ['设置', 'settings']
]

let start = null
function begin(event) {
  if (!event.isPrimary || event.button !== 0) return
  start = { id: event.pointerId, x: event.clientX, y: event.clientY }
  // 在原控件上捕获，普通点击仍由该控件处理。
  event.target.setPointerCapture(event.pointerId)
}
function finish(event) {
  if (start?.id !== event.pointerId) return
  const dx = start.x - event.clientX
  const dy = Math.abs(event.clientY - start.y)
  start = null
  if (dx >= 56 && dx > dy * 1.5) emit('panel', 'debug')
}
</script>

<template>
  <PixelPanel
    class="pause-surface"
    @pointerdown="begin"
    @pointerup="finish"
    @pointercancel="start = null"
    title="暂停" icon="chevron" tone="pause" @close="$emit('close')">
    <div class="pause">
      <p class="pause__line">第 {{ game.world?.depth ?? 1 }} 层 · 火把还亮着。</p>
      <nav class="pause__menu">
        <IconButton
          v-for="[text, action] in items"
          :key="action"
          :label="text"
          variant="line"
          block
          @click="$emit('panel', action)"
        />
        <ContentSlot name="pause.menu" />
      </nav>
      <IconButton variant="danger" block label="保存并回到标题" @click="$emit('title')" />
    </div>
  </PixelPanel>
</template>

<style scoped>
/* 浏览器只检查到最近的滚动容器，面板正文也要保留横向手势。 */
.pause-surface,
.pause-surface :deep(.pixel-panel__body) {
  touch-action: pan-y pinch-zoom;
  user-select: none;
}
</style>
