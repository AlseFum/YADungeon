<script setup>
import PixelPanel from '../components/PixelPanel.vue'
import HelpBody from './HelpBody.vue'
defineEmits(['close'])
</script>

<template>
  <PixelPanel title="怎么玩" icon="info" tone="help" @close="$emit('close')">
    <HelpBody />
  </PixelPanel>
</template>
