<script setup>
import { computed, onBeforeUnmount, onMounted, shallowRef } from 'vue'
import { game } from '../session/game.js'
import { endingName, outcomeOf } from '../session/ending.js'
import EndOverlay from './EndOverlay.vue'
import IconButton from '../components/IconButton.vue'
import GameIcon from '../components/GameIcon.vue'

const emit = defineEmits(['back', 'new'])

const selected = shallowRef(null)
const runs = computed(() => game.history ?? [])
const wins = computed(() => runs.value.filter((run) => outcomeOf(run) === 'win').length)
const deepest = computed(() => runs.value.reduce((max, run) => Math.max(max, run.deepest ?? run.depth ?? 1), 0))
const gold = computed(() => runs.value.reduce((sum, run) => sum + (run.gold ?? 0), 0))
const turns = computed(() => Math.round(runs.value.reduce((sum, run) => sum + (run.turns ?? 0), 0)))

function when(at) {
  if (!at) return '—'
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(at))
  } catch {
    return '—'
  }
}

function onKey(event) {
  if (event.key !== 'Escape' || selected.value) return
  event.preventDefault()
  emit('back')
}

onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <main class="archive-screen">
    <header class="archive-head">
      <IconButton variant="ghost" label="返回" @click="$emit('back')" />
      <p class="archive-step">地牢档案 · 最近十二趟</p>
      <span class="archive-head__spacer" />
    </header>

    <div class="archive-body">
      <section class="archive-intro">
        <p class="archive-kicker"><span /> 火把熄灭之后 <span /></p>
        <h1>走过的路</h1>
        <p class="archive-lead">点击一条记录，回看这趟冒险的结局与统计。</p>
      </section>

      <section v-if="runs.length" class="archive-summary">
        <div class="archive-stat">
          <span class="archive-stat__label">趟数</span>
          <strong>{{ runs.length }}</strong>
          <small>最近十二趟</small>
        </div>
        <div class="archive-stat">
          <span class="archive-stat__label">最深</span>
          <strong>第 {{ deepest }} 层</strong>
          <small>探索纪录</small>
        </div>
        <div class="archive-stat">
          <span class="archive-stat__label">胜利</span>
          <strong>{{ wins }}</strong>
          <small>获胜次数</small>
        </div>
        <div class="archive-stat">
          <span class="archive-stat__label">拾得金币</span>
          <strong>{{ gold }}</strong>
          <small>{{ turns }} 回合</small>
        </div>
      </section>

      <section v-if="runs.length" class="archive-list" aria-label="冒险记录">
        <div class="archive-list__head">
          <span>结果</span>
          <span>深度</span>
          <span>生命</span>
          <span>金币</span>
          <span>回合</span>
          <span>时间</span>
        </div>
        <button type="button" aria-haspopup="dialog" @click="selected = run" v-for="(run, index) in runs" :key="run.at ?? index" class="archive-row" :class="{ 'is-win': outcomeOf(run) === 'win' }">
          <span class="archive-row__result">
            <GameIcon :name="outcomeOf(run) === 'win' ? 'enter' : 'journal'" :size="12" />
            {{ endingName(run) }}
          </span>
          <span class="archive-row__depth">第 {{ run.depth ?? 1 }} 层</span>
          <span>{{ run.hp ?? 0 }}/{{ run.maxHp ?? 30 }}</span>
          <span>{{ run.gold ?? 0 }}</span>
          <span>{{ Math.round(run.turns ?? 0) }}</span>
          <span class="archive-row__when">{{ when(run.at) }}</span>
        </button>
      </section>

      <section v-else class="archive-empty">
        <span class="archive-empty__mark"><GameIcon name="journal" :size="28" /></span>
        <h2>档案还是空的</h2>
        <IconButton variant="primary" icon="enter" label="开始第一趟" @click="$emit('new')" />
      </section>

      <div class="archive-actions">
        <IconButton variant="line" label="新的冒险" @click="$emit('new')" />
        <IconButton variant="ghost" label="回到标题" @click="$emit('back')" />
      </div>
    </div>
  </main>
  <EndOverlay v-if="selected" :record="selected" @close="selected = null" />
</template>

<style scoped>
.archive-row { width: 100%; text-align: left; cursor: pointer; overflow-wrap: anywhere; }
.archive-row:hover, .archive-row:focus-visible { outline: 2px solid var(--gold); outline-offset: -2px; }
</style>
