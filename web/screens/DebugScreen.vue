<script setup>
import { computed, onMounted, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { packCatalog, runSettings, previewSettings, titleContent } from '../session/game.js'
import { parseSeed } from '../session/lifecycle.js'
import { traceGeneration, T } from '../session/engine.js'
import AssetBrowser from '../components/AssetBrowser.vue'
import GenerationMap from '../components/GenerationMap.vue'
import IconButton from '../components/IconButton.vue'
import GameIcon from '../components/GameIcon.vue'

const emit = defineEmits(['back'])
const tools = ['地图生成', '材质浏览']
const tool = ref(0)
const assets = computed(() => titleContent().preview)
const catalog = packCatalog()
const draft = runSettings()
const manifest = ref([...draft.manifest])
const seedText = ref('1')
const depth = ref(1)
const replay = shallowRef(null)
const error = ref('')
const index = ref(0)
const highlight = ref(true)
const playing = ref(false)
const frames = computed(() => replay.value?.frames ?? [])
const current = computed(() => frames.value[index.value])
const previous = computed(() => frames.value[index.value - 1])
const last = computed(() => frames.value.length - 1)
const stageNames = { rooms: '房间清单', layout: '布局落位', paint: '绘制房型', markers: '设置出入口', fill: '房内填充', link: '连接走廊', decorate: '地形装饰', fn: '自定义步骤' }
const legend = { 门: '#d69a51', 入口: '#62e2cc', 出口: '#ffcf68', 草地: '#65964f', 水域: '#3989b4', 角色: '#ff7772', 植物: '#a8ef69', 物品: '#d4a3ff', 宝箱: '#ffbf63', 陷阱: '#ff9a62' }
const label = frame => ['fn', 'decorate'].includes(frame.stage) && frame.name ? frame.name : stageNames[frame.stage] ?? frame.stage
const selectPack = pack => {
  if (!manifest.value.includes(pack.id)) return
  manifest.value = manifest.value.filter(id => !pack.conflicts.includes(id) && !catalog.find(p => p.id === id)?.conflicts.includes(pack.id))
}
const changes = computed(() => {
  if (!previous.value) return 0
  return current.value.grid.reduce((count, tile, pos) => count + Number(tile !== previous.value.grid[pos]), 0)
})
const generate = () => {
  playing.value = false
  error.value = ''
  try {
    if (!Number.isSafeInteger(depth.value) || depth.value < 1) throw new Error('楼层需要填写正整数')
    const seed = parseSeed(seedText.value)
    if (!seedText.value.trim()) seedText.value = String(seed)
    const preview = previewSettings(manifest.value, draft.values)
    const result = traceGeneration({ manifest: preview.manifest, options: preview.values, seed, depth: depth.value })
    if (!result.frames.length) throw new Error('这组内容包没有生成步骤')
    index.value = 0
    replay.value = { ...result, seed, depth: depth.value, packs: preview.manifest }
  } catch (e) {
    replay.value = null
    error.value = e.message || String(e)
  }
}
const jump = value => {
  playing.value = false
  index.value = Math.max(0, Math.min(last.value, value))
}
const togglePlay = () => {
  if (index.value === last.value) index.value = 0
  playing.value = !playing.value
}
watch(playing, (active, _, cleanup) => {
  if (!active) return
  const timer = setInterval(() => {
    if (index.value < last.value) index.value++
    if (index.value >= last.value) playing.value = false
  }, 1350)
  cleanup(() => clearInterval(timer))
})
watch(tool, () => { playing.value = false })
let drag
const startSwipe = event => {
  if (!event.isPrimary || event.button !== 0) return
  event.currentTarget.setPointerCapture(event.pointerId)
  drag = { x: event.clientX, y: event.clientY, id: event.pointerId }
}
const endSwipe = event => {
  if (drag?.id !== event.pointerId) return
  const dx = event.clientX - drag.x
  const dy = event.clientY - drag.y
  drag = null
  if (Math.abs(dx) >= 32 && Math.abs(dx) > Math.abs(dy) * 1.3) jump(index.value - Math.sign(dx))
}
const onKey = event => {
  if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return
  if (event.key === 'Escape') return emit('back')
  if (tool.value || !current.value || event.target.closest('input, select, textarea')) return
  const keys = { ArrowLeft: index.value - 1, ArrowRight: index.value + 1, Home: 0, End: last.value }
  if (!Object.hasOwn(keys, event.key)) return
  event.preventDefault()
  jump(keys[event.key])
}
onMounted(() => {
  generate()
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <main class="lab">
    <header>
      <IconButton icon="chevron" label="返回标题" variant="ghost" @click="emit('back')" />
      <h1>调试</h1>
      <nav aria-label="调试项">
        <button v-for="(name, i) of tools" :key="name" :aria-pressed="tool === i" @click="tool = i">{{ name }}</button>
      </nav>
    </header>
    <div v-if="tool === 1" class="assets"><AssetBrowser :preview="assets" /></div>
    <div v-else class="workspace">
      <aside>
        <form @submit.prevent="generate">
          <h2><GameIcon name="seed" />生成参数</h2>
          <div class="parameters">
            <label>种子<input v-model="seedText" maxlength="24" placeholder="留空随机" /></label>
            <button type="button" class="shuffle" aria-label="随机种子" @click="seedText = String(parseSeed(''))"><GameIcon name="shuffle" /></button>
            <label>楼层<input v-model.number="depth" required type="number" step="1" min="1" /></label>
          </div>
          <fieldset><legend>内容包组合</legend>
            <label v-for="pack in catalog" :key="pack.id" :title="pack.description">
              <input v-model="manifest" type="checkbox" :value="pack.id" :disabled="pack.required" @change="selectPack(pack)" />{{ pack.label }}
              <code>{{ pack.id }}</code>
            </label>
          </fieldset>
          <button class="icon-btn icon-btn--primary" type="submit">生成回放</button>
          <p v-if="error" role="alert">{{ error }}</p>
        </form>
        <div v-if="current" class="steps">
          <h2><GameIcon name="journal" />生成步骤</h2>
          <ol><li v-for="(frame, i) in frames" :key="i">
            <button :aria-current="i === index ? 'step' : undefined" @click="jump(i)">
              <b>{{ String(i+1).padStart(2, '0') }}</b>{{ label(frame) }}
              <small v-if="frame.name && frame.name !== label(frame)">{{ frame.name }}</small>
            </button>
          </li></ol>
        </div>
      </aside>
      <section v-if="current" class="viewer" aria-label="地图生成回放">
        <div class="meta"><span>第 {{ replay.depth }} 层 · 种子 {{ replay.seed }}</span><span>{{ replay.regionId || '默认地图' }} · {{ replay.width }} × {{ replay.height }}</span></div>
        <div class="viewport" @pointerdown="startSwipe" @pointerup="endSwipe" @pointercancel="drag = null">
          <GenerationMap :frame="current" :previous="previous" :width="replay.width" :height="replay.height" :highlight="highlight" />
        </div>
        <div class="legend">
          <template v-if="current.stage === 'rooms'">房间按声明顺序排列，下一步查看实际位置</template>
          <template v-else><span v-for="(color, name) in legend" :key="name"><i :style="{ background: color }" />{{ name }}</span></template>
        </div>
        <div class="controls">
          <IconButton label="上一步" :disabled="!index" @click="jump(index - 1)" />
          <IconButton :label="playing ? '暂停' : index === last ? '重播' : '播放'" :disabled="last < 1" @click="togglePlay" />
          <input type="range" aria-label="生成进度" :min="0" :max="last" :value="index" @input="jump($event.target.valueAsNumber)" />
          <output>{{ index + 1 }} / {{ frames.length }}</output>
          <IconButton label="下一步" variant="primary" :disabled="index === last" @click="jump(index + 1)" />
        </div>
        <div class="summary">
          <h2 aria-live="polite">{{ label(current) }} <small>{{ current.stage }}</small></h2>
          <label><input type="checkbox" v-model="highlight" />高亮变化</label>
        </div>
        <div class="details">
          <span>{{ current.rooms.length }} 间房 · {{ current.grid.filter(tile => tile === T.DOOR).length }} 扇门 · {{ current.objects.length }} 个对象 · 地形变化 {{ changes }} 格</span>
          <span>左右滑动地图或按 ← → 翻页</span>
        </div>
        <pre>{{ replay.packs.join(' + ') }}  /  {{ current.name }}{{ current.params ? '\n' + current.params : '' }}</pre>
      </section>
      <p v-else class="empty">调整生成参数后再试</p>
    </div>
  </main>
</template>

<style scoped>
.lab { height: 100%; overflow: auto; padding: max(8px, env(safe-area-inset-top)) clamp(10px, 3vw, 44px) max(16px, env(safe-area-inset-bottom)); background: radial-gradient(ellipse at top, #283033, #0f1316 80%); }
.lab > * { max-width: 1440px; margin-inline: auto; }
header, nav, h2, .meta, .controls, .legend, .summary, .details, fieldset label, .summary label { display: flex; align-items: center; gap: 10px; }
header { border-bottom: 2px solid var(--line-soft); gap: 18px; margin-bottom: 14px; }
h1,h2, nav { font: 18px var(--font-pixel); color: var(--gold); }
nav { margin-left: auto; font-size: 15px; }
nav button, .steps button, .shuffle { background: none; border: 0; color: var(--ink-dim); min-height: 44px; padding: 0 12px; }
nav button { border-bottom: 3px solid transparent; }
nav button[aria-pressed=true] { color: var(--gold-hi); border-color: var(--gold); }
.workspace { display: grid; grid-template-columns: clamp(264px, 24vw, 330px) minmax(0, 1fr); align-items: start; gap: 18px; }
aside, .viewer, .assets { min-width: 0; background: var(--panel); border: 2px solid var(--line-soft); padding: 14px; box-shadow: 0 4px #090b0c; }
aside { max-height: calc(100dvh - 110px); overflow: auto; }
h2 { font-size: 16px; }
form { display: grid; gap: 12px; }
.parameters { display: grid; grid-template-columns: minmax(0,1fr) 44px 70px; align-items: end; gap: 6px; }
.parameters label, legend, .details, .legend, .meta,.summary label { font-size: 13px; color: var(--ink-dim); }
input:not([type=checkbox],[type=range]), .shuffle { display: block; width: 100%; background: var(--panel-3); border: 1px solid var(--line); height: 44px; padding: 6px; color: var(--ink); font-size: 16px; }
input { accent-color: var(--gold); }
input[type=checkbox] { width: 17px; height: 17px; margin: 0; }
fieldset { padding: 0; margin: 0; border: 0; min-width: 0; }
fieldset label, .summary label { cursor: pointer; min-height: 44px; }
fieldset code { margin-left: auto; color: var(--ink-faint); font-size: 12px; }
.steps { margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--line-soft); }
.steps h2 { margin-bottom: 10px; }
.steps button { display: flex; align-items: center; gap: 10px; width: 100%; font-size: 14px; text-align: left; border-left: 3px solid transparent; }
.steps b, small, output { color: var(--ink-faint); font: 13px monospace; white-space: nowrap; }
.steps small { overflow: hidden; text-overflow: ellipsis; margin-left: auto; max-width: 52%; }
.steps button:hover, nav button:hover, .shuffle:hover { background: var(--panel-2); color: var(--ink); }
.steps button[aria-current=step] { color: var(--gold); border-color: var(--gold); background: #484333; }
.viewer { display: grid; gap: 8px; }
.viewer > * { min-width: 0; }
.meta, .summary, .details { justify-content: space-between; flex-wrap: wrap; gap: 4px; }
.meta { color: var(--gold); }
.viewport { height: clamp(300px, calc(100dvh - 385px), 780px); touch-action: pan-y pinch-zoom; user-select: none; cursor: grab; background: #101416; border: 1px solid var(--line); overflow: hidden; }
.viewport:active { cursor: grabbing; }
.legend { min-height: 24px; justify-content: center; flex-wrap: wrap; gap: 4px 12px; }
.legend i { display: inline-block; width: 9px; height: 9px; margin-right: 4px; }
.controls { padding-block: 6px 10px; border-bottom: 1px solid var(--line-soft); }
.controls input { flex: 1; min-width: 0; height: 40px; }
.controls output { color: var(--gold); }
.lab .icon-btn { min-height: 44px; }
pre { background: var(--panel-3); color: var(--ink-dim); font: 13px/1.5 monospace; white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; padding: 8px; max-height: 84px; overflow-y: auto; }
[role=alert] { color: #ffb4a5; overflow-wrap: anywhere; }
.empty { align-self: center; text-align: center; }
@media(max-width: 800px) {
  header { gap: 6px; margin-bottom: 8px; flex-wrap: wrap; }
  nav { gap: 0; font-size: 14px; }
  nav button { padding: 0 7px; }
  .workspace { grid-template-columns: 100%; gap: 8px; }
  aside { display: contents; }
  form, .steps, .viewer { padding: 9px; background: var(--panel); }
  .steps { grid-row: 3; margin: 0; }
  form { gap: 6px; grid-template-columns: minmax(0,1fr) auto; align-items: end; }
  form h2,legend { display: none; }
  fieldset, [role=alert] { grid-column: 1/-1; }
  fieldset { display: flex; flex-wrap: wrap; gap: 0 12px; }
  fieldset label { font-size: 13px; gap: 5px; }
  fieldset code { display: none; }
  .parameters { grid-template-columns: minmax(0,1fr) 44px 58px; }
  form button[type=submit] { grid-area: 1/2; }
  .viewport { height: clamp(218px, min(67vw, 65dvh), 440px); }
  .controls { gap: 5px; }
  .lab .icon-btn { padding-inline: 6px; font-size: 14px; }
  .legend { font-size: 12px; }
  .details { font-size: 12px; }
}
</style>
