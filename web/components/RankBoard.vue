<script setup>
import GameIcon from './GameIcon.vue'

defineProps({ node: { type: Object, required: true }, busy: Boolean })
defineEmits(['select'])
</script>

<template>
  <section class="board">
    <header><span>{{ node.label }}</span><strong aria-live="polite">{{ node.balance }}</strong></header>
    <div class="choices">
      <div v-for="row in node.rows" :key="row.title" class="tier" :class="{ locked: row.locked }">
        <div class="caption">{{ row.title }}<small>{{ row.hint }}</small></div>
        <button v-for="item in row.items" :key="item.id" type="button" :disabled="busy"
          :aria-pressed="item.selected" :aria-label="`${item.name} ${item.rank}/${item.maxRank} ${item.reason ?? ''}`"
          @click="$emit('select', item.setState)">
          <GameIcon :name="item.icon" :size="27" />
          {{ item.name }}
          <span class="pips" aria-hidden="true"><i v-for="n in item.maxRank" :key="n" :class="{ filled: n <= item.rank }" /></span>
        </button>
      </div>
    </div>
    <div class="details">
      <div aria-live="polite"><strong>{{ node.title }}</strong><p>{{ node.description }}</p></div>
      <slot />
      <small>{{ node.note }}</small>
    </div>
  </section>
</template>

<style scoped>
.board, .choices, .details { display: grid; gap: 8px; min-width: 0; }
header { display: flex; justify-content: space-between; padding: 0 4px; }
strong { color: var(--gold-hi); }
.tier { display: grid; grid-template-columns: 42px repeat(3, minmax(0, 1fr)); align-items: center; gap: 6px; }
.caption, small { text-align: center; color: var(--ink-dim); }
small { display: block; font-size: 12px; }
.tier button {
  display: grid; justify-items: center; align-content: center; gap: 4px; min-height: 80px;
  padding: 4px 0; border: 2px solid var(--line); background: var(--panel-3);
  box-shadow: var(--inlay); color: var(--ink); font-size: 14px; cursor: pointer;
}
.tier button > :first-child { color: var(--teal); filter: drop-shadow(1px 2px #10110e); }
.tier button:first-of-type > :first-child { color: #ff9276; }
.tier button:nth-of-type(2) > :first-child { color: #b9adff; }
.locked button > :first-child { filter: grayscale(1); opacity: .65; }
.locked button { color: var(--ink-dim); }
.tier button:hover { border-color: var(--gold-deep); }
.tier button[aria-pressed=true] { border-color: var(--gold); color: var(--gold-hi); background: var(--panel-2); box-shadow: inset 0 -3px var(--gold-deep); }
.tier button:active { filter: brightness(1.25); }
.tier button:focus-visible { outline: 2px solid var(--ink); outline-offset: 1px; }
.pips { display: flex; gap: 5px; }
.pips i { width: 14px; height: 5px; border: 1px solid var(--ink-dim); background: var(--panel); }
.pips .filled { background: var(--gold-hi); border-color: var(--gold); }
.details { align-content: center; padding: 10px; background: var(--panel-3); box-shadow: var(--inlay); }
p { margin: 4px 0 0; min-height: 2.9em; }
.details :deep(.cv-button) { justify-content: center; min-height: 48px; }
@media (max-height: 520px) and (min-width: 540px) {
  .board { grid-template-columns: minmax(224px, 1.2fr) minmax(0, 1fr); row-gap: 2px; }
  .tier button { min-height: 68px; gap: 2px; padding: 2px 0; }
  header { grid-column: 1 / -1; }
  .details { padding: 4px; gap: 3px; }
  .details p { font-size: 13px; line-height: 1.35; margin-top: 0; }
  .details small { font-size: 12px; line-height: 1.2; }
}
</style>
