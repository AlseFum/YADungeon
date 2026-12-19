import test from 'node:test'
import assert from 'node:assert/strict'
import { createBus, on, runAsync, GOTO, STOP } from '../pipeline.js'

test('异步管线等待每条监听，GOTO 跳过剩余监听和中间阶段，STOP 终止路线', async () => {
  const bus = createBus()
  const trace = []
  on(bus, 'a', async ctx => { await Promise.resolve(); ctx.ready = true }, { order: -1 })
  on(bus, 'a', async ctx => { assert.ok(ctx.ready); return GOTO('c') })
  on(bus, 'a', () => assert.fail('跳转后不应继续'))
  on(bus, 'b', () => assert.fail('跳过阶段'))
  on(bus, 'c', async () => STOP)
  on(bus, 'd', () => assert.fail('停止后不应继续'))
  const out = await runAsync(bus, ['a', 'b', 'c', 'd'], {}, (_, point) => trace.push(point))
  assert.deepEqual(out, { stop: 'c' })
  assert.deepEqual(trace, ['a', 'a', 'c'])
})

test('异步管线拒绝回跳和不存在的目标', async () => {
  const bus = createBus()
  on(bus, 'b', async ctx => GOTO(ctx.target))
  await assert.rejects(runAsync(bus, ['a', 'b'], { target: 'a' }), /forward/)
  await assert.rejects(runAsync(bus, ['a', 'b'], { target: 'c' }), /unknown stage/)
})
