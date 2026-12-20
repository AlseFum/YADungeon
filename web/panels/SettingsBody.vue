<script setup>
import { vSlideSwitch } from '../components/slide-switch.js'
import { ref } from 'vue'
import { resetSettings, settings, systemMotion } from '../session/settings.js'
import IconButton from '../components/IconButton.vue'
import RunSettings from '../components/RunSettings.vue'

const props = defineProps({
  inGame: { type: Boolean, default: false },
  initialPage: { type: String, default: 'general' }
})
defineEmits(['title', 'close'])

const pages = { general: '常规', packs: '内容包', options: '玩法参数' }
const page = ref(props.initialPage)
const current = ref(props.inGame && page.value !== 'packs')
const openPage = key => {
  page.value = key
  if (key === 'packs') current.value = false
}

const rows = [
  { key: 'motion', label: '动画效果' },
  { key: 'grid', label: '地图网格' },
  { key: 'showLog', label: '战斗日志浮层' },
  { key: 'autoInteract', label: '点击自动交互' }
]
</script>

<template>
  <div class="settings-body">
    <nav class="run-tabs" aria-label="设置分类">
      <button v-for="(label, key) in pages" :key="key" type="button" :aria-pressed="page === key" @click="openPage(key)">
        {{ label }}
      </button>
    </nav>
    <div v-if="inGame && page === 'options'" class="run-tabs run-tabs--scope" role="group" aria-label="参数生效范围">
      <button type="button" :aria-pressed="current" @click="current = true">当前局</button>
      <button type="button" :aria-pressed="!current" @click="current = false">下次开局</button>
    </div>
    <RunSettings v-show="page !== 'general' && !current" :packs="page === 'packs'" />
    <RunSettings v-if="inGame" v-show="page === 'options' && current" current />
    <div v-if="page === 'general'" class="setting-list">
      <label v-for="row in rows" :key="row.key" class="setting-row">
        <span class="setting-row__text">
          <strong>{{ row.label }}</strong>
        </span>
        <input
          v-slide-switch v-model="settings[row.key]"
          class="switch"
          type="checkbox"
          role="switch"
          :disabled="row.key === 'motion' && systemMotion.reduced"
        />
      </label>
      <p class="settings-note">视野内没有敌人时，点击楼梯、物品或炼金台，走近后自动上下楼、拾取或打开工坊。</p>
    </div>
    <p v-if="page === 'general' && systemMotion.reduced" class="settings-note settings-note--warn">
      系统已开启“减少动态效果”
    </p>
    <div v-if="page === 'general'" class="settings-actions">
      <IconButton v-if="inGame" variant="line" label="回到标题" @click="$emit('title')" />
      <IconButton variant="ghost" label="恢复默认" @click="resetSettings" />
    </div>
  </div>
</template>
