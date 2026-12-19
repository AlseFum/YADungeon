<script setup>
import { contentUI, tracked } from '../session/game.js'
import ContentView from './ContentView.vue'

const input = defineProps({
  name: { type: String, required: true },
  ui: Object,
  context: Object,
  props: Object,
  depth: { type: Number, default: 0 }
})

const ui = tracked(() => input.ui ?? contentUI())
const entries = tracked(() => ui.value.slots?.[input.name] ?? [])
</script>

<template>
  <ContentView
    v-for="entry in entries"
    :key="entry.id"
    :data-slot="name"
    :ui="ui"
    :view="entry"
    :context="context"
    :props="props"
    :depth="depth"
  />
</template>
