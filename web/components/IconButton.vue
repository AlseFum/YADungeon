<script setup>
import GameIcon from './GameIcon.vue'

defineProps({
  label: { type: String, required: true },
  icon: { type: String, default: '' },
  variant: { type: String, default: 'line' },
  disabled: { type: Boolean, default: false },
  block: { type: Boolean, default: false }
})
</script>

<template>
  <button
    class="icon-btn"
    :class="[`icon-btn--${variant}`, { 'is-block': block }]"
    :disabled="disabled"
    type="button"
  >
    <GameIcon v-if="icon" :name="icon" :size="15" />
    {{ label }}
  </button>
</template>