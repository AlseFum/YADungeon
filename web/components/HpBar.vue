<script setup>
import { computed } from 'vue'

const props = defineProps({
  hp: { type: Number, default: 0 },
  maxHp: { type: Number, default: 1 },
  compact: { type: Boolean, default: false }
})

const ratio = computed(() => Math.max(0, Math.min(1, props.hp / Math.max(1, props.maxHp))))
const tone = computed(() => (ratio.value <= 0.3 ? 'danger' : 'ok'))
</script>

<template>
  <div class="hp-bar" :class="[`hp-bar--${tone}`, { 'hp-bar--compact': compact }]" role="meter" :aria-valuenow="hp" aria-valuemin="0" :aria-valuemax="maxHp">
    <span class="hp-bar__fill" :style="{ width: `${ratio * 100}%` }" />
    <span class="hp-bar__label">{{ hp }}<span class="hp-bar__cap">/{{ maxHp }}</span></span>
  </div>
</template>
