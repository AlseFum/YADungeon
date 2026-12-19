<script setup>
import { ref, watch } from 'vue'
import { game, closePanel, contentUI, tracked, viewContext } from '../session/game.js'
import ContentView from '../components/ContentView.vue'
import PixelPanel from '../components/PixelPanel.vue'
import BagPanel from './BagPanel.vue'
import LogPanel from './LogPanel.vue'
import FloorPanel from './FloorPanel.vue'
import CharacterPanel from './CharacterPanel.vue'
import SettingsPanel from './SettingsPanel.vue'
import PausePanel from './PausePanel.vue'
import DebugPanel from './DebugPanel.vue'

defineEmits(['title'])

const ui = tracked(() => contentUI())
const closeView = () => {
  if (!game.busy && !game.modal) viewContext().close()
}
const cancelModal = () => viewContext().cancel()

// 等待命令时触发按钮可能被禁用或消失，恢复交互后把键盘焦点留在自由页内。
const page = ref(null)
watch(() => game.busy || !!game.modal || !!game.select, (waiting) => {
  const panel = page.value?.$el
  if (!waiting && panel && !panel.contains(document.activeElement)) panel.focus({ preventScroll: true })
}, { flush: 'post' })

function toPanel(name) {
  if (name === 'close') closePanel()
  else game.panel = name
}
</script>

<template>
  <div v-if="game.panel && !game.modal && !game.view && (!game.select || game.select.debug)" v-show="!game.select" class="panel-layer" @click.self="closePanel">
    <BagPanel v-if="game.panel === 'bag'" @close="closePanel" />
    <LogPanel v-else-if="game.panel === 'log'" @close="closePanel" />
    <FloorPanel v-else-if="game.panel === 'floor'" @close="closePanel" />
    <CharacterPanel v-else-if="game.panel === 'character'" @close="closePanel" />
    <SettingsPanel
      v-else-if="game.panel === 'settings'"
      @close="closePanel"
      @title="$emit('title')"
    />
    <DebugPanel v-else-if="game.panel === 'debug'" @close="closePanel" />
    <PausePanel
      v-else-if="game.panel === 'pause'"
      @close="closePanel"
      @panel="toPanel"
      @title="$emit('title')"
    />
  </div>

  <!-- 选格要露出地图，等待式对话框则盖住自由页。两者都保留自由页的局部状态。 -->
  <div
    v-if="game.view && !game.end"
    v-show="!game.select"
    class="panel-layer content-layer"
    :class="{ 'content-page': ui.views[game.view.view]?.layout === 'page' }"
    :inert="!!game.modal"
    @click.self="closeView"
  >
    <PixelPanel
      ref="page"
      :key="game.view.view"
      :title="ui.views[game.view.view]?.title || game.view.view"
      :closable="!game.busy"
      @close="closeView"
    >
      <ContentView :ui="ui" :view="game.view.view" :props="game.view.props" />
    </PixelPanel>
  </div>
  <div v-if="game.modal" class="panel-layer content-layer" @click.self="cancelModal">
    <PixelPanel
      :key="game.modal.view"
      :title="ui.views[game.modal.view]?.title || game.modal.view"
      tone="sheet"
      @close="cancelModal"
    >
      <ContentView :ui="ui" :view="game.modal.view" :props="game.modal.props" modal />
    </PixelPanel>
  </div>
</template>

<style scoped>
.content-layer { z-index: 25; }
.content-layer :deep(.pixel-panel) { min-width: 0; overflow-wrap: anywhere; }
.content-page {
  padding: max(8px, env(safe-area-inset-top)) max(8px, env(safe-area-inset-right)) max(8px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left));
  background: var(--panel-3, #23261f);
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
}
.content-page :deep(.pixel-panel) { width: min(100%, 1040px); height: 100%; max-height: none; }
</style>
