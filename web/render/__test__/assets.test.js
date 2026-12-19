import test from 'node:test'
import assert from 'node:assert/strict'
import { loadAssets } from '../assets.js'

const atlas = {
  type: 'atlas', src: '/assets/tiles.png', frameWidth: 16, frameHeight: 16,
  frames: { floor: 0, wall: 5, sign: [4, 6, 9, 10] }
}

// 用固定尺寸的浏览器替身记录实际请求，测试结束后清空跨内容缓存。
function browser(t) {
  const original = globalThis.Image
  const requests = []
  globalThis.Image = class {
    width = 64
    height = 32
    set src(value) {
      requests.push(value)
      queueMicrotask(() => value.includes('bad') ? this.onerror() : this.onload())
    }
  }
  t.after(async () => {
    await loadAssets({})
    if (original === undefined) delete globalThis.Image
    else globalThis.Image = original
  })
  return requests
}

test('整图、九宫格、具名矩形和零号帧保留原图坐标', async t => {
  const requests = browser(t)
  const src = 'data:image/png;base64,AA=='
  const panel = { type: 'ninepatch', src, border: 3, scale: 2 }
  const manager = await loadAssets({ assets: { atlas, panel, icon: { type: 'image', src } } })
  assert.deepEqual(requests, ['/assets/tiles.png', src])
  const image = manager.get('panel').image
  assert.deepEqual(manager.get('panel'), { ...panel, image, film: null })
  assert.deepEqual(manager.frame('icon'), { image, id: 'icon', sx: 0, sy: 0, sw: 64, sh: 32 })
  assert.deepEqual(manager.frame('atlas#floor'), manager.frame('atlas#0'))
  assert.equal(manager.frame('atlas#wall').sy, 16)
  assert.deepEqual(manager.frame('atlas#sign'), {
    image: manager.get('atlas').image, id: 'atlas', sx: 4, sy: 6, sw: 9, sh: 10
  })
  assert.deepEqual(manager.errors, [])
})

test('加载中和切换时复用相同网址，移除后重新请求，帧表按各自的行解析', async t => {
  const requests = browser(t)
  const fetch = t.mock.method(globalThis, 'fetch', async src => {
    assert.equal(src, '/assets/hero.json')
    return { ok: true, json: async () => ({
      cell: [16, 16], anims: { idle: { frames: [0, 1], fps: 2 }, rest: { of: 'idle', fps: 2 } }
    }) }
  })
  const hero = { type: 'sprite', src: '/assets/hero.png', film: '/assets/hero.json', row: 0 }
  const content = { assets: { hero, mage: { ...hero, row: 1 } } }
  const [first, second] = await Promise.all([loadAssets(content), loadAssets(content)])
  assert.equal(first.get('mage').image, second.get('hero').image)
  assert.equal(first.animation('mage', 'rest', 500).sy, 16)
  assert.deepEqual(second.frame('mage#1'), second.animation('mage', 'idle', 500))
  assert.equal(first.animation('hero', 'idle', 500).sy, 0)
  await loadAssets({ assets: { hero } })
  assert.equal(requests.length, 1)
  assert.equal(fetch.mock.callCount(), 1)
  await loadAssets({ assets: { atlas } })
  await loadAssets(content)
  assert.deepEqual(requests, [hero.src, atlas.src, hero.src])
  assert.equal(fetch.mock.callCount(), 2)
})

test('未覆盖的材质槽和静态资源的动画请求允许静默回退', async t => {
  browser(t)
  const manager = await loadAssets({ assets: { atlas }, materials: { 'core.sewers': {} } })
  assert.equal(manager.material('core.sewers', 'wall'), null)
  assert.deepEqual(manager.animation('atlas', 'run', 200), manager.frame('atlas#0'))
  assert.deepEqual(manager.errors, [])
})

test('内联动画以毫秒计时，动态地块从零时刻播放，显式帧固定', async t => {
  browser(t)
  const animations = {
    idle: { frames: [1, 2], fps: 2, loop: true },
    die: { frames: [0, 3], fps: 2, loop: false }
  }
  const manager = await loadAssets({ assets: { water: { ...atlas, animations } } })
  assert.equal(manager.frame('water', { clock: 0 }).sx, 16)
  assert.equal(manager.frame('water', { clock: 500 }).sx, 32)
  assert.equal(manager.frame('water', { clock: 1000 }).sx, 16)
  assert.equal(manager.frame('water#0', { clock: 500 }).sx, 0)
  assert.equal(manager.animation('water', 'die', 2000).sx, 48)
})

test('补丁支持数字帧与具名帧互通、链式函数、整图保留帧和原图调试', async t => {
  browser(t)
  const manager = await loadAssets({
    assets: { 'core.tiles': atlas, ice: atlas, snow: atlas },
    assetPatches: {
      'core.tiles#0': 'ice#0',
      'ice#floor': ctx => ctx.snow ? 'snow#2' : 'ice#1',
      'core.tiles': 'snow'
    }
  })
  assert.equal(manager.frame('core.tiles#floor').sx, 16)
  assert.equal(manager.frame('core.tiles#0', { snow: true }).sx, 32)
  assert.deepEqual(manager.frame('core.tiles#wall'), manager.frame('snow#wall'))
  assert.equal(manager.frame('core.tiles#0', { raw: true }).id, 'core.tiles')
  assert.deepEqual(manager.errors, [])
})

test('函数材质和加权变体按种子、深度与坐标确定，不消耗随机流', async t => {
  browser(t)
  const variants = ['a#0', 'a#1', 'a#2', 'a#3']
  const manager = await loadAssets({
    assets: { a: atlas },
    materials: { rock: { floor: { variants } }, area: ctx => ctx.rock ? 'rock' : { floor: 'a#2' } }
  })
  const rng = { seed: 42, next: t.mock.fn() }
  const ctx = { world: { rng, depth: 1 }, x: 4, y: 6, rock: true }
  const ref = manager.material(() => 'area', 'floor', ctx)
  assert.equal(manager.material('area', 'floor'), 'a#2')
  assert.equal(manager.frame(() => ({ variants, weights: [0, 0, 1, 0] }), ctx).sx, 32)
  const sample = options => Array.from({ length: 32 }, (_, x) => manager.frame(ref, { ...options, x }).sx)
  const baseline = sample(ctx)
  assert.ok(new Set(baseline).size > 1)
  assert.deepEqual(sample(ctx), baseline)
  assert.notDeepEqual(sample({ ...ctx, y: 7 }), baseline)
  assert.notDeepEqual(sample({ ...ctx, world: { rng, depth: 2 } }), baseline)
  assert.notDeepEqual(sample({ ...ctx, world: { rng: { seed: 43 }, depth: 1 } }), baseline)
  assert.equal(rng.next.mock.callCount(), 0)
})

test('加载失败可重试，缺失、循环和函数异常可诊断，补丁失败保留原帧', async t => {
  const requests = browser(t)
  t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 404 }))
  const fail = () => { throw new Error('选择失败') }
  const bad = { src: '/assets/bad.png' }
  const manager = await loadAssets({
    assets: { a: { ...atlas, film: '/assets/bad.json' }, bad, b: atlas },
    assetPatches: { 'a#0': fail, 'b#1': 'b#2', 'b#2': 'b#1' }
  })
  assert.equal(manager.get('bad'), null)
  assert.equal(manager.frame('a#0').sx, 0)
  assert.equal(manager.frame('b#1').sx, 16)
  assert.equal(manager.frame('a#9'), null)
  assert.equal(manager.frame('a#absent'), null)
  assert.equal(manager.frame(fail), null)
  assert.equal(manager.material(fail, 'floor'), null)
  assert.equal(manager.material('unknown', 'wall'), null)
  assert.equal(manager.frame('missing'), null)
  assert.equal(manager.frame('missing'), null)
  assert.equal(manager.errors.filter(error => error.includes('missing')).length, 1)
  for (const text of ['bad.png', 'bad.json', '循环', '选择失败', 'a#9', 'absent', 'unknown']) {
    assert.ok(manager.errors.some(error => error.includes(text)), text)
  }
  await loadAssets({ assets: { bad } })
  assert.equal(requests.filter(src => src === bad.src).length, 2)
})

test('示例包的霜纹资源只替换外观，读档换包还原地图与符石，法杖按次数选帧', async t => {
  const { assemble } = await import('../../../engine/api/index.js')
  browser(t)
  globalThis.Image = class {
    width = 256
    height = 512
    set src(value) { queueMicrotask(() => this.onload()) }
  }
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({ cell: [16, 16] }) }))
  const rt = assemble().newRun({ seed: 3, hero: true })
  const snapshot = rt.toSnapshot()
  for (const demo of [true, false]) {
    const manifest = ['core', 'original']
    if (demo) manifest.push('demo')
    rt.resumeRun(snapshot, { manifest })
    const manager = await loadAssets(rt.content)
    const ctx = { world: rt.world, x: 3, y: 4 }
    assert.equal(manager.frame('core.tiles#0', ctx).id, demo ? 'demo.tiles' : 'core.tiles')
    assert.equal(manager.frame('core.items#stone', ctx).id, demo ? 'demo.tiles' : 'core.items')
    const texture = rt.content.arcts['item.stun-staff'].display.texture
    assert.notEqual(manager.frame(texture, { item: { charges: 5 } }).sx, manager.frame(texture, { item: { charges: 0 } }).sx)
    assert.deepEqual(manager.errors, [])
    const saved = JSON.parse(snapshot)
    const now = JSON.parse(rt.toSnapshot())
    // 新包带默认参数时，读档按常规补齐参数；地图、实体和其余存档不变。
    if (demo) for (const key of ['demo.role', 'demo.charges', 'demo.showMeter']) delete now.options[key]
    assert.deepEqual(now, saved)
  }
})
