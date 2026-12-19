<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { assetManager, deleteSave, game, resumeRun, titleContent } from '../session/game.js'
import ContentSlot from '../components/ContentSlot.vue'
import ContentView from '../components/ContentView.vue'
import GameIcon from '../components/GameIcon.vue'
import IconButton from '../components/IconButton.vue'
import PixelPanel from '../components/PixelPanel.vue'
import SettingsBody from '../panels/SettingsBody.vue'

const emit = defineEmits(['new'])

const panel = ref(null)
const managing = ref(false)
const title = computed(titleContent)
const saves = computed(() => game.saveSlots.filter(slot => slot.meta))
const hasSave = computed(() => saves.value.length > 0)
const hasEmpty = computed(() => game.saveSlots.some(slot => !slot.meta))
const context = computed(() => ({
  ...title.value.context,
  resume() { panel.value = null; resumeRun() },
  open(view, props) {
    if (title.value.ui.views[view]) panel.value = { view, props }
  },
  close() { panel.value = null }
}))
const active = computed(() => title.value.ui.views[panel.value?.view])

function openSaves() {
  managing.value = false
  panel.value = 'saves'
}

function startNew() {
  if (hasEmpty.value) emit('new')
  else openSaves()
}

function continueSlot(slotId) {
  panel.value = null
  resumeRun(slotId)
}

async function removeSlot(slotId) {
  const meta = game.saveSlots.find(slot => slot.id === slotId)?.meta
  if (!meta) return
  if (!window.confirm(`删除存档 ${slotId}（第 ${meta.depth} 层）？进度和快捷栏都会清除。`)) return
  await deleteSave(slotId)
  if (!hasSave.value) panel.value = null
}

const now = ref(Date.now())
watch(panel, (value, _, onCleanup) => {
  if (value !== 'saves') return
  const tick = () => { now.value = Date.now() }
  tick()
  const timer = setInterval(tick, 60000)
  onCleanup(() => clearInterval(timer))
})

function when(at) {
  if (!Number.isFinite(at) || at <= 0) return '—'
  const minutes = Math.floor((now.value - at) / 60000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  if (minutes < 1440) return `${Math.floor(minutes / 60)} 小时前`
  return `${Math.floor(minutes / 1440)} 天前`
}

function onKey(event) {
  if (event.key === 'Escape' && panel.value) panel.value = null
}

onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <main class="title-screen">
    <div class="title-atmosphere" aria-hidden="true">
      <div class="title-clusters" />
      <div class="title-archrow" />
      <div class="title-vignette" />
    </div>

    <div class="title-inner">
      <section class="title-lockup">
        <h1 class="wordmark">
          <img :src="assetManager()?.frame('core.title')?.image.src ?? '/assets/interfaces/ya-dungeon.svg'" width="144" height="45" alt="YA Dungeon" />
        </h1>

        <nav class="title-menu" aria-label="标题菜单">
          <IconButton
            v-if="hasSave"
            variant="primary"
            class="title-menu__wide"
            icon="enter"
            label="继续冒险"
            @click="openSaves"
          />
          <IconButton
            :variant="hasSave ? 'line' : 'primary'"
            class="title-menu__wide"
            icon="seed"
            label="新的冒险"
            @click="startNew"
          />
          <ContentSlot name="title.menu" :ui="title.ui" :context="context" />
          <IconButton variant="line" class="title-menu__wide" icon="prefs" label="设置" @click="panel = 'settings'" />
          <IconButton variant="line" class="title-menu__wide" icon="magnify" label="调试" @click="game.screen = 'debug'" />
        </nav>
        <div v-if="game.resumeError" role="alert" class="resume-error">
          {{ game.resumeError }}
          <button type="button" @click="panel = 'packs'">检查内容包设置</button>
        </div>
      </section>
    </div>
    <span class="title-version">v0.4.0</span>

    <div v-if="panel" class="title-modal" @click.self="panel = null">
      <PixelPanel v-if="panel === 'saves'" title="冒险存档" icon="journal" tone="sheet" @close="panel = null">
        <div class="save-slots">
          <button v-for="{ id, meta } in saves" :key="id" type="button"
            class="save-slot" :class="{ recent: game.activeSaveId === id, removing: managing }"
            @click="managing ? removeSlot(id) : continueSlot(id)">
            <span class="slot-number" :aria-label="`存档 ${id}`">0{{ id }}</span>
              <span class="summary">
                <span class="heading">
                  <strong>第 {{ meta.depth }} 层</strong>
                  <span v-if="game.activeSaveId === id" class="badge">上次</span>
                  <span v-if="meta.level">Lv.{{ meta.level }}</span>
                </span>
                <span class="stats">
                  <GameIcon name="heart" :size="13" /><span>{{ meta.hp }}/{{ meta.maxHp }}</span>
                  <GameIcon name="coin" :size="14" />{{ meta.gold }}
                </span>
                <span class="stamp">上次游玩 {{ when(meta.savedAt) }}</span>
              </span>
              <span class="slot-action"><GameIcon :name="managing ? 'close' : 'enter'" :size="17" />{{ managing ? '删除' : '继续' }}</span>
          </button>
        </div>
        <footer class="slot-tools">
          <span v-if="managing">选择要删除的冒险</span>
          <span v-else-if="!hasEmpty">存档已满，可在管理中删除</span>
          <button v-if="hasSave" type="button" :aria-pressed="managing" @click="managing = !managing">{{ managing ? '完成' : '管理' }}</button>
        </footer>
      </PixelPanel>
      <PixelPanel v-else
        :title="active?.title ?? '设置'"
        :icon="active?.icon ?? (active ? 'gold' : 'prefs')"
        tone="title"
        @close="panel = null"
      >
        <ContentView v-if="active" :key="panel.view" :view="panel.view" :props="panel.props" :ui="title.ui" :context="context" />
        <SettingsBody v-else :initial-page="panel === 'packs' ? 'packs' : 'general'" />
      </PixelPanel>
    </div>
  </main>
</template>

<style scoped>
.title-menu :deep([data-slot="title.menu"]) { grid-column: 1 / -1; }
.title-menu :deep(.cv-button) { min-height: 50px; font-size: 17px; gap: 12px; }
@media (max-height: 440px) {
  .title-menu :deep(.cv-button) { font-size: 14px; }
}
.resume-error { width: min(320px, 85vw); font-size: 14px; color: var(--ink); line-height: 1.6; padding: 10px; background: var(--panel); overflow-wrap: anywhere; }
.resume-error button { display: block; margin: auto; color: var(--gold); min-height: 44px; text-decoration: underline; }

.save-slots { display: grid; gap: 8px; font-variant-numeric: tabular-nums; }
.save-slot {
  display: grid; grid-template-columns: 32px minmax(0, 1fr) auto; align-items: center; gap: 10px;
  padding: 9px 12px; min-height: 76px; color: var(--ink); text-align: left;
  background: var(--panel-3); border: 1px solid var(--line); box-shadow: var(--inlay); cursor: pointer;
}
.slot-number { color: var(--ink-dim); font: 18px var(--font-pixel); text-align: center; }
.summary { display: grid; gap: 5px; min-width: 0; }
.heading, .stats, .slot-tools { display: flex; align-items: center; gap: 6px; }
.heading { font-size: 12px; color: var(--ink-dim); }
.heading strong { color: var(--ink); font: 16px var(--font-pixel); }
.stats { font-size: 13px; }
.stats > :first-child { color: #ff897d; }
.stats > span:nth-child(2) { margin-right: 6px; }
.stamp, .slot-tools { color: var(--ink-dim); font-size: 12px; }
.slot-action { display: grid; justify-items: center; gap: 4px; font-size: 13px; color: var(--teal); }
.recent { border-color: var(--gold); background: var(--panel-2); box-shadow: inset 3px 0 var(--gold-deep); }
.recent :is(.slot-number, .slot-action), .badge { color: var(--gold-hi); }
.badge { background: var(--panel); padding: 1px 4px; }
.slot-tools { justify-content: space-between; margin-top: 4px; }
.slot-tools button { margin-left: auto; padding: 0 12px; min-height: 44px; color: var(--gold-hi); font-size: 14px; cursor: pointer; }
.save-slot:hover:enabled, .slot-tools button:hover { background: var(--panel-2); border-color: var(--gold); }
.save-slot.removing { border-color: #cd796b; box-shadow: none; }
.removing .slot-action { color: #ff9988; }
.save-slot:disabled { opacity: .5; cursor: default; }
@media (min-width: 600px) {
  .save-slots { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 360px), (min-width: 600px) {
  .summary { gap: 2px; }
  .save-slots { gap: 4px; }
  .save-slot { grid-template-columns: 22px minmax(0, 1fr) auto; padding: 6px; gap: 6px; }
  .slot-number { font-size: 15px; }
}
</style>
