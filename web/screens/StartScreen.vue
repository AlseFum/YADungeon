<script setup>
import { textureStyle } from '../session/texture.js'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { startRun, game, prepareNewRun } from '../session/game.js'
import IconButton from '../components/IconButton.vue'
import GameIcon from '../components/GameIcon.vue'
import RunSettings from '../components/RunSettings.vue'

const seed = ref('')
const custom = ref(false)
const editing = ref(false)
const busy = ref(false)
const error = ref('')
const config = ref(null)
const profession = computed(() => config.value?.profession)
const pendingSlot = computed(() => game.saveSlots.find(slot => slot.id === game.pendingSaveSlot && !slot.meta) ?? null)

const begin = event => {
  if (busy.value || (custom.value && !seed.value.trim()) || event.isComposing) return
  if (!config.value.save()) {
    editing.value = true
    return
  }
  if (!pendingSlot.value) {
    error.value = '没有可用的存档槽，请返回标题删除一个旧存档。'
    return
  }
  busy.value = true
  try {
    if (!startRun(custom.value ? seed.value : '')) error.value = '无法开始新冒险，请返回标题检查存档槽。'
  } catch (err) {
    error.value = err.message || String(err)
  } finally {
    busy.value = false
  }
}

function randomSeed() {
  seed.value = String(Math.floor(Math.random() * 999999999))
}

function back() {
  if (editing.value) {
    if (!seed.value.trim()) custom.value = false
    editing.value = false
  }
  else game.screen = 'title'
}

function onKey(event) {
  if (event.key !== 'Escape' || event.isComposing) return
  event.preventDefault()
  back()
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  if (!pendingSlot.value) prepareNewRun()
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <main class="start-screen">
    <div class="start-bg" aria-hidden="true">
      <span class="start-bg__arch" />
      <span class="start-bg__glow" />
      <span class="start-bg__vignette" />
    </div>

    <header class="start-head">
      <button type="button" class="start-back" @click="back">
        <GameIcon name="chevron" :size="12" />
        返回
      </button>
      <h1>{{ editing ? '冒险设置' : '新冒险' }}</h1>
      <button type="button" class="start-settings" @click="editing ? back() : (editing = true)">
        <GameIcon v-if="!editing" name="prefs" :size="16" />{{ editing ? '完成' : '设置' }}
      </button>
    </header>
    <div class="journey">
      <section v-show="!editing" class="traveller">
        <div class="traveller-art" aria-hidden="true"><span :style="textureStyle('core.hero', 112)" /></div>
        <div>
          <h2>{{ profession?.label || '冒险者' }}</h2>
          <p v-if="profession?.description">{{ profession.description }}</p>
        </div>
        <button class="seed-summary" type="button" @click="editing = true">
          <GameIcon name="seed" :size="16" />{{ custom && seed.trim() ? seed.trim() : '随机地图' }}<GameIcon name="chevron" :size="12" />
        </button>
        <IconButton variant="primary" icon="enter" label="开始冒险" :disabled="busy || !pendingSlot" @click="begin" />
      </section>
      <section v-show="editing" class="journey-options">
        <h3><GameIcon name="seed" :size="16" /> 地图种子</h3>
        <div class="run-tabs" role="group" aria-label="地图种子">
          <button type="button" :aria-pressed="!custom" @click="custom = false">随机生成</button>
          <button type="button" :aria-pressed="custom" @click="custom = true">指定种子</button>
        </div>
        <div v-if="custom" class="seed-entry">
          <input v-model="seed" class="run-input" aria-label="指定种子" maxlength="24" placeholder="留空则随机" @keydown.enter="!$event.isComposing && back()" />
          <button type="button" aria-label="生成随机种子" @click="randomSeed"><GameIcon name="shuffle" :size="18" /></button>
        </div>
        <p v-if="custom">相同版本和配置下，用同一个种子可以重玩这张地图。</p>
        <RunSettings ref="config" starting />
      </section>
      <p v-if="error || !pendingSlot" role="alert" class="run-error">{{ error || '请返回标题管理存档，腾出一个位置。' }}</p>
    </div>
  </main>
</template>
