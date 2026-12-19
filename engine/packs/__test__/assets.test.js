import test from 'node:test'
import assert from 'node:assert/strict'
import { compileContent, compileContentAsync, defineJsonPack, definePack, registerPack, Packs } from '../index.js'
import { defineTerrain, TILE_VISUAL } from '../../world/map/terrain.js'
import { buildLevel, createWorld, dumpWorld, loadWorld, restoreLevel, stashLevel } from '../../world/world.js'

function install(t, ...packs) {
  for (const pack of packs) {
    registerPack(pack)
    t.after(() => Packs.delete(pack.id))
  }
  return packs.map(p => p.id)
}

const atlas = { type: 'atlas', src: 'stone.png', frameWidth: 16, frameHeight: 16,
  frames: { floor: 0, wall: [16, 0, 16, 16] } }
const compile = prelude => compileContent([], { prelude })

test('资源表按需创建，JSON 与异步 JS 包可相互引用，函数留给绘制时求值', async t => {
  assert.deepEqual(Object.keys(compileContent([])), ['packs', 'arcts', 'hooks'])
  const texture = () => assert.fail('不应在编译时调用')
  const manifest = install(t, definePack({ id: 'skin', load: async () => ({
    assets: { rock: atlas, hero: { type: 'sprite', src: 'hero.png', film: 'hero.json', row: 0, animations: {} } },
    materials: { stone: texture, water: { floor: texture } },
    entity: { oak: { display: { texture } } },
    assetPatches: { 'base.rock': 'skin.rock', 'base.rock#wall': texture, 'skin.rock#floor': 'base.icon' }
  }) }), defineJsonPack(JSON.stringify({ id: 'base',
    assets: { rock: atlas, icon: { type: 'image', src: 'icon.png' },
      panel: { type: 'ninepatch', src: 'p.png', border: 2, scale: 1.5 } },
    materials: { stone: { floor: { variants: ['base.rock#floor', 'base.rock#1'], weights: [2, 1] }, wall: 'base.rock#wall' } },
    assetPatches: { 'base.icon': 'skin.rock#wall' },
    entity: { tree: { extends: 'oak', display: { glyph: 'T' } } }
  })))
  const content = await compileContentAsync(manifest, { onWarn: assert.fail })
  assert.deepEqual(content.assets['base.rock'], { ...atlas, pack: 'base' })
  assert.equal(content.assets['skin.rock'].pack, 'skin')
  assert.equal(atlas.pack, undefined)
  assert.equal(content.materials['skin.stone'], texture)
  assert.equal(content.materials['skin.water'].floor, texture)
  assert.deepEqual(content.materials['base.stone'].floor.weights, [2, 1])
  assert.equal(content.arcts.tree.display.texture, texture)
  assert.equal(content.assetPatches['base.rock#wall'], texture)
  assert.equal(content.assetPatches['base.icon'], 'skin.rock#wall')
})

test('拒绝非法资源、材质、变体和补丁声明', () => {
  for (const spec of [{ type: 'unknown' }, { src: '' }, { frameHeight: 0 }, { frames: { bad: -1 } },
    { frames: { bad: [0, 5, 6, 0] } }, { row: -1 }, { scale: 0 }, { film: {} }, { animations: [] }, { border: -1 }]) {
    assert.throws(() => compile({ assets: { tile: { ...atlas, ...spec } } }), /engine.tile/)
  }
  for (const decl of [{ assets: [] }, { materials: false }, { assetPatches: 1 }, { assets: { 'bad.name': atlas } },
    { materials: { stone: 'tile' } }, { regions: [{ id: 'cave', material: 'stone' }] },
    { assetPatches: { tile: 'engine.rock' } }, { assetPatches: { 'engine.rock': 'engine.tile#' } }]) {
    assert.throws(() => compile(decl), TypeError)
  }
  const cyclic = { variants: [] }
  cyclic.variants.push(cyclic)
  for (const floor of [cyclic, 'bad', { variants: [] }, { variants: ['engine.a'], weights: [] },
    { variants: ['engine.a'], weights: [0] }, { variants: ['engine.a'], weights: [-1] }]) {
    assert.throws(() => compile({ materials: { stone: { floor } } }), /engine.stone.floor/)
  }
})

test('补丁冲突、整图循环、帧与整图混合循环均报错', t => {
  const manifest = install(t, ...['one', 'two'].map(id => defineJsonPack({ id, assetPatches: { 'engine.a': 'engine.b' } })))
  assert.throws(() => compileContent(manifest), /冲突.*engine.a/)
  for (const assetPatches of [{ 'a.x': 'a.y', 'a.y': 'a.x' }, { 'a.x#0': 'a.y#0', 'a.y': 'a.x' }]) {
    assert.throws(() => compile({ assetPatches }), /循环/)
  }
})

test('缺失图片、命名帧、材质均只发警告，保留原始引用', () => {
  const warnings = []
  const content = compileContent([], { onWarn: msg => warnings.push(msg), prelude: {
    assets: { tile: atlas }, assetPatches: { 'engine.tile#wall': 'mod.missing' },
    materials: { cave: { floor: 'engine.tile#missing' } }, regions: [{ id: 'lake', material: 'mod.lake' }],
    entity: { rock: { display: { texture: 'mod.rock' } } }
  } })
  for (const ref of ['mod.missing', 'engine.tile#missing', 'mod.lake', 'mod.rock']) {
    assert.ok(warnings.some(msg => msg.includes(ref)), ref)
  }
  assert.equal(content.materials['engine.cave'].floor, 'engine.tile#missing')
  assert.equal(content.assetPatches['engine.tile#wall'], 'mod.missing')
})

test('地形保留动态贴图和材质键，空地图不指定默认材质', () => {
  const texture = ctx => ctx.ref
  const tile = defineTerrain('ASSET_TEST', { visual: { texture, material: 'wall' } })
  assert.equal(TILE_VISUAL[tile].texture, texture)
  assert.equal(TILE_VISUAL[tile].material, 'wall')
  assert.equal(createWorld().world.curLevel.material, undefined)
})

test('区域材质只在建图时求值，换层、存读档、回到旧层均沿用已选材质', () => {
  let calls = 0
  const runtime = { content: { regions: [
    { id: 'cave', steps: [], material: world => { calls++; return `theme.depth${world.depth}` } },
    { id: 'lake', steps: [], material: 'theme.lake' }
  ] } }
  const { world } = createWorld([], { runtime, forced: 'cave' })
  assert.equal(world.curLevel.material, 'theme.depth1')
  const resume = w => loadWorld(JSON.parse(JSON.stringify(dumpWorld(w))), runtime).world
  const active = resume(world)
  stashLevel(active)
  active.depth = 2
  buildLevel(runtime, active, { forced: 'lake' })
  const restored = resume(active)
  assert.equal(restored.curLevel.material, 'theme.lake')
  restored.depth = 1
  assert.ok(restoreLevel(restored))
  assert.equal(restored.curLevel.material, 'theme.depth1')
  assert.equal(calls, 1)
})
