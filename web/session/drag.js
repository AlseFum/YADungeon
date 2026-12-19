// 从背包把物品拖到快捷栏时的拖拽状态。
//
// 手指和鼠标走同一套 pointer 事件：背包那边按住物品、移动超过阈值就 beginDrag，
// 这里接管 window 上的移动 / 松手，松手时问指针底下是哪个槽位。
// 槽位自己不处理指针 —— 判定统一在 elementFromPoint 上做，拖拽过程中槽位不必知道有人在拖。
import { reactive } from 'vue'

export const DRAG_THRESHOLD = 6

export const drag = reactive({ item: null, x: 0, y: 0, hover: null })

let drop = null

// setDropHandler(fn): void —— fn(index, item) 在松手落到槽位上时调用，由 GameScreen 注册
export function setDropHandler(fn) {
  drop = fn
}

// slotAt(x, y): number|null —— 指针底下的快捷位下标；幽灵元素设了 pointer-events: none，不会挡住
function slotAt(x, y) {
  const el = document.elementFromPoint(x, y)?.closest?.('[data-quick-slot]')
  return el ? Number(el.dataset.quickSlot) : null
}

function onMove(event) {
  drag.x = event.clientX
  drag.y = event.clientY
  drag.hover = slotAt(event.clientX, event.clientY)
}

function finish(commit) {
  window.removeEventListener('pointermove', onMove)
  window.removeEventListener('pointerup', onUp)
  window.removeEventListener('pointercancel', onCancel)
  const { item, hover } = drag
  drag.item = null
  drag.hover = null
  if (commit && item && hover != null && drop) drop(hover, item)
}

function onUp() {
  finish(true)
}

function onCancel() {
  finish(false)
}

// beginDrag(item, event): void —— 已经判定为拖拽之后调用
export function beginDrag(item, event) {
  if (drag.item) return
  drag.item = item
  drag.x = event.clientX
  drag.y = event.clientY
  drag.hover = slotAt(event.clientX, event.clientY)
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onCancel)
}

// cancelDrag(): void —— 组件卸载之类的情况下强行收尾
export function cancelDrag() {
  if (drag.item) finish(false)
}
