<script setup>
import { xOf, yOf, vfxTake } from '../session/engine.js'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { assetManager } from '../session/game.js'
import { BoardAnimation } from '../render/animation.js'
import { applyFacing } from '../render/facing.js'
import { MAX_ZOOM, MIN_ZOOM, drawBoard, layoutOf, posAt } from '../render/render.js'
import { motionOn, settings } from '../session/settings.js'

const props = defineProps({
  world: { type: Object, required: true },
  selectMode: { type: Boolean, default: false },
  rev: { type: Number, default: 0 }
})
const emit = defineEmits(['cell'])

const canvas = ref(null)
const hover = ref(null)
const moving = ref(false)
const zoom = ref(MIN_ZOOM)
const panning = ref(false)

const cam = { cx: 0, cy: 0 }
const pointers = new Map()
const anim = new BoardAnimation()
const facing = new Map()
let raf = 0
let observer = null
let lastDraw = 0
let alive = true
let drag = null
let pinch = null
let suppressClick = false
let movingTimer = 0

function cameraOpts() {
  return { zoom: zoom.value, cx: cam.cx, cy: cam.cy }
}

function currentLayout() {
  return layoutOf(canvas.value, props.world, cameraOpts())
}

function heroCell() {
  const map = props.world?.curLevel
  const hero = props.world?.entities?.[props.world?.heroId]
  if (!map || !hero || !Number.isInteger(hero.pos)) return null
  return { x: xOf(map, hero.pos), y: yOf(map, hero.pos) }
}

function centerOnHero() {
  const cell = heroCell()
  if (!cell) return
  cam.cx = cell.x + 0.5
  cam.cy = cell.y + 0.5
  clampCamera()
  lastDraw = 0
}

function clampCamera() {
  const map = props.world?.curLevel
  const layout = currentLayout()
  if (zoom.value <= MIN_ZOOM || !map || !layout.cell) return
  const top = Math.min(118, layout.h * 0.14)
  const availH = Math.max(40, layout.h - top - Math.min(196, layout.h * 0.24))
  if (layout.mw > layout.w) {
    const half = layout.w / (2 * layout.cell)
    cam.cx = Math.min(map.width - half, Math.max(half, cam.cx))
  } else {
    cam.cx = map.width / 2
  }
  if (layout.mh > availH) {
    const half = availH / (2 * layout.cell)
    cam.cy = Math.min(map.height - half, Math.max(half, cam.cy))
  } else {
    cam.cy = map.height / 2
  }
}

function ensureHeroVisible() {
  if (zoom.value <= MIN_ZOOM) {
    centerOnHero()
    return
  }
  const layout = currentLayout()
  const cell = heroCell()
  if (!layout.cell || !cell) return
  const px = layout.ox + (cell.x + 0.5) * layout.cell
  const py = layout.oy + (cell.y + 0.5) * layout.cell
  const top = Math.min(118, layout.h * 0.14)
  const bottom = layout.h - Math.min(196, layout.h * 0.24)
  if (px < layout.cell || px > layout.w - layout.cell || py < top || py > bottom) centerOnHero()
}

function zoomAt(next, clientX, clientY) {
  if (!canvas.value) return
  const target = next <= MIN_ZOOM + 0.02
    ? MIN_ZOOM
    : Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next))
  const before = currentLayout()
  if (!before.cell) return
  const localX = clientX - before.rect.left
  const localY = clientY - before.rect.top
  if (target === MIN_ZOOM) {
    zoom.value = MIN_ZOOM
    centerOnHero()
    return
  }

  const mapX = (localX - before.ox) / before.cell
  const mapY = (localY - before.oy) / before.cell
  zoom.value = target
  const probe = currentLayout()
  const anchorX = probe.ox + mapX * probe.cell
  const anchorY = probe.oy + mapY * probe.cell
  cam.cx += (anchorX - localX) / probe.cell
  cam.cy += (anchorY - localY) / probe.cell
  clampCamera()
  lastDraw = 0
}

function onWheel(event) {
  const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY
  if (!delta) return
  const factor = Math.exp(-Math.max(-120, Math.min(120, delta)) * 0.0018)
  zoomAt(zoom.value * factor, event.clientX, event.clientY)
}

function frame() {
  if (!alive) return
  raf = requestAnimationFrame(frame)
  const art = assetManager()
  if (!art || !canvas.value) return
  // 与 accept 使用同一采样时刻，避免 RAF 的帧起始时间早于已入队的动作。
  const now = performance.now()
  anim.update(now)
  // 有动画时跟着刷新率走（像素精灵也不该被 25fps 卡住）；静止时仍节流省电。
  const busy = motionOn.value && anim.active(now)
  if (!busy && now - lastDraw < 40) return
  lastDraw = now
  drawBoard(canvas.value, art, props.world, {
    clock: now,
    motion: motionOn.value,
    grid: settings.grid,
    heroMoving: moving.value,
    selectMode: props.selectMode,
    hover: hover.value,
    anim: motionOn.value ? anim : null,
    facing,
    ...cameraOpts()
  })
}

function onMove(event) {
  if (event.pointerType === 'touch' || drag || pinch) return
  if (!canvas.value) return
  const pos = posAt(event.clientX, event.clientY, currentLayout(), props.world)
  hover.value = pos
}

function onLeave() {
  hover.value = null
}

function onClick(event) {
  if (suppressClick) {
    suppressClick = false
    return
  }
  if (!canvas.value) return
  const pos = posAt(event.clientX, event.clientY, currentLayout(), props.world)
  if (pos != null) emit('cell', pos)
}

function startPinch() {
  const pts = [...pointers.values()]
  if (pts.length < 2) {
    pinch = null
    return
  }
  const [a, b] = pts
  pinch = {
    dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    zoom: zoom.value,
    midX: (a.x + b.x) / 2,
    midY: (a.y + b.y) / 2
  }
}

function onPointerDown(event) {
  if (!canvas.value) return
  if (event.pointerType === 'mouse' && event.button !== 0) return
  canvas.value.setPointerCapture?.(event.pointerId)
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  if (pointers.size === 1) {
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, moved: false }
  } else {
    drag = null
    startPinch()
    suppressClick = true
  }
}

function onPointerMove(event) {
  const point = pointers.get(event.pointerId)
  if (!point) return
  point.x = event.clientX
  point.y = event.clientY

  if (pinch && pointers.size >= 2) {
    const pts = [...pointers.values()]
    const [a, b] = pts
    const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
    const midX = (a.x + b.x) / 2
    const midY = (a.y + b.y) / 2

    // 双指整体平移：手指带动的画面先跟手，再以新中点为锚缩放。
    const layout = currentLayout()
    if (layout.cell) {
      cam.cx -= (midX - pinch.midX) / layout.cell
      cam.cy -= (midY - pinch.midY) / layout.cell
    }
    zoomAt(pinch.zoom * (dist / pinch.dist), midX, midY)
    pinch.midX = midX
    pinch.midY = midY
    panning.value = true
    suppressClick = true
    return
  }

  if (!drag || drag.id !== event.pointerId) return
  if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 5) drag.moved = true
  if (drag.moved && zoom.value > MIN_ZOOM) {
    const layout = currentLayout()
    if (layout.cell) {
      cam.cx -= (event.clientX - drag.x) / layout.cell
      cam.cy -= (event.clientY - drag.y) / layout.cell
      clampCamera()
      panning.value = true
      suppressClick = true
      lastDraw = 0
    }
  }
  drag.x = event.clientX
  drag.y = event.clientY
}

function endPointer(event) {
  const hadPinch = !!pinch
  const wasDragged = !!(drag?.moved && zoom.value > MIN_ZOOM)
  pointers.delete(event.pointerId)
  canvas.value?.releasePointerCapture?.(event.pointerId)
  if (pointers.size === 0) {
    drag = null
    pinch = null
    panning.value = false
  } else if (pointers.size === 1) {
    const [id, point] = [...pointers.entries()][0]
    drag = { id, x: point.x, y: point.y, startX: point.x, startY: point.y, moved: hadPinch }
    pinch = null
  } else {
    startPinch()
  }
  if (wasDragged || hadPinch) {
    suppressClick = true
    window.setTimeout(() => {
      suppressClick = false
    }, 0)
  }
}

function onPointerCancel(event) {
  pointers.delete(event.pointerId)
  if (pointers.size === 0) {
    drag = null
    pinch = null
    panning.value = false
  }
}

watch(
  () => props.world,
  () => {
    anim.reset()
    facing.clear()
  }
)

// world 对象在换层时不会换引用（只换 curLevel），必须单独清掉上一层的残影和轨道。
watch(
  () => `${props.world?.branch ?? 0}:${props.world?.depth ?? 1}`,
  () => {
    anim.reset()
    facing.clear()
    moving.value = false
    window.clearTimeout(movingTimer)
  }
)

watch(motionOn, (on) => {
  if (!on) anim.reset()
})

watch(
  [() => props.world, () => props.rev],
  () => {
    hover.value = null
    // 每次行动后只取一次队列；vfxTake 会清空它，取两次会丢掉事件。
    const batches = vfxTake(props.world)
    const now = performance.now()
    const map = props.world?.curLevel
    for (const batch of batches) {
      if (batch.depth !== (props.world?.depth ?? 1) || (batch.branch ?? 0) !== (props.world?.branch ?? 0)) continue
      for (const event of batch.events ?? []) applyFacing(facing, map, event)
    }
    if (motionOn.value) anim.accept(batches, now, props.world)
    const heroMoved = batches.some((batch) =>
      batch.events.some((event) => event.type === 'moved' && event.entityId === props.world?.heroId)
    )
    moving.value = heroMoved
    ensureHeroVisible()
    window.clearTimeout(movingTimer)
    if (heroMoved) {
      movingTimer = window.setTimeout(() => {
        moving.value = false
      }, 260)
    }
  }
)

onMounted(() => {
  // 开局没有 VFX 批次，也要先把时间线绑到当前层；否则 sample() 没有地图，
  // 会把英雄按 (0,0) 回退到地图左上角。
  anim.bind(props.world)
  centerOnHero()
  observer = new ResizeObserver(() => {
    lastDraw = 0
  })
  if (canvas.value) observer.observe(canvas.value)
  window.addEventListener('pointermove', onMove, { passive: true })
  window.addEventListener('pointerleave', onLeave)
  raf = requestAnimationFrame(frame)
})

onBeforeUnmount(() => {
  alive = false
  cancelAnimationFrame(raf)
  window.clearTimeout(movingTimer)
  observer?.disconnect()
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerleave', onLeave)
})
</script>

<template>
  <div class="board-stage-wrap">
    <canvas
      ref="canvas"
      class="board-stage"
      :class="{ 'is-zoomed': zoom > 1, 'is-panning': panning }"
      role="img"
      aria-label="地牢地图，可用滚轮或双指缩放"
      @click="onClick"
      @wheel.prevent="onWheel"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="endPointer"
      @pointercancel="onPointerCancel"
    />
  </div>
</template>
