import test from 'node:test'
import assert from 'node:assert/strict'
import { motionOn, resetSettings, settings, systemMotion } from '../settings.js'

test('画布动画同时受游戏开关与系统减少动态效果约束', () => {
  resetSettings()
  systemMotion.reduced = false
  assert.equal(motionOn.value, true)

  settings.motion = false
  assert.equal(motionOn.value, false)

  settings.motion = true
  systemMotion.reduced = true
  assert.equal(motionOn.value, false, '系统减少动态效果应覆盖游戏内开关')

  systemMotion.reduced = false
  assert.equal(motionOn.value, true)
  resetSettings()
})
