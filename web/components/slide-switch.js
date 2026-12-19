// 轻触和键盘交给原生 checkbox；横拖时跟手，松开只提交一次。
export const vSlideSwitch = {
  mounted(el) {
    let drag = null
    let suppress = false
    const reset = () => {
      drag = null
      delete el.dataset.dragging
      el.style.removeProperty('--slide')
    }
    el.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0 || el.disabled || !el.classList.contains('switch')) return
      suppress = false
      drag = { id: e.pointerId, start: e.clientX, initial: el.checked ? 22 : 0 }
      el.setPointerCapture(e.pointerId)
    })
    el.addEventListener('pointermove', e => {
      if (drag?.id !== e.pointerId) return
      const dx = e.clientX - drag.start
      if (drag.offset == null && Math.abs(dx) < 4) return
      drag.offset = Math.max(0, Math.min(22, drag.initial + dx))
      el.dataset.dragging = ''
      el.style.setProperty('--slide', `${drag.offset}px`)
    })
    el.addEventListener('pointerup', e => {
      if (drag?.id !== e.pointerId) return
      const { offset } = drag
      reset()
      if (el.disabled || (offset == null && e.pointerType !== 'touch')) return
      if (offset == null || el.checked !== (offset >= 11)) el.click()
      suppress = true
    })
    el.addEventListener('lostpointercapture', e => {
      if (drag?.id === e.pointerId) reset()
    })
    el.addEventListener('click', e => {
      if (suppress && e.detail > 0) e.preventDefault()
      suppress = false
    })
  }
}
