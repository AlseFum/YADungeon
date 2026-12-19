<script setup>
import { computed, onErrorCaptured, onMounted, ref } from 'vue'
import { game, restart, startRun, backToTitle } from '../session/game.js'
import { endingName, endingPresentation, endingStats, outcomeOf } from '../session/ending.js'
import ContentView from '../components/ContentView.vue'
import ContentSlot from '../components/ContentSlot.vue'
import IconButton from '../components/IconButton.vue'
import GameIcon from '../components/GameIcon.vue'

const props = defineProps({ record: Object })
const emit = defineEmits(['title', 'close'])
const dialog = ref(null)
const run = computed(() => props.record ?? game.end)
const outcome = computed(() => outcomeOf(run.value))
const stats = computed(() => endingStats(run.value))
const failed = ref(false)
const presentation = computed(() => failed.value ? null : endingPresentation(run.value, !!props.record))
const title = () => {
  backToTitle()
  emit('title')
}

onMounted(() => dialog.value.showModal())
onErrorCaptured(error => {
  if (!presentation.value) return
  console.warn('结算视图不可用，改用快照', error)
  failed.value = true
  return false
})
</script>

<template>
  <dialog ref="dialog" class="end-layer" :aria-label="endingName(run)" @cancel.prevent="record && emit('close')">
    <div class="end-card" :class="{ 'is-win': outcome === 'win', 'is-custom': presentation?.view }">
      <ContentView v-if="presentation?.view" :view="presentation.view" :context="presentation.context" :ui="presentation.ui" />
      <template v-else>
        <div class="end-icon">
          <GameIcon :name="{ win: 'gold', loss: 'skull', neutral: 'journal' }[outcome]" :size="40" />
        </div>
        <p class="end-kicker">{{ { win: '胜利', loss: '失败', neutral: '冒险结束' }[outcome] }}</p>
        <h1>{{ endingName(run) }}</h1>
        <p v-if="run.ending?.description" class="end-flavor">{{ run.ending.description }}</p>
        <dl class="end-stats">
          <div v-for="(row, index) in stats" :key="index"><dt>{{ row.label }}</dt><dd>{{ row.value }}</dd></div>
        </dl>
        <ContentSlot v-if="presentation" name="ending.extra" :context="presentation.context" :ui="presentation.ui" />
        <section v-if="run.achievements?.length" class="earned">
          <h2>本局成就 · {{ run.achievements.length }}</h2>
          <span v-for="entry in run.achievements" :key="entry.id">
            <GameIcon :name="entry.icon || 'gold'" :size="16" />{{ entry.name }}
          </span>
        </section>
        <p v-if="run.seed != null" class="end-seed">种子 {{ run.seed }}</p>
      </template>
      <div class="end-actions">
        <IconButton v-if="record" variant="primary" block label="返回档案" @click="emit('close')" />
        <template v-else>
          <IconButton variant="primary" block label="再来一局" @click="startRun('')" />
          <IconButton variant="line" block label="重走这座地牢" @click="restart()" />
          <IconButton variant="ghost" block label="回到标题" @click="title" />
        </template>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
dialog.end-layer { position: fixed; width: 100%; height: 100%; max-width: none; max-height: none; border: 0; color: var(--ink); grid-template-columns: minmax(0, 1fr); }
dialog.end-layer:not([open]) { display: none; }
.end-card { overflow-wrap: anywhere; }
.end-card.is-custom { width: min(680px, 100%); }
.end-card :deep(.content-view) { text-align: left; margin-top: 12px; }
.end-stats { grid-template-columns: repeat(auto-fit, minmax(min(88px, 100%), 1fr)); }
.end-stats dt, .end-seed, .end-kicker { font-size: 12px; color: var(--ink-dim); }
.end-stats dd { font-size: 14px; }
.earned { margin-block: 12px; color: var(--gold); font: 14px var(--font-pixel); }
.earned h2 { font-size: 16px; color: var(--gold-hi); margin-bottom: 6px; }
.earned span { display: inline-flex; align-items: center; gap: 5px; padding: 4px 8px; }
</style>
