<script setup>
import { textureStyle } from '../session/texture.js'
import { COMMAND, neighbours, xOf, yOf, label, cellAt, statusesOf } from '../session/engine.js'
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import {
  act,
  cancelSelect,
  closePanel,
  game,
  heroOf,
  openPanel,
  resolveSelect,
  saveNow,
  tracked,
  triggerQuickSlot,
  viewContext
} from '../session/game.js'
import { stopWalk, walkTo } from '../session/walk.js'
import { dropOnSlot, onSlotClick, onSlotDown, onSlotUp, openPicker } from '../session/quick-bar.js'
import { drag, setDropHandler } from '../session/drag.js'
import { settings } from '../session/settings.js'
import BoardStage from './BoardStage.vue'
import PanelHost from '../panels/PanelHost.vue'
import EndOverlay from './EndOverlay.vue'
import ContentSlot from '../components/ContentSlot.vue'
import GameIcon from '../components/GameIcon.vue'
import HpBar from '../components/HpBar.vue'
import ItemGlyph from '../components/ItemGlyph.vue'

const emit = defineEmits(['title'])

const hero = tracked(() => heroOf())
const map = tracked(() => game.world?.curLevel)
const depth = tracked(() => game.world?.depth ?? 1)
const exitPos = tracked(() => map.value?.exit ?? null)
const entrancePos = tracked(() => map.value?.entrance ?? null)
const onExit = tracked(() => !!hero.value && exitPos.value === hero.value.pos)
const onEntrance = tracked(() => !!hero.value && entrancePos.value === hero.value.pos)
// 后装配的玩法可以覆盖楼梯提示。实际可否换层仍由动作管线判定。
const stairsHint = tracked(() => {
  if (!onExit.value && !onEntrance.value) return null
  const dir = onExit.value ? 1 : -1
  for (const group of Object.values(viewContext().queries ?? {}).reverse()) {
    const hint = group.stairsHint?.(dir)
    if (hint) return hint
  }
  return { visible: true, label: dir > 0 ? '下一层' : '上一层' }
})
const showStairs = computed(() => !!stairsHint.value?.visible)
const stairsLabel = computed(() => stairsHint.value?.label)
const floorLoot = tracked(() => {
  if (!hero.value) return null
  const cell = cellAt(game.world, hero.value.pos)
  const item = cell?.ground
  if (item) return item
  const heap = cell?.heap
  const first = heap?.items?.[0]
  return first ? game.world?.items?.[first] ?? null : null
})
const statuses = tracked(() =>
  statusesOf(game.world, hero.value)
    .filter(status => status.kind !== 'status.hunger')
    .map((status) => ({ status, id: status.id, name: status.display?.name ?? status.kind, color: status.display?.color ?? '#d7b779' }))
)
// 快捷栏只存 id，这里换成物品；指着的东西没了就是空位。
const quickView = tracked(() => game.quickSlots.map((id) => (id ? game.world?.items?.[id] ?? null : null)))
const covered = computed(() => !!(game.modal || (game.view && !game.select)))
watch(covered, (active) => {
  if (active) {
    stopWalk()
    onSlotUp()
  }
})
const peekLogs = computed(() => game.logs.slice(-3))
const selectText = computed(() => game.select?.title ?? '选择目标')

// 右下角工具栏：前几个开面板，最后一个是动作。日志挪到右上角的书册键（和记录浮层），
// 这一格让给「等待」——没这按钮时，站着不动只能靠键盘打空格。
const TOOLS = [
  { panel: 'bag', icon: 'backpack', label: '背包 (B)' },
  { panel: 'character', icon: 'stats', label: '角色 (C)' },
  { icon: 'wait', label: '等待一回合 (空格)', run: wait },
  { panel: 'pause', icon: 'chevron', label: '菜单 (Esc)' }
]

function onCell(pos) {
  stopWalk()
  if (game.end || covered.value) return
  // 选择目标时 command 仍挂在 await 上（busy 为 true），必须先处理选择再拦 busy。
  if (game.select) {
    resolveSelect(pos)
    return
  }
  if (game.busy) return
  if (!hero.value) return
  if (pos === hero.value.pos) return
  if (neighbours(map.value, hero.value.pos).includes(pos)) {
    const dx = xOf(map.value, pos) - xOf(map.value, hero.value.pos)
    const dy = yOf(map.value, pos) - yOf(map.value, hero.value.pos)
    act({ type: COMMAND.MOVE, dx, dy })
    return
  }
  walkTo(pos)
}

function travel(dx, dy) {
  stopWalk()
  act({ type: COMMAND.MOVE, dx, dy })
}

function wait() {
  stopWalk()
  act({ type: COMMAND.WAIT })
}

function pickup() {
  stopWalk()
  act({ type: COMMAND.PICKUP })
}

function stairs() {
  stopWalk()
  act({ type: COMMAND.STAIRS })
}

function open(name) {
  stopWalk()
  openPanel(name)
}

const KEYS = {
  w: () => travel(0, -1),
  arrowup: () => travel(0, -1),
  s: () => travel(0, 1),
  arrowdown: () => travel(0, 1),
  a: () => travel(-1, 0),
  arrowleft: () => travel(-1, 0),
  d: () => travel(1, 0),
  arrowright: () => travel(1, 0),
  '.': wait,
  ' ': wait,
  g: pickup,
  '>': stairs,
  b: () => open('bag'),
  i: () => open('bag'),
  c: () => open('character'),
  l: () => open('log'),
  f2: () => open('debug'),
  '`': () => open('debug')
}

function onKey(event) {
  const key = event.key.toLowerCase()

  // Esc 优先于输入框判断：设置里的开关获得焦点后，仍然要能一键退出。
  if (key === 'escape') {
    event.preventDefault()
    stopWalk()
    if (game.modal) viewContext().cancel()
    else if (game.select) cancelSelect()
    else if (game.view) {
      if (!game.busy) viewContext().close()
    } else if (game.panel) closePanel()
    else if (!game.end) openPanel('pause')
    return
  }
  if (event.defaultPrevented || covered.value || game.busy) return
  if (key === ' ' && event.target?.closest('.content-view')) return
  const tag = event.target?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable) return
  if (event.metaKey || event.ctrlKey || event.altKey) return
  if (game.end) return
  if (game.select) return
  if (game.panel) return

  // 1–6 走快捷位；和点击共用一条路径。
  if (key >= '1' && key <= '6') {
    event.preventDefault()
    stopWalk()
    triggerQuickSlot(Number(key) - 1)
    return
  }

  const run = KEYS[key]
  if (run) {
    event.preventDefault()
    run()
  }
}

function onBlur() {
  stopWalk()
  saveNow()
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  window.addEventListener('blur', onBlur)
  // 松手时指针落在哪个槽位，就把拖出来的物品绑上去。
  setDropHandler(dropOnSlot)
})
onBeforeUnmount(() => {
  stopWalk()
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('blur', onBlur)
})

</script>

<template>
  <main class="game-screen">
    <BoardStage :world="game.world" :select-mode="!!game.select" :rev="game.rev" :inert="covered" @cell="onCell" />

    <header class="hud-top" :inert="covered">
      <div class="hud-hero">
        <section
          class="status-pane"
          role="button"
          tabindex="0"
          aria-haspopup="dialog"
          aria-label="打开角色详情"
          title="角色详情 (C)"
          @click="open('character')"
          @keydown.enter.prevent="open('character')"
          @keydown.space.prevent="open('character')"
        >
          <div class="hero-row">
            <span class="hero-emblem" aria-hidden="true"><span class="hero-emblem__avatar" :style="textureStyle(hero?.display?.texture, 24, undefined, { entity: hero })" /></span>
            <div class="hero-bars">
              <div class="hero-hp">
                <HpBar :hp="hero?.hp ?? 0" :max-hp="hero?.maxHp ?? 30" compact />
              </div>
              <ContentSlot name="hud.meters" />
              <div class="hero-title">
                <strong>{{ game.world?.name ?? '流浪者' }}</strong>
              </div>
            </div>
          </div>
          <div v-if="statuses.length" class="hero-buffs">
            <span v-for="status in statuses" :key="status.id" class="hero-buff" :style="{ '--status': status.color }"><ItemGlyph v-if="status.status.display?.texture" :item="status.status" :size="14" />{{ status.name }}</span>
          </div>
        </section>
      </div>

      <nav class="menu-pane" aria-label="冒险菜单">
        <button
          class="menu-cell menu-cell--depth"
          type="button"
          :aria-label="`打开楼层信息，第 ${depth} 层`"
          :title="`楼层信息 · 第 ${depth} 层`"
          @click="open('floor')"
        >
          <GameIcon name="stairs" :size="13" />
          <span class="menu-cell__depth">{{ depth }}</span>
        </button>
        <button class="menu-cell" type="button" aria-label="打开日志" title="日志" @click="open('log')">
          <GameIcon name="journal" :size="17" />
        </button>
        <button class="menu-cell menu-cell--prefs" type="button" aria-label="打开菜单" title="菜单" @click="open('pause')">
          <GameIcon name="prefs" :size="16" />
        </button>
      </nav>
    </header>

    <div v-if="game.select && !game.modal" class="select-banner">
      <span class="select-banner__icon"><GameIcon name="target" :size="15" /></span>
      <span>{{ selectText }}</span>
      <button class="select-banner__cancel" type="button" @click="cancelSelect">取消</button>
    </div>

    <div v-else-if="!game.panel && !covered && !game.end" class="play-hud">
      <div
        v-if="settings.showLog && peekLogs.length && !showStairs && !floorLoot"
        class="log-peek"
        role="button"
        tabindex="0"
        aria-label="打开战斗日志"
        @click="open('log')"
        @keydown.enter.prevent="open('log')"
        @keydown.space.prevent="open('log')"
      >
        <div class="log-peek__head"><span>记录</span><span class="log-peek__more">全部 <GameIcon name="chevron" :size="10" /></span></div>
        <ol>
          <li v-for="line in peekLogs" :key="line.id">
            <span class="log-peek__text">{{ line.text }}</span>
          </li>
        </ol>
      </div>

      <div class="context-hints" role="group" aria-label="情境操作" @click.capture="stopWalk">
        <button v-if="floorLoot" class="context-hint" type="button" :title="`拾取 ${label(floorLoot)}`" :aria-label="`拾取 ${label(floorLoot)}`" @click="pickup">
          <ItemGlyph :item="floorLoot" :size="24" />
          拾取
        </button>
        <ContentSlot name="play.actions" />
        <button v-if="showStairs" class="context-hint context-hint--stairs" type="button" @click="stairs">
          <GameIcon name="stairs" :size="20" />
          {{ stairsLabel }}
        </button>
      </div>
    </div>

    <div class="bottom-bar" :class="{ 'is-dropping': !!drag.item }" :inert="covered">
      <aside class="quickbar" aria-label="快捷栏">
        <button
          v-for="(item, index) in quickView"
          :key="index"
          class="quick-slot"
          :class="{
            'is-drop-over': drag.item && drag.hover === index,
            'quick-slot--first': index === 0,
            'quick-slot--last': index === quickView.length - 1
          }"
          type="button"
          :data-quick-slot="index"
          :title="item ? `${label(item)}（${index + 1}）` : `快捷位 ${index + 1}：点一下挑物品`"
          :aria-label="item ? `${label(item)}，快捷位 ${index + 1}` : `快捷位 ${index + 1}，空`"
          @pointerdown="onSlotDown(index, $event)"
          @pointerup="onSlotUp"
          @pointerleave="onSlotUp"
          @pointercancel="onSlotUp"
          @contextmenu.prevent="openPicker(index)"
          @click="onSlotClick(index)"
        >
          <span class="quick-slot__key" aria-hidden="true">{{ index + 1 }}</span>
          <ItemGlyph v-if="item" :item="item" :size="19" />
          <span v-if="item && (item.quantity ?? 1) > 1" class="quick-slot__count">{{ item.quantity }}</span>
        </button>
      </aside>

      <footer class="toolbar" role="toolbar" aria-label="游戏菜单">
        <button
          v-for="tool in TOOLS"
          :key="tool.panel ?? tool.icon"
          class="toolbar-tool"
          :class="{ 'is-active': tool.panel && game.panel === tool.panel }"
          type="button"
          :title="tool.label"
          :aria-label="tool.label"
          @click="tool.panel ? open(tool.panel) : tool.run()"
        >
          <GameIcon :name="tool.icon" :size="20" />
        </button>
      </footer>
    </div>

    <Teleport to="body">
      <div v-if="drag.item" class="drag-ghost" :style="{ left: `${drag.x}px`, top: `${drag.y}px` }">
        <ItemGlyph :item="drag.item" :size="28" />
      </div>
    </Teleport>

    <Transition name="toast">
      <div v-if="game.toast" :key="game.toast.kind" class="toast" :class="`toast--${game.toast.kind}`" role="status">
        <template v-if="game.toast.kind === 'achievement'">
          <svg width="32" height="32" viewBox="0 0 16 16" aria-hidden="true" shape-rendering="crispEdges">
            <path fill="#e19e36" fill-rule="evenodd" d="M1 2h14v4h-1v1h-1v1H3V7H2V6H1zM2 3v2h1v1h10V5h1V3z" />
            <path fill="#ffcf59" d="M4 1h8v6h-1v2H9v3h3v2H4v-2h3V9H5V7H4z" />
            <path fill="#fff1ad" d="M4 1h8v1H4zM5 3h1v4H5zM5 12h5v1H5z" />
            <path fill="#b36a2a" d="M10 3h2v4h-1v2H9V8h1zM3 14h10v1H3z" />
          </svg>
          <div class="achievement-copy">
            <span>成就达成</span>
            <strong>{{ game.toast.text }}</strong>
          </div>
        </template>
        <template v-else>{{ game.toast.text }}</template>
      </div>
    </Transition>

    <PanelHost @title="emit('title')" />
    <EndOverlay v-if="game.end" @title="emit('title')" />
  </main>
</template>

<style scoped>
.hud-hero { min-width: 0; }
.play-hud {
  position: absolute;
  inset: auto 0 max(68px, calc(60px + env(safe-area-inset-bottom)));
  z-index: 6;
  display: grid;
  gap: 6px;
  pointer-events: none;
}
.log-peek { position: static; pointer-events: auto; margin-left: 12px; }

</style>
