import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import vue from '@vitejs/plugin-vue'
import { h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { assemble } from '../../../engine/api/index.js'
import { runRecord, outcomeOf } from '../ending.js'
import { boot, checkEnd, game, startRun, dismissToast } from '../game.js'
import { getRuntime } from '../state.js'

test('直接触发结局后自动结算，多次检查只记一次战绩', async t => {
  t.after(dismissToast)
  await boot()
  startRun('321')
  getRuntime().endRun('core.death')
  await Promise.resolve()
  assert.equal(game.end?.ending.id, 'core.death')
  assert.equal(checkEnd(), true)
  assert.deepEqual(game.history, [game.end])
})

const ending = {
  id: 'recap.leave', outcome: 'neutral', name: '归隐', description: '冒险平安结束',
  manifest: ['core', 'recap'], data: { score: 0 }, extras: { 'recap.summary': { reputation: 7 } },
  ui: { view: 'recap.summary', stats: [{ key: 'score', label: '评分', unit: '分' }] }
}

test('战绩独立于世界，保留旧版胜负及中立结果', () => {
  const rt = assemble()
  rt.newRun({ seed: 3, hero: true })
  rt.world.win = true
  assert.equal(outcomeOf(runRecord(rt)), 'win')
  rt.world.ending = structuredClone(ending)
  const record = runRecord(rt)
  rt.world.ending.data.score++
  assert.equal(outcomeOf(record), 'neutral')
  assert.equal(record.won, false)
  assert.deepEqual(structuredClone(record).ending, ending)
})

test('无运行世界回看：默认统计、缺包、失效视图、自定义结算与扩展插槽', async t => {
  const vite = await createServer({
    configFile: false, plugins: [vue()], optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, watch: null }
  })
  t.after(() => vite.close())
  const { registerPack } = await vite.ssrLoadModule('/engine/api/index.js')
  registerPack({ id: 'recap', load: () => ({ ui: {
    views: { summary: { render: ({ props, command }) => {
      assert.equal(command, undefined)
      assert.equal(props.history, true)
      return [`评价 ${props.ending.data.score}`, { type: 'slot', name: 'ending.extra' }]
    } } },
    slots: { 'ending.extra': [{ id: 'score', render: ({ props }) => `声望 ${props.ending.extras['recap.summary'].reputation}` }] }
  } }) })
  const { default: Overlay } = await vite.ssrLoadModule('/web/screens/EndOverlay.vue')
  const render = record => renderToString(h(Overlay, { record }))
  const old = await render({ won: false, depth: 11 })
  assert.match(old, /倒在半路/)
  assert.match(old, /第 11 层/)
  const missing = await render({ ending: { ...ending, manifest: ['core', 'gone'] } })
  assert.match(missing, /冒险平安结束/)
  assert.match(missing, /0分/)
  assert.doesNotMatch(missing, /声望 7/)
  const stats = await render({ ending: { ...ending, ui: { ...ending.ui, view: 'recap.removed' } } })
  assert.match(stats, /评分/)
  assert.match(stats, /声望 7/)
  const custom = await render({ ending })
  assert.match(custom, /评价 0/)
  assert.match(custom, /声望 7/)
  assert.match(custom, /返回档案/)
  assert.doesNotMatch(custom, /再来一局|评分/)
})
