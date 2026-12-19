<script setup>
import PixelPanel from '../components/PixelPanel.vue'
import SettingsBody from './SettingsBody.vue'
defineEmits(['close', 'title'])
</script>

<template>
  <PixelPanel title="设置" icon="prefs" tone="settings" @close="$emit('close')">
    <SettingsBody in-game @title="$emit('title')" @close="$emit('close')" />
  </PixelPanel>
</template>
