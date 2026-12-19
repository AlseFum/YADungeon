<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { T, TILE_VISUAL } from '../session/engine.js'

const props = defineProps({
  frame: Object,
  previous: Object,
  width: Number,
  height: Number,
  highlight: Boolean
})

const canvas = ref(null)
const background = '#101416'
const accent = '#ffe374'
const roomNames = {
  'tides.court': '庭院',
  standard: '普通房', cave: '洞厅', secret: '密室', maze: '迷宫', locked: '锁房', reward: '奖励房', shop: '商店',
  'room.meadow': '草径', 'room.pillars': '折柱厅', 'room.shallows': '浅滩', 'room.nursery': '育苗室',
  'room.alchemy': '炼金间', 'room.spring': '泉眼侧室', 'room.fence': '灰栅密室', 'room.corridor': '回廊机关室'
}

// 七像素图标使用独立轮廓，在低倍率下也能区分棋子和地形。
const symbols = {
  entrance: ['#62e2cc', '...#.../..###../.#####./##.#.##/...#.../...#.../.#####.'],
  exit: ['#ffcf68', '.#####./...#.../...#.../##.#.##/.#####./..###../...#...'],
  char: ['#ff7772', '.#...#./.#####./#######/#.###.#/#######/.#####./.#...#.'],
  plant: ['#a8ef69', '....###/....###/##.###./###.#../.###.../...#.../..###..'],
  item: ['#d4a3ff', '...#.../..###../.#####./###.###/.#####./..###../...#...'],
  heap: ['#ffbf63', '......./.#####./#######/...#.../###.###/#######/.......'],
  trap: ['#ff9a62', '...#.../..#.#../..#.#../.#.#.#./.#...#./#..#..#/#######'],
  alchemy: ['#82e1e8', '..###../..#.#../..#.#../.#...#./#######/#######/.#####.']
}

function symbol(ctx, name, x, y, size) {
  const [color, pixels] = symbols[name]
  ctx.fillStyle = '#182024'
  ctx.fillRect(x, y, size, size)
  ctx.fillStyle = color
  const unit = size / 9
  pixels.split('/').forEach((line, row) => {
    for (let col = 0; col < line.length; col++) {
      if (line[col] !== '#') continue
      ctx.fillRect(x + Math.round((col + 1) * unit), y + Math.round((row + 1) * unit), Math.ceil(unit), Math.ceil(unit))
    }
  })
}

// 房间尚未定位时共用一个格子比例，选择可容纳最大比例的行列组合。
function roomSheet(ctx, rooms, previous, w, h, scale) {
  if (!rooms.length) return
  const maxW = Math.max(...rooms.map(room => room.w))
  const maxH = Math.max(...rooms.map(room => room.h))
  const ideal = Math.min(15 * scale, Math.max(10 * scale, Math.min(w, h) / 25))
  let cols = 1, cell = 0, font = 0
  for (let n = 1; n <= rooms.length; n++) {
    const wide = w / n, high = h / Math.ceil(rooms.length / n)
    const label = Math.min(ideal, wide / 6, high / 5)
    const fit = Math.min((wide - label) / maxW, (high - label * 3.5) / maxH)
    if (label > font || (label === font && fit > cell)) { cols = n; cell = fit; font = label }
  }
  const rows = Math.ceil(rooms.length / cols)
  const wide = w / cols, high = h / rows
  if (cell >= 1) cell = Math.floor(cell)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  rooms.forEach(({ w: bw, h: bh, type, index }, i) => {
    const id = index ?? i
    const last = previous?.rooms?.find((r, k) => (r.index ?? k) === id)
    const changed = previous && (last?.w !== bw || last?.h !== bh || last?.type !== type)
    const row = Math.floor(i / cols)
    const count = Math.min(cols, rooms.length - row * cols)
    const cx = Math.round(w / 2 + (i % cols + 0.5 - count / 2) * wide)
    const cy = Math.round(high * (row + 0.5) - font * 1.2)
    const left = Math.round(cx - bw * cell / 2), top = Math.round(cy - bh * cell / 2)
    const border = Math.ceil(scale * 2)
    ctx.fillStyle = changed ? accent : '#81979b'
    ctx.fillRect(left - border, top - border, bw * cell + 2 * border, bh * cell + 2 * border)
    ctx.fillStyle = '#283237'
    ctx.fillRect(left, top, bw * cell, bh * cell)
    ctx.fillStyle = '#566268'
    const gap = cell >= 5 ? 1 : 0
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      ctx.fillRect(left + x * cell, top + y * cell, cell - gap, cell - gap)
    }
    ctx.fillStyle = changed ? accent : '#f0ead9'
    ctx.font = `bold ${font}px sans-serif`
    ctx.fillText(`${id + 1} · ${roomNames[type] ?? type}`, cx, cy + maxH * cell / 2 + font, wide - 5)
    ctx.fillStyle = '#b3c4c8'
    ctx.font = `${font * 0.93}px monospace`
    ctx.fillText(`${bw} × ${bh}`, cx, cy + maxH * cell / 2 + font * 2.24, wide - 5)
  })
}

const objectsAt = frame => {
  const result = new Map()
  for (const obj of frame?.objects ?? []) {
    if (!result.has(obj.pos)) result.set(obj.pos, [])
    result.get(obj.pos).push(obj)
  }
  return result
}

const terrainAt = (frame, pos) => {
  if (frame.entrance === pos) return T.ENTRANCE
  if (frame.exit === pos) return T.EXIT
  return frame.grid?.[pos] ?? T.WALL
}

function mapSheet(ctx, frame, previous, w, h, scale) {
  const { width, height } = props
  if (!(width > 0 && height > 0)) return
  const cell = Math.min(w / width, h / height)
  const ox = (w - width * cell) / 2, oy = (h - height * cell) / 2
  const colors = {
    [T.WALL]: '#303b42', [T.EMPTY]: '#566268', [T.CHASM]: '#090d12', [T.WATER]: '#3989b4',
    [T.GRASS]: '#65964f', [T.TALL_GRASS]: '#477640', [T.WORN_GRASS]: '#70845a', [T.RUBBLE]: '#766e66',
    [T.FENCE]: '#946b48', [T.ASH]: '#777674', [T.ICE]: '#70c7da', [T.LAVA]: '#ea6841', [T.SAND]: '#ba9d63',
    [T.DOOR]: '#d69a51', [T.OPEN_DOOR]: '#785833'
  }
  const objects = objectsAt(frame), before = objectsAt(previous)
  const changed = new Set()
  const signature = list => list?.map(o => `${o.category}:${o.kind}`).sort().join('|')
  const edge = Math.max(1, Math.round(cell / 10))
  for (let pos = 0; pos < width * height; pos++) {
    const col = pos % width, row = Math.floor(pos / width)
    const x = Math.round(ox + col * cell), y = Math.round(oy + row * cell)
    const dx = Math.round(ox + (col + 1) * cell) - x, dy = Math.round(oy + (row + 1) * cell) - y
    const size = Math.min(dx, dy)
    const tile = terrainAt(frame, pos)
    ctx.fillStyle = colors[tile] ?? TILE_VISUAL[tile]?.color ?? '#566268'
    ctx.fillRect(x, y, dx, dy)
    if (tile === T.WALL) {
      const rim = [pos - width, pos + width, pos - 1, pos + 1].some(p => frame.grid?.[p] === T.EMPTY)
      ctx.fillStyle = rim ? '#435158' : '#1d252a'
      ctx.fillRect(x, y, dx, edge)
      ctx.fillStyle = '#222c31'
      ctx.fillRect(x, y + edge, edge, dy - edge)
    } else if (tile === T.DOOR || tile === T.OPEN_DOOR) {
      ctx.fillStyle = '#36251c'
      ctx.fillRect(x + edge, y + edge, dx - edge * 2, edge)
      if (tile === T.DOOR) ctx.fillRect(x + Math.floor(dx * 0.63), y + Math.floor(dy * 0.5), edge * 2, edge * 2)
    } else if (tile === T.TALL_GRASS || tile === T.GRASS || tile === T.WATER) {
      ctx.fillStyle = tile === T.WATER ? '#66b4d6' : '#9abe67'
      const tall = tile === T.TALL_GRASS
      ctx.fillRect(x + edge * 2, y + Math.floor(dy * 0.45), tile === T.WATER ? dx / 2 : edge, tall ? dy * 0.36 : edge)
      if (tall) ctx.fillRect(x + Math.floor(dx * 0.6), y + edge * 2, edge, dy * 0.48)
    } else if (size >= 7) {
      ctx.fillStyle = '#0000001f'
      ctx.fillRect(x, y, dx, 1)
      ctx.fillRect(x, y, 1, dy)
    }
    const mark = tile === T.ENTRANCE ? 'entrance' : tile === T.EXIT ? 'exit' : tile === T.ALCHEMY ? 'alchemy' : null
    if (mark) symbol(ctx, mark, x, y, size)
    const list = objects.get(pos)
    if (list) {
      const obj = list.find(o => o.category === 'char') ?? list[0]
      const name = obj.kind?.startsWith('trap.') ? 'trap' : obj.category
      if (symbols[name]) symbol(ctx, name, x, y, size)
    }
    if (previous && (tile !== terrainAt(previous, pos) || signature(list) !== signature(before.get(pos)))) changed.add(pos)
  }
  // 相邻变更合并轮廓，让整间房被挖开时仍能辨认内部格子。
  const stroke = Math.max(1, Math.min(Math.ceil(scale * 2), Math.round(cell / 6)))
  for (const pos of changed) {
    const col = pos % width, row = Math.floor(pos / width)
    const x = Math.round(ox + col * cell), y = Math.round(oy + row * cell)
    const dx = Math.round(ox + (col + 1) * cell) - x, dy = Math.round(oy + (row + 1) * cell) - y
    ctx.fillStyle = '#ffe37428'
    ctx.fillRect(x, y, dx, dy)
    ctx.fillStyle = accent
    if (!changed.has(pos - width)) ctx.fillRect(x, y, dx, stroke)
    if (!changed.has(pos + width)) ctx.fillRect(x, y + dy - stroke, dx, stroke)
    if (!col || !changed.has(pos - 1)) ctx.fillRect(x, y, stroke, dy)
    if (col === width - 1 || !changed.has(pos + 1)) ctx.fillRect(x + dx - stroke, y, stroke, dy)
  }
}

function draw() {
  const el = canvas.value
  if (!el || !el.clientWidth || !el.clientHeight) return
  const scale = window.devicePixelRatio || 1
  el.width = Math.round(el.clientWidth * scale)
  el.height = Math.round(el.clientHeight * scale)
  const ctx = el.getContext('2d')
  ctx.fillStyle = background
  ctx.fillRect(0, 0, el.width, el.height)
  if (!props.frame) return
  const inset = Math.round(6 * scale)
  ctx.translate(inset, inset)
  const w = el.width - inset * 2, h = el.height - inset * 2
  if (w <= 0 || h <= 0) return
  const previous = props.highlight ? props.previous : null
  if (props.frame.stage === 'rooms') roomSheet(ctx, props.frame.rooms ?? [], previous, w, h, scale)
  else mapSheet(ctx, props.frame, previous, w, h, scale)
}

let observer
onMounted(() => {
  observer = new ResizeObserver(draw)
  observer.observe(canvas.value)
  draw()
})
watch(() => [props.frame, props.previous, props.width, props.height, props.highlight], draw, { flush: 'post' })
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <canvas ref="canvas" class="generation-map" role="img" :aria-label="frame?.name || '地图生成预览'" />
</template>

<style scoped>
.generation-map {
  display: block;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  background: #101416;
  image-rendering: pixelated;
}
</style>
