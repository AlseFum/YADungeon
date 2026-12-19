<script setup>
import { computed, onBeforeUnmount, onMounted } from 'vue'
import { assetManager } from './session/game.js'
import { backToTitle, boot, game, prepareNewRun, saveNow } from './session/game.js'
import { loadSettings } from './session/settings.js'
import TitleScreen from './screens/TitleScreen.vue'
import DebugScreen from './screens/DebugScreen.vue'
import StartScreen from './screens/StartScreen.vue'
import ArchiveScreen from './screens/ArchiveScreen.vue'
import GameScreen from './screens/GameScreen.vue'

const chrome = computed(() => {
  const manager = assetManager()
  if (!manager) return {}
  const style = {}
  for (const [key, ref] of [['--stone-button', 'core.button'], ['--red-button', 'core.primary']]) {
    const frame = manager.frame(ref, { world: game.world, layer: 'ui' })
    if (frame) style[key] = `url(${JSON.stringify(frame.image.src)})`
  }
  return style
})

const screen = computed(() => {
  if (game.bootError) return 'error'
  if (!game.ready) return 'boot'
  return game.screen
})

function newAdventure() {
  prepareNewRun()
}

function onBeforeUnload() {
  if (game.screen === 'game' && !game.end) saveNow()
}

onMounted(() => {
  loadSettings()
  boot()
  window.addEventListener('beforeunload', onBeforeUnload)
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onBeforeUnload)
})
</script>

<template>
  <div class="app-root" :style="chrome" :data-screen="screen">
    <section v-if="screen === 'boot'" class="boot-screen">
      <div class="boot-mark">
        <span class="boot-mark__ya">YA</span>
        <span class="boot-mark__dungeon">DUNGEON</span>
      </div>
      <p class="boot-line">正在把火把点起来…</p>
      <span class="boot-bar"><i /></span>
    </section>

    <section v-else-if="screen === 'error'" class="boot-screen boot-screen--error">
      <p class="boot-line">启动失败</p>
      <pre>{{ game.bootError }}</pre>
      <p class="boot-line boot-line--muted">打开浏览器控制台可以看到完整堆栈。</p>
    </section>

    <TitleScreen v-else-if="screen === 'title'" @new="newAdventure" />
    <DebugScreen v-else-if="screen === 'debug'" @back="game.screen = 'title'" />
    <ArchiveScreen
      v-else-if="screen === 'archive'"
      @back="game.screen = 'title'"
      @new="newAdventure"
    />
    <StartScreen v-else-if="screen === 'start'" />
    <GameScreen v-else-if="screen === 'game'" @title="backToTitle" />
  </div>
</template>
