<script setup>
import { nextTick, ref, watch } from 'vue'
import { game } from '../session/game.js'
import PixelPanel from '../components/PixelPanel.vue'

defineEmits(['close'])
const list = ref(null)

function toBottom() {
  nextTick(() => {
    if (list.value) list.value.scrollTop = list.value.scrollHeight
  })
}

watch(() => game.logs.length, toBottom, { flush: 'post' })
watch(list, toBottom)
</script>

<template>
  <PixelPanel title="日志" icon="journal" tone="log" @close="$emit('close')">
    <div class="log-panel">
      <div class="log-panel__summary">
        <span>第 {{ game.world?.depth ?? 1 }} 层</span>
        <span>{{ Math.round(game.world?.now ?? 0) }} 回合</span>
        <span>{{ game.world?.gold ?? 0 }} 金币</span>
        <span v-if="game.seed != null" class="log-panel__seed">种子 {{ game.seed }}</span>
      </div>
      <ol ref="list" class="log-lines" aria-live="polite">
        <li v-for="line in game.logs" :key="line.id">
          <span class="log-turn">{{ line.turn }}</span>
          <span class="log-text">{{ line.text }}</span>
        </li>
      </ol>
      <p v-if="!game.logs.length" class="log-empty">还没有发生什么。</p>
    </div>
  </PixelPanel>
</template>
