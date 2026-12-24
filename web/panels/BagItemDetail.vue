<script setup>
import { label, hasTrait, usageOf } from '../session/engine.js'
import { computed } from 'vue'
import { describeItem, game, heroOf } from '../session/game.js'
import ContentSlot from '../components/ContentSlot.vue'
import ItemGlyph from '../components/ItemGlyph.vue'

const props = defineProps({
  item: { type: Object, required: true },
  equippedSlot: { type: String, default: null },
  inBag: { type: Boolean, default: false },
  inContainer: { type: Boolean, default: false },
  canTakeOut: { type: Boolean, default: false },
  canStore: { type: Boolean, default: false },
  storeLabel: { type: String, default: null }
})
const emit = defineEmits(['use', 'equip', 'unequip', 'throw', 'drop', 'take', 'store'])

const usages = computed(() => usageOf(props.item, { world: game.world, char: heroOf(game.world) }))
const primaryAction = computed(() => {
  if (usages.value.includes('use')) return { usage: 'use', label: '使用' }
  if (usages.value.includes('eat')) return { usage: 'eat', label: '食用' }
  if (usages.value.includes('throw')) return { usage: 'throw', label: '投掷' }
  return null
})
const canEquip = computed(() => {
  const item = props.item
  if (!item || props.equippedSlot) return false
  return !!(item.occupies?.length || item.fits?.length || item.slot)
})
const quantity = computed(() => props.item?.quantity ?? 1)
const description = computed(() => describeItem(props.item))
const statLines = computed(() => {
  const item = props.item
  if (!item) return []
  const lines = []
  if (item.min != null && item.max != null) lines.push({ label: '伤害', value: `${item.min}–${item.max}` })
  if (item.armor != null) lines.push({ label: '护甲', value: `+${item.armor}` })
  return lines
})

function categoryOf(item) {
  if (!item) return '物品'
  if (item.display?.category) return item.display.category
  if (item.currency) return '货币'
  if (hasTrait(item, 'food')) return '食物'
  if (hasTrait(item, 'explosive')) return '爆炸物'
  if (item.occupies?.includes('weapon')) return '武器'
  if (item.occupies?.includes('body')) return '护甲'
  if (item.occupies?.includes('artifact')) return '神器'
  if (item.occupies?.some((slot) => slot.startsWith('ring'))) return '戒指'
  if (item.occupies?.some((slot) => slot === 'misc' || slot === 'neck')) return '杂项'
  if (item.occupies?.length) return '护具'
  if (usages.value.includes('throw')) return '投掷物'
  if (usages.value.includes('use')) return '药剂'
  return '杂物'
}
</script>

<template>
  <div class="item-detail">
    <div class="item-hero">
      <ItemGlyph :item="item" :size="64" />
      <div class="item-heading">
        <h3>{{ label(item) }}</h3>
        <div class="item-meta">
          <span class="chip">{{ categoryOf(item) }}</span>
          <span class="chip">数量 {{ quantity }}</span>
          <span v-if="equippedSlot" class="chip gold-chip">已装备</span>
        </div>
      </div>
    </div>

    <p v-if="description" class="item-description">{{ description }}</p>

    <dl v-if="statLines.length" class="item-stats">
      <div v-for="line in statLines" :key="line.label">
        <dt>{{ line.label }}</dt>
        <dd>{{ line.value }}</dd>
      </div>
    </dl>

    <ContentSlot
      :key="item.id"
      name="item.detail"
      :props="{ item, itemId: item.id, equippedSlot, inBag, inContainer }"
    />

    <div class="item-actions" role="group" aria-label="物品操作">
      <button
        v-if="primaryAction && !equippedSlot"
        type="button"
        class="item-action primary"
        :data-action="primaryAction.usage"
        @click="emit('use', primaryAction.usage)"
      >{{ primaryAction.label }}</button>
      <button v-if="canEquip" type="button" class="item-action" @click="emit('equip')">装备</button>
      <button v-if="equippedSlot" type="button" class="item-action" @click="emit('unequip')">卸下</button>
      <button
        v-if="!equippedSlot && usages.includes('throw') && primaryAction?.usage !== 'throw'"
        type="button"
        class="item-action"
        @click="emit('throw')"
      >投掷</button>
      <button v-if="canTakeOut" type="button" class="item-action" @click="emit('take')">取出</button>
      <button v-if="canStore" type="button" class="item-action" @click="emit('store')">
        {{ storeLabel || '放入背包' }}
      </button>
      <button
        v-if="!equippedSlot && (inBag || inContainer)"
        type="button"
        class="item-action danger"
        @click="emit('drop')"
      >丢弃</button>
    </div>
    <p v-if="!description && !primaryAction && !canEquip && !equippedSlot && !usages.includes('throw')" class="muted">
      这件物品现在派不上用场。
    </p>
  </div>
</template>
