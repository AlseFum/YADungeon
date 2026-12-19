<script setup>
import { textureStyle } from '../session/texture.js'
import { bagLimitOf, damageRange } from '../session/engine.js'
import { computed, ref, watch } from 'vue'
import { contentUI, game, heroOf, tracked, viewContext } from '../session/game.js'
import ContentSlot from '../components/ContentSlot.vue'
import ContentView from '../components/ContentView.vue'
import ItemGlyph from '../components/ItemGlyph.vue'
import PixelPanel from '../components/PixelPanel.vue'

defineEmits(['close'])
const infoOpen = ref(false)
const tab = ref(null)
const tabs = tracked(() => {
  const { queries, options, definitions } = viewContext()
  return (contentUI().slots['hero.tabs'] ?? []).filter((entry) => {
    if (typeof entry.visible !== 'function') return entry.visible !== false
    return entry.visible({ queries, options, definitions, props: entry.props ?? {} })
  })
})
const active = computed(() => tabs.value.find((entry) => entry.id === tab.value))
watch(tabs, () => {
  if (!active.value) tab.value = null
})

const hero = computed(() => heroOf())
const heroName = computed(() => {
  const name = hero.value?.display?.name
  return name && name !== '英雄' ? name : '流浪者'
})
const hp = tracked(() => hero.value?.hp ?? 0)
const maxHp = tracked(() => hero.value?.maxHp ?? 30)
const bagCount = tracked(() => hero.value?.belongings?.backpack?.length ?? 0)
const capacity = tracked(() => (game.world && hero.value ? bagLimitOf(game.world, hero.value) : 20))
const statuses = tracked(() =>
  (hero.value?.statuses ?? [])
    .map((id) => game.world?.entities?.[id])
    .filter(Boolean)
    .map((status) => ({
      status, id: status.id,
      name: status.display?.name ?? status.kind,
      ttl: status.ttl ?? status.duration ?? null
    }))
)
const stats = tracked(() => {
  const [min, max] = game.world && hero.value ? damageRange(game.world, hero.value) : [1, 3]
  return [
    { label: '力量', value: hero.value?.str ?? 0 },
    { label: '攻击', value: `${min}–${max}` },
    { label: '金币', value: game.world?.gold ?? 0 },
    { label: '当前楼层', value: `第 ${game.world?.depth ?? 1} 层` },
    { label: '背包', value: `${bagCount.value} / ${capacity.value}` }
  ]
})
</script>

<template>
  <PixelPanel title="英雄" tone="sheet" @close="$emit('close')">
    <nav v-if="tabs.length" class="hero-tabs" aria-label="英雄分页">
      <button type="button" :aria-pressed="!active" @click="tab = null">属性</button>
      <button
        v-for="entry in tabs"
        :key="entry.id"
        type="button"
        :aria-pressed="tab === entry.id"
        @click="tab = entry.id"
      >{{ entry.title ?? entry.id }}</button>
    </nav>
    <ContentView v-if="active" :key="active.id" :view="active" />
    <section v-else class="hero-panel">
      <header class="hero-detail-head">
        <span class="hero-avatar" :style="textureStyle(hero?.display?.texture, 48, undefined, { entity: hero })" aria-hidden="true" />
        <div class="hero-detail-title">
          <h3>{{ heroName }}</h3>
          <small>生命 {{ hp }} / {{ maxHp }}</small>
          <button type="button" class="hero-info-link" :aria-expanded="infoOpen" @click="infoOpen = !infoOpen">
            {{ infoOpen ? '收起信息' : '英雄信息' }}
          </button>
        </div>
      </header>

      <div v-if="infoOpen" class="hero-info-note">
        <p>没有名字，没有来历，只有一身旧衣和刚好够走到第一层的火把。</p>
      </div>

      <dl class="hero-stat-grid">
        <div v-for="row in stats" :key="row.label">
          <dt>{{ row.label }}</dt>
          <dd>{{ row.value }}</dd>
        </div>
      </dl>

      <ContentSlot name="hero.stats" />

      <section v-if="statuses.length" class="hero-status">
        <div class="section-head">
          <h3>状态</h3>
        </div>
        <div class="hero-buffs">
          <span v-for="status in statuses" :key="status.id" class="chip">
            <ItemGlyph v-if="status.status.display?.texture" :item="status.status" :size="16" />{{ status.name }}<template v-if="status.ttl != null"> · {{ status.ttl }}</template>
          </span>
        </div>
      </section>
    </section>
  </PixelPanel>
</template>

<style scoped>
.hero-tabs { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 10px; }
.hero-tabs button {
  flex: 1 0 auto;
  min-height: 44px;
  padding: 6px 10px;
  font-size: 13px;
  color: var(--ink-dim);
  background: var(--panel);
  border: 1px solid var(--line-soft);
}
.hero-tabs button:hover, .hero-tabs button[aria-pressed='true'] {
  border-color: var(--gold-deep);
  color: var(--gold-hi);
  background: var(--panel-2);
}
.hero-tabs button[aria-pressed='true'] { box-shadow: inset 0 -2px var(--gold); }
</style>
