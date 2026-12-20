<script>
// 以实际地图为键，关闭面板后保留选格，切换存档不串用。
const selectedCells = new WeakMap()
</script>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import {
  game,
  debugApplyStatus,
  debugCatalog,
  debugClearMobs,
  debugClearStatus,
  debugExecute,
  debugGiveItem,
  debugGoRoom,
  debugGold,
  debugHeal,
  debugReveal,
  debugRooms,
  debugSetTerrain,
  debugSnapshot,
  debugSpawnNearby,
  debugTeleport,
  debugTerrainNames,
  debugTravel,
  restart,
  tracked
} from '../session/game.js'
import { parseDebugCommand, POSITIONAL, commandSignature } from '../session/debug-command.js'
import OptionPicker from '../components/OptionPicker.vue'
import DebugMacros from './DebugMacros.vue'
import PixelPanel from '../components/PixelPanel.vue'
import { vSlideSwitch } from '../components/slide-switch.js'

defineEmits(['close'])

// 调试器里同时显示中文名和 type，方便对照内容注册名。
const ROOM_NAMES = {
  standard: '普通房',
  cave: '洞厅',
  secret: '密室',
  maze: '迷宫',
  locked: '锁房',
  reward: '奖励房',
  shop: '商店',
  'room.meadow': '草径',
  'room.pillars': '折柱厅',
  'room.shallows': '浅滩',
  'room.nursery': '育苗室',
  'room.alchemy': '炼金间',
  'room.spring': '泉眼侧室',
  'room.fence': '灰栅密室',
  'room.corridor': '回廊机关室'
}
const roomLabel = (type) => (ROOM_NAMES[type] ? `${ROOM_NAMES[type]}（${type}）` : type)

const TABS = [
  { id: 'overview', label: '概览' },
  { id: 'move', label: '移动' },
  { id: 'spawn', label: '生成' },
  { id: 'terrain', label: '地形' },
  { id: 'rooms', label: '房间' },
  { id: 'console', label: '控制台' }
]

const snap = tracked(() => debugSnapshot())
const rooms = tracked(() => debugRooms())
const charKinds = debugCatalog('char')
const itemKinds = debugCatalog('item')
const statusKinds = debugCatalog('status')
const terrains = debugTerrainNames()

const catalogOptions = entries => entries.map(({ name, kind }) => ({ value: kind, label: `${name}（${kind}）` }))
const spawnOptions = catalogOptions(charKinds)
const itemOptions = catalogOptions(itemKinds)
const statusOptions = catalogOptions(statusKinds)
const terrainOptions = terrains.map(({ name, code }) => ({ value: name, label: `${name}（${code}）` }))
const commandOptions = Object.entries(POSITIONAL).map(([value, args]) => ({ value, label: [value, ...args].join(' ') }))

const tab = ref('overview')
const showMapStats = ref(false)
const showAdvanced = ref(false)
const spawnKind = ref(charKinds[0]?.kind ?? '')
const giveKind = ref(itemKinds[0]?.kind ?? '')
const giveQty = ref(1)
const statusKind = ref(statusKinds[0]?.kind ?? '')
const terrainName = ref(terrains.find((entry) => entry.name === 'ALCHEMY')?.name ?? terrains[0]?.name ?? '')
const goldAmount = ref(game.world?.gold ?? 0)
watch(tracked(() => game.world?.gold), value => { goldAmount.value = value ?? 0 })
const tx = ref('')
const ty = ref('')
const rawLine = ref('')
const rawType = ref('heal')
const rawPayload = ref('{}')
const rows = ref([])
let seq = 0

const numberOr = (value, fallback) => (value === '' || value == null ? fallback : Number(value))

function describe(result) {
  if (result == null) return '没有返回'
  if (result.status === 'rejected') return `拒绝：${result.reason ?? '未知原因'}`
  const body = result.result == null ? '' : ` ${JSON.stringify(result.result)}`
  const turn = result.turn ? ` · 回合 ${result.turn.cost}` : ''
  return `完成${turn}${body}`
}

async function run(label, fn) {
  if (game.busy) return
  try {
    const result = await fn()
    rows.value = [{ id: ++seq, label, text: describe(result), ok: result != null && result.status !== 'rejected' }, ...rows.value].slice(0, 8)
    return result?.status === 'completed'
  } catch (error) {
    rows.value = [{ id: ++seq, label, text: `错误：${error?.message ?? error}`, ok: false }, ...rows.value].slice(0, 8)
  }
}

const level = tracked(() => game.world.curLevel)
watch(level, map => {
  const saved = selectedCells.get(map)
  tx.value = saved?.x ?? ''
  ty.value = saved?.y ?? ''
}, { immediate: true })
const cell = computed(() => {
  const map = level.value
  if (tx.value === '' || ty.value === '') return null
  const x = Number(tx.value), y = Number(ty.value)
  if (![x, y].every(Number.isInteger) || x < 0 || y < 0 || x >= map.width || y >= map.height) return null
  return { x, y, pos: y * map.width + x }
})
watch(cell, value => {
  if (value) selectedCells.set(level.value, value)
  else selectedCells.delete(level.value)
})
const target = tracked(() => {
  const map = game.world.curLevel
  const x = numberOr(tx.value, snap.value.x)
  const y = numberOr(ty.value, snap.value.y)
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= map.width || y >= map.height) return null
  const tile = map.grid[y * map.width + x]
  return `${x}, ${y} · ${terrains.find(t => t.code === tile)?.name ?? tile}`
})

function pickCell(event) {
  const trigger = event.currentTarget
  const width = game.world.curLevel.width
  game.select = {
    debug: true,
    title: '选择调试目标格',
    resolve({ ok, value }) {
      if (ok) {
        tx.value = value % width
        ty.value = Math.floor(value / width)
      }
      nextTick(() => trigger.focus({ preventScroll: true }))
    }
  }
}

function teleport() {
  const current = snap.value
  if (!current) return
  run('传送', () => debugTeleport(numberOr(tx.value, current.x), numberOr(ty.value, current.y)))
}

function setTerrain() {
  const current = snap.value
  if (!current) return
  run('改地形', () => debugSetTerrain(terrainName.value, numberOr(tx.value, current.x), numberOr(ty.value, current.y)))
}

function giveItem() {
  run('给物品', () => debugGiveItem(giveKind.value, Math.max(1, Math.floor(Number(giveQty.value) || 1))))
}

function setGold() {
  run('设金币', () => debugGold(Math.max(0, Math.floor(Number(goldAmount.value) || 0))))
}

function restartRun() {
  if (!window.confirm('重开一局？当前进度会丢失。')) return
  restart()
}

function executeRaw() {
  let payload
  try {
    payload = rawPayload.value.trim() ? JSON.parse(rawPayload.value) : {}
  } catch (error) {
    rows.value = [{ id: ++seq, label: '解析参数', text: `JSON 错误：${error.message}`, ok: false }, ...rows.value].slice(0, 8)
    return
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    rows.value = [{ id: ++seq, label: '解析参数', text: '参数必须是一个对象', ok: false }, ...rows.value].slice(0, 8)
    return
  }
  const type = rawType.value.trim()
  if (!type) return
  run(`命令 ${type}`, () => debugExecute({ type, ...payload }))
}

// 命令行没写坐标 / 位置时，沿用面板上那几个快捷入口的默认目标。
function dispatchCommand({ type, payload }) {
  const current = snap.value
  if (type === 'teleport' && payload.id == null) return debugTeleport(payload.x, payload.y)
  if ((type === 'spawn' || type === 'place') && payload.pos == null) return debugSpawnNearby(payload.kind)
  if (type === 'terrain' && payload.op === 'set' && (payload.x == null || payload.y == null)) {
    return debugSetTerrain(payload.tile, numberOr(payload.x, current?.x), numberOr(payload.y, current?.y))
  }
  return debugExecute({ type, ...payload })
}

const history = ref([])
const historyOptions = computed(() => history.value.map(value => ({ value, label: value.replaceAll('\n', ' · ') })))
function insertCommand(name) {
  rawLine.value += (rawLine.value.trim() ? '\n' : '') + name + ' '
}
const running = ref(false)
const signature = computed(() => {
  const name = rawLine.value.trim().split('\n').pop().split(/\s/)[0]
  return commandSignature(name) || '每行一条命令，按顺序执行，失败即停止。'
})

async function executeLine() {
  const text = rawLine.value.trim()
  if (!text || running.value || game.busy) return
  const commands = []
  for (const [i, line] of text.split('\n').entries()) {
    if (!line.trim()) continue
    try {
      commands.push({ line: i + 1, parsed: parseDebugCommand(line, cell.value), usesCell: /\$(cell|x|y)\b/.test(line) })
    } catch (error) {
      rows.value = [{ id: ++seq, label: `第 ${i + 1} 行`, text: error.message, ok: false }, ...rows.value].slice(0, 8)
      return
    }
  }
  history.value = [text, ...history.value.filter(h => h !== text)].slice(0, 12)
  running.value = true
  try {
    const origin = level.value
    for (const { line, parsed, usesCell } of commands) {
      if (usesCell && origin !== level.value) {
        rows.value.unshift({ id: ++seq, label: `第 ${line} 行`, text: '楼层已变更，请重新选格', ok: false })
        break
      }
      if (game.panel !== 'debug' || game.end || game.select || game.modal) break
      if (!await run(`${line} · ${parsed.type}`, () => dispatchCommand(parsed))) break
    }
  } finally {
    running.value = false
  }
}
</script>

<template>
  <PixelPanel class="debug-sheet" title="调试器" icon="prefs" tone="sheet" @close="$emit('close')">
    <p v-if="!snap" class="muted">还没有开局。先开始一局，再来这里改世界。</p>

    <template v-else>
      <nav class="debug-tabs" role="tablist" aria-label="调试器分区">
        <button
          v-for="entry in TABS"
          :key="entry.id"
          class="debug-tab"
          type="button"
          role="tab"
          :id="`debug-tab-${entry.id}`"
          :class="{ 'is-active': tab === entry.id }"
          :aria-selected="tab === entry.id"
          :aria-controls="`debug-panel-${entry.id}`"
          @click="tab = entry.id"
        >{{ entry.label }}</button>
      </nav>

      <section v-if="tab === 'overview'" id="debug-panel-overview" class="debug-section" role="tabpanel" aria-label="概览">
        <dl class="debug-stats">
          <div><dt>种子</dt><dd>{{ snap.seed ?? '—' }}</dd></div>
          <div><dt>楼层</dt><dd>{{ snap.depth }} · 分支 {{ snap.branch }}</dd></div>
          <div><dt>回合</dt><dd>{{ snap.now }}</dd></div>
          <div><dt>坐标</dt><dd>{{ snap.x }}, {{ snap.y }}（#{{ snap.pos }}）</dd></div>
          <div><dt>生命</dt><dd>{{ snap.hp }} / {{ snap.maxHp }}</dd></div>
          <div><dt>地形</dt><dd>{{ snap.tileName }}</dd></div>
        </dl>
        <div class="debug-extra">
          <label class="debug-switch-row">
            <span>地图与状态 · {{ snap.rooms }} 房间 · {{ snap.entities }} 实体</span>
            <input v-slide-switch v-model="showMapStats" type="checkbox" class="switch" role="switch" aria-controls="debug-map-stats" />
          </label>
          <dl v-show="showMapStats" id="debug-map-stats" class="debug-stats">
            <div class="debug-stats__wide"><dt>脚下</dt><dd>{{ snap.cellEntity ?? '—' }} / {{ snap.cellGround ?? '—' }}</dd></div>
            <div class="debug-stats__wide"><dt>地图</dt><dd>物品 {{ snap.items }} · 地面物 {{ snap.ground }} · 植物 {{ snap.plants }}</dd></div>
            <div class="debug-stats__wide"><dt>内容包</dt><dd>{{ snap.packs?.join(' + ') }}</dd></div>
            <div class="debug-stats__wide"><dt>状态</dt><dd>{{ snap.statuses?.join('、') || '无' }}</dd></div>
          </dl>
        </div>
        <div class="debug-form">
          <label>金币 <input v-model="goldAmount" class="debug-input" type="number" min="0" /></label>
          <button class="item-action" :disabled="game.busy" @click="setGold">设为此值</button>
        </div>


        <div class="debug-actions">
          <button class="item-action" type="button" :disabled="game.busy" @click="run('回满血', debugHeal)">回满血</button>
          <button class="item-action" type="button" :disabled="game.busy" @click="run('清状态', debugClearStatus)">清状态</button>
          <button class="item-action" type="button" :disabled="game.busy" @click="run('清怪', debugClearMobs)">清怪</button>
          <button class="item-action" type="button" :disabled="game.busy" @click="run('揭示地图', debugReveal)">揭示地图</button>
          <button class="item-action danger" type="button" @click="restartRun">重开本种子</button>
        </div>
        <p class="muted">重开会按当前内容重新生成地图。</p>
      </section>

      <section v-else-if="tab === 'move' || tab === 'terrain'" :key="tab" :id="`debug-panel-${tab}`" class="debug-section" role="tabpanel" :aria-labelledby="`debug-tab-${tab}`">
        <h3>目标格 · {{ target ?? '坐标超出地图' }}</h3>
        <div class="debug-form">
          <label>X <input v-model="tx" class="debug-input debug-input--short" inputmode="numeric" :placeholder="String(snap.x)" /></label>
          <label>Y <input v-model="ty" class="debug-input debug-input--short" inputmode="numeric" :placeholder="String(snap.y)" /></label>
          <button class="item-action" :disabled="game.busy" @click="pickCell">地图选格</button>
        </div>
        <div class="debug-form">
          <button class="item-action" @click="tx = ty = ''">回到脚下</button>
          <button v-if="tab === 'move'" class="item-action" :disabled="game.busy || !target" @click="teleport">传送到此</button>
        </div>
        <template v-if="tab === 'move'">
          <h3>楼层</h3>
          <div class="debug-actions">
            <button class="item-action" :disabled="game.busy" @click="run('下楼', () => debugTravel(1))">下一层</button>
            <button class="item-action" :disabled="game.busy" @click="run('上楼', () => debugTravel(-1))">上一层</button>
            <button class="item-action" :disabled="game.busy" @click="run('揭示地图', debugReveal)">揭示地图</button>
          </div>
        </template>
        <template v-else>
          <h3>替换为</h3>
          <div class="debug-form">
            <OptionPicker v-model="terrainName" label="新地形" :options="terrainOptions" />
            <button class="item-action" :disabled="game.busy || !target" @click="setTerrain">应用地形</button>
          </div>
        </template>
      </section>

      <section v-else-if="tab === 'spawn'" id="debug-panel-spawn" class="debug-section" role="tabpanel" aria-label="生成">
        <h3>刷怪</h3>
        <div class="debug-form">
          <OptionPicker v-model="spawnKind" label="刷怪" :options="spawnOptions" />
          <button class="item-action" type="button" :disabled="game.busy || !spawnKind" @click="run('刷怪', () => debugSpawnNearby(spawnKind))">放在身边</button>
        </div>

        <h3>给物品</h3>
        <div class="debug-form">
          <OptionPicker v-model="giveKind" label="给物品" :options="itemOptions" />
          <label>× <input v-model="giveQty" class="debug-input debug-input--short" type="number" min="1" /></label>
          <button class="item-action" type="button" :disabled="game.busy || !giveKind" @click="giveItem">给予</button>
        </div>

        <h3>施加状态</h3>
        <div class="debug-form">
          <OptionPicker v-model="statusKind" label="施加状态" :options="statusOptions" />
          <button class="item-action" type="button" :disabled="game.busy || !statusKind" @click="run('施加状态', () => debugApplyStatus(statusKind))">施加于英雄</button>
        </div>
      </section>

      <section v-else-if="tab === 'rooms'" id="debug-panel-rooms" class="debug-section" role="tabpanel" aria-label="房间">
        <h3>本层房间（{{ rooms.length }}）</h3>
        <p v-if="!rooms.length" class="muted">这一层没有房间数据。</p>
        <ol class="debug-rooms">
          <li v-for="room in rooms" :key="room.index">
            <div class="debug-room-info">
              <strong>{{ roomLabel(room.type) }}</strong>
              <span>#{{ room.index }} · {{ room.w }}×{{ room.h }} @ {{ room.x }}, {{ room.y }}</span>
            </div>
            <button class="item-action" type="button" :disabled="game.busy" @click="run('去房间', () => debugGoRoom(room.index))">去</button>
          </li>
        </ol>
      </section>

      <section v-else id="debug-panel-console" class="debug-section" role="tabpanel" aria-label="控制台">
        <DebugMacros v-model="rawLine" />
        <div class="debug-form">
          <OptionPicker model-value="" label="插入命令" :options="commandOptions" @update:model-value="insertCommand" />
          <OptionPicker model-value="" label="执行历史" :options="historyOptions" @update:model-value="rawLine = $event" />
        </div>
        <div class="debug-form">
          <button class="item-action" :disabled="running || game.busy" @click="pickCell">地图选格</button>
          <span class="debug-hint">{{ cell ? `$cell=${cell.pos} · $x=${cell.x} · $y=${cell.y}` : '$cell · $x · $y 未选择' }}</span>
        </div>
        <textarea v-model="rawLine" class="debug-console" rows="3" aria-label="命令" placeholder="每行一条，例如 gold 500" spellcheck="false" @keydown.ctrl.enter.prevent="executeLine" @keydown.meta.enter.prevent="executeLine" />
        <p class="debug-hint">{{ signature }}</p>
        <div class="debug-actions">
          <button class="item-action" @click="rawLine = ''">清空</button>
          <button class="item-action" :disabled="game.busy || running || !rawLine.trim()" @click="executeLine">{{ running ? '执行中' : '执行全部' }}</button>
        </div>
        <div class="debug-advanced">
          <label class="debug-switch-row">
            高级：命令名 + JSON
            <input v-slide-switch v-model="showAdvanced" type="checkbox" class="switch" role="switch" aria-controls="debug-raw-command" />
          </label>
          <div v-show="showAdvanced" id="debug-raw-command">
            <div class="debug-form">
              <input v-model="rawType" class="debug-input debug-input--command" placeholder="命令，例如 spawn" />
              <button class="item-action" type="button" :disabled="game.busy" @click="executeRaw">执行</button>
            </div>
            <textarea v-model="rawPayload" class="debug-console" rows="4" spellcheck="false" placeholder='参数，例如 {"kind":"mob.rat","pos":123}' />
          </div>
        </div>
      </section>

      <ol v-if="rows.length" class="debug-log" aria-label="调试结果">
        <li v-for="row in rows" :key="row.id" :class="{ 'is-bad': !row.ok }">
          <strong>{{ row.label }}</strong>
          <span>{{ row.text }}</span>
        </li>
      </ol>
    </template>
  </PixelPanel>
</template>
