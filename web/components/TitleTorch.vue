<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps({
  tall: { type: Boolean, default: true },
  flipped: { type: Boolean, default: false },
  pixelSize: { type: Number, default: 61 }
})

const canvas = ref(null)
const BASE = import.meta.env?.BASE_URL || '/'
let ctx = null
let image = null
let frame = 0
let timer = 0
let last = 0
let raf = 0
let token = 0

// The sheets are not laid out on 64px cells. Each tall frame is 61x61 and
// each short frame is 47x47; using 64 clips neighbouring frames and makes the
// flame jump sideways every row.
const TALL_FRAME = 61
const SHORT_FRAME = 47
const sourceSize = () => (props.tall ? TALL_FRAME : SHORT_FRAME)
const frameCount = () => 24
const sheet = () => (props.tall ? 'assets/effects/fireball-tall.png' : 'assets/effects/fireball-short.png')

function draw() {
  if (!ctx || !image) return
  const size = sourceSize()
  const cols = Math.max(1, Math.floor(image.naturalWidth / size))
  const sx = (frame % cols) * size
  const sy = Math.floor(frame / cols) * size
  if (sy + size > image.naturalHeight) return
  ctx.clearRect(0, 0, size, size)
  ctx.save()
  if (props.flipped) {
    ctx.translate(size, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(image, sx, sy, size, size, 0, 0, size, size)
  ctx.restore()
}

// 24 frames at 24 fps, matching scripts/art/title.py. The motion is
// decorative only and stops when the user asks for reduced motion.
function tick(time) {
  const seconds = time / 1000
  const delta = last === 0 ? 0 : Math.min(0.1, seconds - last)
  last = seconds
  if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    timer += delta
    if (timer >= 1 / 24) {
      timer %= 1 / 24
      frame = (frame + 1) % frameCount()
      draw()
    }
  }
  raf = requestAnimationFrame(tick)
}

function loadSheet() {
  const el = canvas.value
  if (!el) return
  const size = sourceSize()
  el.width = size
  el.height = size
  ctx = el.getContext('2d')
  if (ctx) ctx.imageSmoothingEnabled = false
  const ticket = ++token
  const next = new Image()
  next.src = `${BASE}${sheet()}`
  next.onload = () => {
    if (ticket !== token) return
    image = next
    frame = props.flipped ? 12 : 0
    draw()
  }
}

onMounted(() => {
  loadSheet()
  raf = requestAnimationFrame(tick)
})

watch(() => props.tall, loadSheet)
onBeforeUnmount(() => cancelAnimationFrame(raf))
</script>

<template>
  <canvas
    ref="canvas"
    class="title-torch"
    :style="{ width: `${pixelSize}px`, height: `${pixelSize}px` }"
    aria-hidden="true"
  />
</template>
