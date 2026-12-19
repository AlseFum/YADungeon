<script setup>
import { computed, ref, watch, watchPostEffect } from 'vue'
import { game, tracked, assetManager } from '../session/game.js'
import OptionPicker from './OptionPicker.vue'

const props = defineProps({ preview: Object })
const content = tracked(() => props.preview ?? game.world?.runtime?.content)
const manager = tracked(() => assetManager())
const errors = tracked(() => manager.value?.errors || [])
const types = { image: '图片', atlas: '图集', sprite: '精灵', ninepatch: '九宫格' }
const typeOptions = [{ value: '', label: '全部类型' }, ...Object.entries(types).map(([value, label]) => ({ value, label }))]
const zoomOptions = [1, 2, 3, 4, 8].map(value => ({ value, label: `${value}×` }))
const query = ref('')
const type = ref('')
const id = ref('')
const key = ref('')
const zoom = ref(1)
const animation = ref('')
const copied = ref('')

const assets = computed(() => content.value?.assets || {})
const results = computed(() => {
  const text = query.value.trim().toLowerCase()
  return Object.entries(assets.value).filter(([name, spec]) => {
    if (type.value && type.value !== spec.type) return false
    return !text || [name, spec.pack, spec.src, ...Object.keys(spec.frames || {}).map(k => `${name}#${k}`)]
      .some(field => String(field ?? '').toLowerCase().includes(text))
  })
})
watch(results, rows => {
  if (!rows.some(([name]) => name === id.value)) id.value = rows[0]?.[0] || ''
}, { immediate: true })

const spec = computed(() => assets.value[id.value])
const record = tracked(() => id.value ? manager.value?.get(id.value) : null)
const image = computed(() => record.value?.image)
const names = computed(() => Object.keys(spec.value?.frames || {}))
const animations = computed(() => Object.keys(record.value?.film?.anims || spec.value?.animations || {}))
const assetOptions = computed(() => results.value.map(([value, entry]) => ({ value, label: `${value} · ${types[entry.type]}` })))
const frameOptions = computed(() => [
  { value: '', label: '资源 ID' },
  ...(key.value && !names.value.includes(key.value) ? [{ value: key.value, label: `#${key.value}` }] : []),
  ...names.value.map(value => ({ value, label: value }))
])
const animationOptions = computed(() => [
  { value: '', label: '动画预览（停止）' }, ...animations.value.map(value => ({ value, label: value }))
])
const grid = computed(() => {
  const width = image.value?.naturalWidth || image.value?.width || 0
  const height = image.value?.naturalHeight || image.value?.height || 0
  const w = spec.value?.frameWidth || record.value?.film?.cw
  const h = spec.value?.frameHeight || record.value?.film?.ch
  const cols = w > 0 ? Math.floor(width / w) : 0
  const rows = h > 0 ? Math.floor(height / h) : 0
  const row = spec.value?.row >= 0 ? Math.min(spec.value.row, rows - 1) : -1
  return { width, height, w, h, cols, rows, row, count: row >= 0 ? cols : cols * rows }
})
watch(id, () => {
  zoom.value = 1
  animation.value = ''
})
watch([id, query], () => {
  const search = query.value.trim().toLowerCase()
  key.value = (search && names.value.find(k => `${id.value}#${k}`.toLowerCase() === search || k.toLowerCase().includes(search))) || ''
}, { immediate: true })
const reference = computed(() => key.value === '' ? id.value : `${id.value}#${key.value}`)
const frame = computed(() => image.value && manager.value.frame(reference.value, { raw: true }))
const index = computed(() => {
  const f = frame.value
  const { w, h, cols, row } = grid.value
  if (!f || f.sw !== w || f.sh !== h || f.sx % w || f.sy % h) return ''
  if (row >= 0) return row === f.sy / h ? f.sx / w : ''
  return (f.sy / h) * cols + f.sx / w
})
const aliases = computed(() => names.value.filter(name => {
  const value = spec.value.frames[name]
  const f = frame.value
  if (!Array.isArray(value)) return value === index.value
  return f && value[0] === f.sx && value[1] === f.sy && value[2] === f.sw && value[3] === f.sh
}))

// 只读取静态引用，不执行内容包提供的动态材质和替换函数。
const sources = computed(() => {
  const { materials, assetPatches, arcts } = content.value || {}
  const rows = []
  function matches(value) {
    if (Array.isArray(value?.variants)) return value.variants.some(matches)
    return typeof value === 'string' && value.split('#')[0] === id.value
  }
  function describe(value) {
    if (Array.isArray(value?.variants)) return value.variants.map(describe).join(' / ')
    return typeof value === 'function' ? '动态引用' : value
  }
  function addMaterial(name, material) {
    if (Array.isArray(material?.variants)) {
      material.variants.forEach((variant, i) => addMaterial(`${name}[${i}]`, variant))
      return
    }
    for (const [slot, value] of Object.entries(material || {})) {
      if (matches(value)) rows.push(`材质 ${name}.${slot} → ${describe(value)}`)
    }
  }
  for (const [name, material] of Object.entries(materials || {})) addMaterial(name, material)
  for (const [from, to] of Object.entries(assetPatches || {})) {
    if (matches(from) || matches(to)) rows.push(`替换 ${from} → ${describe(to)}`)
  }
  for (const [kind, arct] of Object.entries(arcts || {})) {
    if (matches(arct?.display?.texture)) rows.push(`原型 ${kind} → ${describe(arct.display.texture)}`)
  }
  return rows
})

const sheet = ref(null)
const viewport = ref(null)
watchPostEffect(() => {
  // 只滚动图集，不改变外层调试面板的位置。
  const view = viewport.value
  if (!view || !key.value || !frame.value) return
  const { sx, sy, sw, sh } = frame.value
  const z = zoom.value
  if (sx * z < view.scrollLeft || (sx + sw) * z > view.scrollLeft + view.clientWidth) {
    view.scrollLeft = (sx + sw / 2) * z - view.clientWidth / 2
  }
  if (sy * z < view.scrollTop || (sy + sh) * z > view.scrollTop + view.clientHeight) {
    view.scrollTop = (sy + sh / 2) * z - view.clientHeight / 2
  }
})
const preview = ref(null)
const player = ref(null)
function draw(canvas, f) {
  canvas.width = f.sw
  canvas.height = f.sh
  canvas.getContext('2d').drawImage(f.image, f.sx, f.sy, f.sw, f.sh, 0, 0, f.sw, f.sh)
}
watchPostEffect(() => {
  if (sheet.value && image.value) sheet.value.getContext('2d').drawImage(image.value, 0, 0)
})
watchPostEffect(() => {
  if (preview.value && frame.value) draw(preview.value, frame.value)
})
const unavailable = ref(false)
watchPostEffect(onCleanup => {
  const canvas = player.value
  const name = animation.value
  const current = manager.value
  const asset = id.value
  if (!canvas || !name || !current) return
  const start = performance.now()
  let request
  let last
  function tick() {
    const f = current.animation(asset, name, performance.now() - start, { raw: true })
    unavailable.value = !f
    if (!f) return
    if (!last || f.sx !== last.sx || f.sy !== last.sy || f.sw !== last.sw || f.sh !== last.sh) draw(canvas, f)
    last = f
    request = requestAnimationFrame(tick)
  }
  tick()
  onCleanup(() => cancelAnimationFrame(request))
})

function pick(event) {
  const { width, height, w, h, cols, rows, row } = grid.value
  const rect = sheet.value.getBoundingClientRect()
  const x = (event.clientX - rect.left) * width / rect.width
  const y = (event.clientY - rect.top) * height / rect.height
  // 不规则矩形可能横跨多格，优先命中该区域。普通网格保留可直接复制的数字编号。
  const named = names.value.find(name => {
    const box = spec.value.frames[name]
    return Array.isArray(box) && x >= box[0] && y >= box[1] && x < box[0] + box[2] && y < box[1] + box[3]
  })
  if (named) key.value = named
  else if (x < cols * w && y < rows * h) {
    const line = Math.floor(y / h)
    if (row >= 0 && row !== line) return
    key.value = String((row >= 0 ? 0 : line * cols) + Math.floor(x / w))
  }
}
function selectIndex(event) {
  const i = event.target.valueAsNumber
  if (Number.isInteger(i) && i >= 0 && i < grid.value.count) key.value = String(i)
  else event.target.value = index.value
}
watch(reference, () => { copied.value = '' })
async function copy() {
  const text = reference.value
  try {
    await navigator.clipboard.writeText(text)
    if (reference.value === text) copied.value = '已复制'
  } catch {
    if (reference.value === text) copied.value = '请长按或选中引用后复制'
  }
}
</script>

<template>
  <section class="debug-section browser" aria-label="材质浏览">
    <div class="controls">
      <input v-model="query" class="debug-input grow" type="search" placeholder="搜索 ID、包、路径、帧名" aria-label="搜索材质">
      <OptionPicker v-model="type" label="材质类型" :options="typeOptions" />
    </div>
    <details v-if="errors.length" class="errors">
      <summary>加载错误（{{ errors.length }}）</summary>
      <p v-for="(error, i) in errors" :key="i">{{ error }}</p>
    </details>
    <p v-if="!spec">{{ Object.keys(assets).length ? '没有匹配的材质' : '没有注册材质' }}</p>
    <template v-else>
      <div class="controls">
        <OptionPicker v-model="id" class="grow" label="材质 ID" :options="assetOptions" steps />
        <span>{{ results.length }} 项</span>
      </div>
      <p>{{ spec.pack }} · {{ spec.src }}</p>
      <p v-if="spec.film">动画文件 · {{ spec.film }}</p>
      <p v-if="!manager">材质管理器尚未就绪</p>
      <p v-else-if="!image" class="errors">原图不可用</p>
      <template v-else>
        <div class="controls">
          <span class="grow">{{ grid.width }} × {{ grid.height }} px<template v-if="grid.count"> · {{ grid.cols }} 列 × {{ grid.rows }} 行 · 每格 {{ grid.w }} × {{ grid.h }}<template v-if="grid.row >= 0"> · 仅第 {{ grid.row + 1 }} 行可选</template></template></span>
          <OptionPicker v-model="zoom" label="原图缩放" :options="zoomOptions" />
        </div>
        <div :key="id" ref="viewport" class="scroll checker">
          <div class="sheet" :style="{ width: grid.width * zoom + 'px' }" @click="pick">
            <canvas ref="sheet" :width="grid.width" :height="grid.height" :aria-label="`${id} 原图`" />
            <div v-if="grid.count" class="lines" :style="{ backgroundSize: `${grid.w * zoom}px ${grid.h * zoom}px` }" />
            <div v-if="frame && key" class="highlight" :style="{ left: frame.sx * zoom + 'px', top: frame.sy * zoom + 'px', width: frame.sw * zoom + 'px', height: frame.sh * zoom + 'px' }" />
          </div>
        </div>
        <div v-if="grid.count || names.length" class="controls">
          <OptionPicker v-model="key" class="grow frame-picker" label="具名帧" :options="frameOptions" steps />
          <label v-if="grid.count">帧号 <input class="debug-input" type="number" min="0" :max="grid.count - 1" :value="index" @change="selectIndex"></label>
        </div>
      </template>
      <div class="controls">
        <canvas v-if="frame" ref="preview" class="preview checker" aria-label="所选帧" />
        <div class="grow">
          <code>{{ reference }}</code>
          <p v-if="frame">x {{ frame.sx }} · y {{ frame.sy }} · {{ frame.sw }} × {{ frame.sh }} px</p>
          <p v-else-if="image" class="errors">无法解析此帧</p>
          <p v-if="aliases.length">帧名 {{ aliases.join('、') }}</p>
        </div>
        <button type="button" class="item-action" @click="copy">复制引用</button>
      </div>
      <p role="status">{{ copied }}</p>
      <div v-if="image && animations.length" class="controls">
        <OptionPicker v-model="animation" class="grow" label="动画预览" :options="animationOptions" />
        <template v-if="animation">
          <canvas v-show="!unavailable" ref="player" class="preview checker" aria-label="动画预览画面" />
          <span v-if="unavailable" class="errors">动画不可用</span>
          <button type="button" class="item-action" @click="animation = ''">停止</button>
        </template>
      </div>
      <details>
        <summary>资源引用（{{ sources.length }}）</summary>
        <p v-for="source in sources" :key="source">{{ source }}</p>
        <p>仅列出静态引用，动态函数未执行。</p>
      </details>
    </template>
  </section>
</template>

<style scoped>
.browser { min-width: 0; color: var(--ink-dim); overflow-wrap: anywhere; font-size: .88em; }
.controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 8px 0; }
.grow { flex: 1 1 110px; min-width: 0; max-width: 100%; }
input, button { min-height: 34px; font-size: inherit; }
summary { cursor: pointer; }
.frame-picker { flex-basis: 240px; }
summary { font-family: var(--font-pixel); color: var(--gold); padding: 8px 0; }
.errors, .errors summary { color: #ff9988; }
code, .errors, details p { user-select: text; }
code { color: var(--gold-hi); user-select: all; }
.checker { background: repeating-conic-gradient(var(--panel-2) 0 25%, var(--panel-3) 0 50%) 0 0 / 16px 16px; }
.scroll { overflow: auto; max-height: min(36dvh, 360px); border: 1px solid var(--line); }
.sheet { position: relative; cursor: crosshair; }
canvas { display: block; image-rendering: pixelated; }
.sheet canvas { width: 100%; }
.lines, .highlight { position: absolute; pointer-events: none; }
.lines { inset: 0; background-image: linear-gradient(to right, #fff3 1px, transparent 1px), linear-gradient(#fff3 1px, transparent 1px); }
.highlight { outline: 2px solid var(--gold-hi); outline-offset: -2px; box-shadow: inset 0 0 0 3px var(--panel-3); }
.preview { width: 72px; height: 72px; object-fit: contain; }
@media (pointer: coarse), (max-width: 520px) {
  input, button, summary { min-height: 44px; }
  input { font-size: 16px; }
}
</style>
