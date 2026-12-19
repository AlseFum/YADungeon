<script setup>
import { computed } from 'vue'
import { textureStyle } from '../session/texture.js'
import { game } from '../session/game.js'

const props = defineProps({
  item: { type: Object, default: null },
  size: { type: Number, default: 20 }
})

const style = computed(() => {
  const item = props.item
  const ref = item?.display?.texture ?? game.world?.runtime?.content?.arcts?.[item?.kind]?.display?.texture
  return textureStyle(ref, props.size, props.size, { item, entity: item })
})
</script>

<template>
  <span v-if="style" class="item-glyph" :style="style" aria-hidden="true" />
  <span
    v-else
    class="item-glyph item-glyph--text"
    :style="{ width: `${size}px`, height: `${size}px`, color: item?.display?.color ?? '#d8cba0' }"
    aria-hidden="true"
  >{{ item?.display?.unicode ?? item?.display?.glyph ?? '?' }}</span>
</template>
