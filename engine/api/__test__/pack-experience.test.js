import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble, previewContent } from '../index.js'
import { compileContent, compileContentAsync, defineJsonPack, definePack, Packs, resolveManifest } from '../../packs/index.js'
import { ROOMS } from '../../world/map/gen/registry.js'

function register(t, ...packs) {
  for (const pack of packs) {
    Packs.set(pack.id, pack)
    t.after(() => Packs.delete(pack.id))
  }
}

test('选包在执行 load 前检查缺失、冲突和循环，支持可选顺序及 JSON 元数据', t => {
  const fail = () => assert.fail('无效组合不能运行 load')
  register(t,
    definePack({ id: 'a', requires: ['b'], load: fail }),
    definePack({ id: 'b', after: ['a'], load: fail }),
    definePack({ id: 'c', conflicts: ['b'], load: fail }),
    defineJsonPack({ id: 'd', requires: ['core'], after: ['b'], options: { flag: { type: 'boolean', default: false } } }))
  assert.throws(() => compileContent(['a']), /需要启用 b/)
  assert.throws(() => compileContent(['b', 'c']), /不兼容/)
  assert.throws(() => compileContent(['a', 'b']), /a → b → a/)
  assert.deepEqual(resolveManifest(['d', 'core', 'b']).map(p => p.id), ['core', 'b', 'd'])
  const content = compileContent(['d', 'core'])
  assert.equal(content.options['d.flag'].default, false)
  assert.equal(content.requires, undefined)
  assert.deepEqual(Object.keys(compileContent([])), ['packs', 'arcts', 'hooks'])
})

test('同步异步编译共享后处理，跨包视图在全部加载后检查，挂载按 order 稳定排序', async t => {
  register(t,
    definePack({ id: 'a', load: () => ({
      optionPatches: [{ target: 'b.flag', lock: false }],
      ui: { slots: { 'hero.tabs': [{ id: 'page', view: 'b.sheet', order: 2 }] } }
    }) }),
    definePack({ id: 'b', load: async () => ({
      options: { flag: { type: 'boolean', default: true } },
      ui: { views: { sheet: { title: '详情' } }, slots: { 'hero.tabs': [{ id: 'page', view: 'b.sheet' }] } }
    }) }),
    definePack({ id: 'bad', load: () => ({ ui: { slots: { 'hero.tabs': [{ id: 'missing', view: 'x.y' }] } } }) }))
  assert.throws(() => compileContent(['bad']), /x.y/)
  const content = await compileContentAsync(['a', 'b'])
  assert.equal(content.options['b.flag'].lock, false)
  assert.deepEqual(content.ui.slots['hero.tabs'].map(row => row.id), ['b.page', 'a.page'])
})

test('区域权重、尺寸和首层步骤在世界挂载前可读取参数，旧存档补齐默认值', t => {
  const seen = []
  const read = world => { seen.push(world.options['map.size']); assert.equal(world.runtime, undefined) }
  register(t, definePack({ id: 'map', load: () => ({
    options: { size: { type: 'integer', default: 20 } },
    regions: [{
      id: 'map', weight(world) { read(world); return 1 },
      size(world) { read(world); return { width: world.options['map.size'], height: 15 } },
      steps(world) { read(world); return [] }
    }]
  }) }))
  const rt = assemble({ manifest: ['map'] }).newRun({ options: { 'map.size': 25 } })
  assert.deepEqual(seen, [25, 25, 25])
  assert.equal(rt.world.curLevel.width, 25)
  const raw = JSON.parse(rt.toSnapshot())
  delete raw.options
  rt.resumeRun(raw)
  assert.equal(rt.world.options['map.size'], 20)
})

test('独立示例包只依赖 core，预览与本局隔离，卸载后拒绝恢复原存档', async () => {
  const manifest = ['demo', 'core']
  const rt = assemble({ manifest }).newRun({ hero: true, seed: 3, options: { 'demo.role': 'alchemist', 'demo.charges': 4 } })
  assert.equal(rt.actions.alchemy, undefined)
  assert.equal(rt.content.arcts['item.potion'], undefined)
  const room = ROOMS.get('room.standard')
  previewContent(['original', 'core'])
  assert.equal(ROOMS.get('room.standard'), room)
  assert.equal(rt.world.options['demo.role'], 'alchemist')
  assert.equal(rt.world.demoCharges, 4)
  rt.updateOptions({ 'demo.showMeter': false })
  assert.equal((await rt.command({ type: 'demoDistill' })).reason, 'cancel')
  assert.equal((await rt.command({ type: 'demoDistill', effect: 'gold' })).turn.cost, 1)
  assert.equal(rt.world.gold, 2)
  const raw = rt.toSnapshot()
  const world = rt.world
  assert.throws(() => rt.resumeRun(raw, { manifest: ['core'] }), /缺少 item\.demo-/)
  assert.equal(rt.world, world)
  rt.newRun({ manifest: ['core'], hero: true })
  assert.equal(rt.actions.alchemy, undefined)
  assert.equal(rt.content.ui.slots['play.actions'], undefined)
  rt.resumeRun(raw, { manifest })
  assert.equal(rt.world.demoCharges, 3)
  assert.equal(rt.world.options['demo.showMeter'], false)
  assert.equal(rt.world.gold, 2)
})
