<script setup>
import {
  COMMAND, label, inventoryOf, bagCapacityOf, bagContentsOf, carriedBagsOf, findBagForItem, isBagItem
} from '../session/engine.js'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { act, bindQuickSlot, closePanel, game, heroOf, tracked } from '../session/game.js'
import { DRAG_THRESHOLD, beginDrag } from '../session/drag.js'
import GameIcon from '../components/GameIcon.vue'
import PixelPanel from '../components/PixelPanel.vue'
import ItemGlyph from '../components/ItemGlyph.vue'
import BagItemDetail from './BagItemDetail.vue'

defineEmits(['close'])
const selectedId = ref(null)
const bagPanel = ref(null)
const activeBagId = ref(null)

// 参考版背包的装备栏只有五格：武器 / 护甲 / 神器 / 戒指 / 杂项。
// 字段仍然直接读英雄 belongings；内容里没有的槽位保持空，不另外编造物品。
const SLOTS = [
  ['weapon', '武器'],
  ['body', '护甲'],
  ['artifact', '神器'],
  ['ring', '戒指'],
  ['misc', '杂项']
]

const hero = computed(() => heroOf())
const backpack = tracked(() => inventoryOf(game.world, hero.value))
const carriedBags = tracked(() => carriedBagsOf(game.world, hero.value))
const mainItems = computed(() => backpack.value.filter((item) => !isBagItem(item)))
const activeBag = computed(() => carriedBags.value.find((bag) => bag.id === activeBagId.value) ?? null)
const contents = tracked(() => (activeBag.value ? bagContentsOf(game.world, activeBag.value) : mainItems.value))
const tabs = computed(() => {
  const list = [{ id: null, label: '背包', count: mainItems.value.length, bag: null }]
  for (const bag of carriedBags.value) {
    list.push({ id: bag.id, label: label(bag), count: bagContentsOf(game.world, bag).length, bag })
  }
  return list
})
const activeTab = computed(() => tabs.value.find((tab) => tab.id === activeBagId.value) ?? tabs.value[0])
const equipment = tracked(() => {
  const belongings = hero.value?.belongings ?? {}
  return SLOTS.map(([slot, name]) => ({
    slot,
    name,
    item: belongings[slot] != null ? game.world?.items?.[belongings[slot]] ?? null : null
  }))
})
const allItems = computed(() => [...contents.value, ...equipment.value.map((entry) => entry.item).filter(Boolean)])
const selected = computed(() => allItems.value.find((item) => item.id === selectedId.value) ?? null)
const baseCapacity = tracked(() => game.world?.bagCapacity ?? 20)
const activeCapacity = computed(() => (activeBag.value ? bagCapacityOf(activeBag.value) : baseCapacity.value))
const emptySlots = computed(() => Math.max(0, activeCapacity.value - contents.value.length))
const equippedSlot = computed(
  () => equipment.value.find((entry) => entry.item?.id === selected.value?.id)?.slot ?? null
)
const inBag = computed(() => mainItems.value.some((item) => item.id === selected.value?.id))
const inContainer = computed(() => {
  const id = selected.value?.id
  return id != null && activeBag.value?.contents?.includes(id) === true
})
const storeTarget = tracked(() => {
  if (!inBag.value || !selected.value || isBagItem(selected.value)) return null
  return findBagForItem(game.world, hero.value, selected.value)
})
const canStore = computed(() => storeTarget.value != null)
const storeLabel = computed(() => (storeTarget.value ? `放入${label(storeTarget.value)}` : '放入背包'))
const canTakeOut = computed(() => inContainer.value && mainItems.value.length < baseCapacity.value)

watch(activeBagId, () => {
  selectedId.value = null
})
watch(carriedBags, (bags) => {
  if (activeBagId.value != null && !bags.some((bag) => bag.id === activeBagId.value)) activeBagId.value = null
})

// 宽屏仍是背包右侧详情；窄屏把详情放到第二层 modal，背包本身不换内容。
const narrowQuery = typeof window !== 'undefined' ? window.matchMedia('(max-width: 819px)') : null
const narrow = ref(narrowQuery?.matches ?? false)
function onNarrowChange(event) {
  narrow.value = event.matches
}
// 拖到快捷栏：按住物品、移动超过阈值才算拖，否则会把「点一下看详情」吃掉。
// 阈值之后的移动 / 松手都交给 session/drag.js，这里只负责起手。
let grab = null

function onGrab(item, event) {
  if (event.pointerType === 'mouse' && event.button !== 0) return
  grab = { item, x: event.clientX, y: event.clientY }
}

function onGrabMove(event) {
  if (!grab) return
  const moved = Math.abs(event.clientX - grab.x) >= DRAG_THRESHOLD || Math.abs(event.clientY - grab.y) >= DRAG_THRESHOLD
  if (!moved) return
  beginDrag(grab.item, event)
  grab = null
}

function onGrabEnd() {
  grab = null
}

onMounted(() => {
  narrowQuery?.addEventListener('change', onNarrowChange)
  window.addEventListener('pointermove', onGrabMove)
  window.addEventListener('pointerup', onGrabEnd)
  window.addEventListener('pointercancel', onGrabEnd)
})
onBeforeUnmount(() => {
  narrowQuery?.removeEventListener('change', onNarrowChange)
  window.removeEventListener('pointermove', onGrabMove)
  window.removeEventListener('pointerup', onGrabEnd)
  window.removeEventListener('pointercancel', onGrabEnd)
})

// 从快捷栏空位 / 长按进来的挑选模式：点一件就绑上去，然后关掉面板。
// 挑的时候不看详情，装备栏也不参与——快捷位放的始终是背包里的东西。
const picking = computed(() => (game.picker == null ? null : game.picker))
const boundId = computed(() => (picking.value == null ? null : game.quickSlots[picking.value] ?? null))

function choose(item) {
  if (picking.value != null) {
    if (!item) return
    bindQuickSlot(picking.value, item.id)
    closePanel()
    return
  }
  selectedId.value = item?.id ?? null
}

function selectTab(tab) {
  if (activeBagId.value === tab.id) return
  activeBagId.value = tab.id
}

function closeDetail() {
  selectedId.value = null
}

async function run(fn) {
  await fn()
  if (allItems.value.some((item) => item.id === selectedId.value)) return
  // 物品被用掉/丢掉后原按钮会消失，焦点退回背包面板，避免掉到 body。
  selectedId.value = null
  await nextTick()
  bagPanel.value?.$el?.focus({ preventScroll: true })
}

function useItem(usage) {
  const item = selected.value
  if (!item || !usage) return
  run(() => act({ type: COMMAND.USE, itemId: item.id, usage }))
}
function equipItem() {
  const item = selected.value
  if (!item) return
  run(() => act({ type: 'equip', itemId: item.id }))
}
function unequipItem() {
  if (!equippedSlot.value) return
  run(() => act({ type: 'unequip', slot: equippedSlot.value }))
}
function dropItem() {
  const item = selected.value
  if (!item || (!inBag.value && !inContainer.value)) return
  run(() => act({ type: COMMAND.DROP, itemId: item.id }))
}
function takeItem() {
  const item = selected.value
  const container = activeBag.value
  if (!item || !container || !inContainer.value) return
  run(() => act({ type: 'bagTake', itemId: item.id, containerId: container.id }))
}
function storeItem() {
  const item = selected.value
  const target = storeTarget.value
  if (!item || !target || !canStore.value) return
  run(() => act({ type: 'bagStore', itemId: item.id, containerId: target.id }))
}
</script>

<template>
  <PixelPanel
    ref="bagPanel"
    title="背包"
    icon="backpack"
    tone="bag"
    :class="{ 'is-open': !!selected && !narrow }"
    :inert="narrow && !!selected ? '' : undefined"
    :aria-hidden="narrow && !!selected ? 'true' : undefined"
    @close="$emit('close')"
  >
    <template #meta>
      <span class="inventory-gold" title="金币">
        <GameIcon name="coin" :size="13" />
        {{ game.world?.gold ?? 0 }}
      </span>
    </template>

    <div class="bag" :class="{ 'has-detail': !!selected && !narrow }">
      <div class="bag-main">
        <p v-if="picking != null" class="bag-pick-hint" role="status">
          <span>点一件放进快捷位 {{ picking + 1 }}</span>
          <button type="button" class="bag-pick-cancel" @click="$emit('close')">取消</button>
        </p>

        <div class="equipment-strip" aria-label="装备">
          <button
            v-for="entry in equipment"
            :key="entry.slot"
            type="button"
            class="equipment-slot"
            :class="{ empty: !entry.item, selected: entry.item && entry.item.id === selected?.id }"
            :disabled="!entry.item || picking != null"
            :title="entry.item ? `${entry.name}：${label(entry.item)}` : `${entry.name}：空`"
            :aria-label="entry.item ? `${entry.name}：${label(entry.item)}` : `${entry.name}：空`"
            @click="choose(entry.item)"
          >
            <ItemGlyph v-if="entry.item" :item="entry.item" :size="24" />
          </button>
        </div>

        <section class="inv-section">
          <div class="inventory-section-head">
            <h3>{{ activeTab.label }}</h3>
            <span class="inventory-section-count">{{ contents.length }} / {{ activeCapacity }}</span>
          </div>
          <div class="inventory-grid">
            <button
              v-for="item in contents"
              :key="item.id"
              type="button"
              class="bag-slot"
              :class="{ selected: item.id === selected?.id, 'is-bound': item.id === boundId }"
              :title="label(item)"
              :aria-label="label(item)"
              @pointerdown="onGrab(item, $event)"
              @click="choose(item)"
            >
              <span class="item-icon-wrap">
                <ItemGlyph :item="item" :size="30" />
                <span v-if="(item.quantity ?? 1) > 1" class="item-count">{{ item.quantity }}</span>
              </span>
            </button>
            <div
              v-for="slot in emptySlots"
              :key="`empty-${slot}`"
              class="inventory-empty-slot"
              aria-hidden="true"
            />
          </div>
        </section>

        <nav v-if="tabs.length > 1" class="inventory-tabs" role="tablist" aria-label="背包容器">
          <button
            v-for="tab in tabs"
            :key="tab.id ?? 'backpack'"
            type="button"
            class="inventory-tab"
            role="tab"
            :aria-selected="tab.id === activeBagId"
            :title="tab.label"
            @click="selectTab(tab)"
          >
            <ItemGlyph v-if="tab.bag" :item="tab.bag" :size="16" />
            <span class="inventory-tab-label">{{ tab.label }}</span>
            <span class="inventory-tab-count">{{ tab.count }}</span>
          </button>
        </nav>
      </div>

      <aside v-if="selected && !narrow" class="inventory-detail-pane">
        <BagItemDetail
          :item="selected"
          :equipped-slot="equippedSlot"
          :in-bag="inBag"
          :in-container="inContainer"
          :can-take-out="canTakeOut"
          :can-store="canStore"
          :store-label="storeLabel"
          @use="useItem"
          @equip="equipItem"
          @unequip="unequipItem"
          @throw="useItem('throw')"
          @drop="dropItem"
          @take="takeItem"
          @store="storeItem"
        />
      </aside>
    </div>
  </PixelPanel>

  <Teleport to="body">
    <div
      v-if="narrow && selected"
      class="item-modal-layer"
      @click.self="closeDetail"
      @keydown.esc.stop.prevent="closeDetail"
    >
      <PixelPanel title="物品" tone="bag" class="pixel-panel--item" @close="closeDetail">
        <BagItemDetail
          :item="selected"
          :equipped-slot="equippedSlot"
          :in-bag="inBag"
          :in-container="inContainer"
          :can-take-out="canTakeOut"
          :can-store="canStore"
          :store-label="storeLabel"
          @use="useItem"
          @equip="equipItem"
          @unequip="unequipItem"
          @throw="useItem('throw')"
          @drop="dropItem"
          @take="takeItem"
          @store="storeItem"
        />
      </PixelPanel>
    </div>
  </Teleport>
</template>
