<script setup>
import { computed } from 'vue'
import { textureStyle } from '../session/texture.js'
import { ICONS } from '../render/art.js'

// 图集里没有的图标：像素格手画（'#' 即一个像素）。用 currentColor 上色，
// 这样和旁边的图集图标一样吃按钮的 hover 亮度，边缘也保持硬像素。
const GLYPHS = {
  heart: ['.###.###.', '#########', '#.#######', '#.#######', '#########', '.#######.', '..#####..', '...###...', '....#....'],
  crosshair: ['....#....', '..#####..', '.#..#..#.', '.#.....#.', '###.#.###', '.#.....#.', '.#..#..#.', '..#####..', '....#....'],
  wing: ['......###', '...#####.', '..###....', '.#######.', '.#####...', '##..###..', '#####....', '##.......', '#........'],
  blade: ['.......##', '......###', '.....###.', '....###..', '.#.###...', '..###....', '..##.#...', '.#.......', '##.......'],
  spark: ['....#....', '.#..#..#.', '...###...', '..##.##..', '###...###', '..##.##..', '...###...', '.#..#..#.', '....#....'],
  cross: ['...###...', '...###...', '...###...', '#########', '#########', '#########', '...###...', '...###...', '...###...'],
  flask: ['..####..', '...##...', '...##...', '..#..#..', '.#....#.', '.######.', '#.######', '########', '.######.'],
  kit: ['..####..', '..#..#..', '########', '###..###', '#......#', '###..###', '########']
}

const props = defineProps({
  name: { type: String, required: true },
  size: { type: Number, default: 16 }
})

const glyph = computed(() => GLYPHS[props.name] ?? null)

const path = computed(() => {
  const rows = glyph.value ?? []
  let d = ''
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) if (row[x] === '#') d += `M${x} ${y}h1v1h-1z`
  })
  return d
})

// 按格子数等比缩到 size：像素落整数上，不会出现糊边的半像素。
const glyphBox = computed(() => {
  const rows = glyph.value?.length ?? 1
  const cols = glyph.value?.[0]?.length ?? 1
  const k = props.size / Math.max(rows, cols)
  return {
    width: Math.round(cols * k),
    height: Math.round(rows * k),
    viewBox: `0 0 ${cols} ${rows}`
  }
})

const box = computed(() => ICONS[props.name] ?? ICONS.info)
const style = computed(() => {
  if (props.name.includes('.')) {
    const frame = textureStyle(props.name, props.size)
    if (frame) return frame
  }
  const [x, y, w, h] = box.value
  const k = props.size / w
  return {
    width: `${props.size}px`,
    height: `${Math.round(h * k)}px`,
    backgroundImage: `url(${import.meta.env.BASE_URL}assets/interfaces/icons.png)`,
    backgroundPosition: `-${x * k}px -${y * k}px`,
    backgroundSize: `${256 * k}px ${128 * k}px`
  }
})
</script>

<template>
  <svg
    v-if="glyph"
    class="game-icon game-icon--glyph"
    :width="glyphBox.width"
    :height="glyphBox.height"
    :viewBox="glyphBox.viewBox"
    shape-rendering="crispEdges"
    aria-hidden="true"
  >
    <path :d="path" fill="currentColor" />
  </svg>
  <span v-else class="game-icon" :style="style" aria-hidden="true" />
</template>
