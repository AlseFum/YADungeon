// 快捷位的指针手势：单击执行、长按 / 右键换一个、从背包拖过来绑定。
// 一份 pressTimer + 一个「这次松手别当点击」的标记，就是这套手势的全部状态。
import { bindQuickSlot, game, openQuickPicker, triggerQuickSlot } from './game.js'
import { stopWalk } from './walk.js'

const LONG_PRESS = 450
let pressTimer = 0
let pressed = false

// onSlotDown(index, event): void —— 按下开始计时；鼠标只认左键
export function onSlotDown(index, event) {
  if (event.pointerType === 'mouse' && event.button !== 0) return
  pressed = false
  clearTimeout(pressTimer)
  pressTimer = setTimeout(() => {
    pressTimer = 0
    pressed = true
    openPicker(index)
  }, LONG_PRESS)
}

// onSlotUp(): void —— 松手（或指针离开）就撤掉长按计时
export function onSlotUp() {
  clearTimeout(pressTimer)
  pressTimer = 0
}

// onSlotClick(index): void —— 长按后合成的那次点击不算数
export function onSlotClick(index) {
  if (pressed) {
    pressed = false
    return
  }
  if (game.select || game.end) return
  stopWalk()
  triggerQuickSlot(index)
}

// openPicker(index): void —— 空位 / 长按 / 右键都是「去背包里挑一件」
export function openPicker(index) {
  if (game.select || game.end) return
  stopWalk()
  openQuickPicker(index)
}

// dropOnSlot(index, item): void —— 拖到槽位上松手，落点即绑定
export function dropOnSlot(index, item) {
  bindQuickSlot(index, item.id)
}