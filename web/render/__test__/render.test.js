import { T, TILE_VISUAL } from '../../session/engine.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { frameAt } from '../art.js'
import { buildLayers } from '../layers.js'
import { MAX_ZOOM, drawBoard, entryZoom, layoutOf } from '../render.js'

const FILM = {
  rects: {
    idle: [{ sx: 0, sy: 0, sw: 16, sh: 16 }],
    die: [{ sx: 16, sy: 0, sw: 16, sh: 16 }]
  },
  anims: { idle: { fps: 6 }, die: { fps: 6, loop: false } }
}

const sprites = {
  animation(ref, anim, clock) {
    return { image: ref, ...frameAt(FILM, anim, clock) }
  },
  frame() { return null }
}

const manager = {
  ...sprites,
  material() { return null },
  frame(ref) {
    const frame = Number(ref.split('#')[1] ?? 0)
    return { image: ref, sx: frame % 16 * 16, sy: Math.floor(frame / 16) * 16, sw: 16, sh: 16 }
  }
}

function harness() {
  const drawn = []
  const fills = []
  const glyphs = []
  const scales = []
  const gradient = { addColorStop() {} }
  const ctx = new Proxy({}, {
    get(target, prop) {
      if (prop === 'createRadialGradient') return () => gradient
      if (prop === 'fillRect') return (x, y, w, h) => fills.push({ color: target.fillStyle, w, h })
      if (prop === 'scale') return (x, y) => scales.push([x, y])
      if (prop === 'fillText') return text => glyphs.push(text)
      if (prop === 'drawImage') return (image, sx, sy, sw, sh, dx, dy) => drawn.push({ image, sx, sy, sw, sh, dx, dy })
      return () => {}
    },
    set(target, prop, value) {
      target[prop] = value
      return true
    }
  })
  const canvas = {
    width: 0,
    height: 0,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 600 }),
    getContext: () => ctx
  }
  return { canvas, drawn, scales, glyphs, fills }
}

function worldWith(rat) {
  const width = 5
  const height = 5
  const entities = { 1: { id: 1, kind: 'hero', display: { texture: 'core.hero' }, pos: 18, hp: 10, maxHp: 10 } }
  if (rat) entities[rat.id] = rat
  return {
    depth: 1,
    branch: 0,
    heroId: 1,
    entities,
    curLevel: {
      width,
      height,
      grid: Array(width * height).fill(T.EMPTY),
      visible: Array(width * height).fill(true),
      visited: Array(width * height).fill(true),
      entities: { 6: rat, 18: entities[1] }.valueOf(),
      blobs: {},
      ground: {},
      heaps: {}
    }
  }
}

function worldFromGrid(grid) {
  const width = 5
  const height = 5
  const hero = { id: 1, kind: 'hero', display: { texture: 'core.hero' }, pos: 18, hp: 10, maxHp: 10 }
  const visible = Array(width * height).fill(false)
  const visited = Array(width * height).fill(false)
  visible[18] = true
  visited[18] = true
  return {
    depth: 1,
    branch: 0,
    heroId: 1,
    entities: { 1: hero },
    curLevel: {
      width,
      height,
      grid,
      visible,
      visited,
      entities: { 18: hero },
      blobs: {},
      ground: {},
      heaps: {}
    }
  }
}

test('死亡但尚未从 entities 移除的尸体不再按活实体绘制', () => {
  const previous = globalThis.window
  globalThis.window = { devicePixelRatio: 1 }
  try {
    const rat = { id: 15, kind: 'mob.rat', display: { texture: 'core.rat' }, pos: 6, hp: 0, maxHp: 6, dead: true }
    const { canvas, drawn } = harness()
    drawBoard(canvas, sprites, worldWith(rat), { motion: false, clock: 1000 })
    assert.equal(drawn.length, 1, '只应绘制英雄，不应再绘制尸体')
  } finally {
    globalThis.window = previous
  }
})

test('活着的敌人仍然绘制', () => {
  const previous = globalThis.window
  globalThis.window = { devicePixelRatio: 1 }
  try {
    const rat = { id: 15, kind: 'mob.rat', display: { texture: 'core.rat' }, pos: 6, hp: 6, maxHp: 6, dead: false }
    const { canvas, drawn } = harness()
    drawBoard(canvas, sprites, worldWith(rat), { motion: false, clock: 1000 })
    assert.equal(drawn.length, 2, '英雄与活鼠都应绘制')
  } finally {
    globalThis.window = previous
  }
})

test('未探索区域的内墙不绘制', () => {
  const previous = globalThis.window
  globalThis.window = { devicePixelRatio: 1 }
  try {
    const grid = Array(25).fill(T.EMPTY)
    grid[0] = T.WALL
    grid[5] = T.WALL
    const { canvas, drawn } = harness()
    drawBoard(canvas, manager, worldFromGrid(grid), { motion: false, clock: 1000 })
    assert.equal(drawn.length, 2, '只应绘制英雄脚下的地面与英雄，不应透露未知内墙')
  } finally {
    globalThis.window = previous
  }
})

test('未探索区域的墙檐不绘制', () => {
  const previous = globalThis.window
  globalThis.window = { devicePixelRatio: 1 }
  try {
    const grid = Array(25).fill(T.EMPTY)
    grid[10] = T.WALL
    const { canvas, drawn } = harness()
    drawBoard(canvas, manager, worldFromGrid(grid), { motion: false, clock: 1000 })
    assert.equal(drawn.length, 2, '只应绘制英雄脚下的地面与英雄，不应透露未知墙檐')
  } finally {
    globalThis.window = previous
  }
})

test('已探索区域的内墙照常绘制', () => {
  const previous = globalThis.window
  globalThis.window = { devicePixelRatio: 1 }
  try {
    const grid = Array(25).fill(T.EMPTY)
    grid[0] = T.WALL
    grid[5] = T.WALL
    const world = worldFromGrid(grid)
    world.curLevel.visible.fill(true)
    world.curLevel.visited.fill(true)
    const { canvas, drawn } = harness()
    drawBoard(canvas, manager, world, { motion: false, clock: 1000 })
    assert.ok(drawn.some((d) => d.dx === 15 && d.dy === 85), '已探索的内墙应正常绘制')
  } finally {
    globalThis.window = previous
  }
})

test('透明炼金台先画地板再叠绘设施，两层使用相同坐标', async () => {
  await import('../../../content/original/terrain.js')
  const previous = globalThis.window
  globalThis.window = { devicePixelRatio: 1 }
  try {
    const world = worldWith()
    world.curLevel.grid[6] = T.ALCHEMY
    const { canvas, drawn } = harness()
    const materials = { floor: 'test.floor#0', alchemy: 'core.tiles#alchemy' }
    drawBoard(canvas, { ...manager, material: (_, key) => materials[key] }, world, { motion: false, clock: 1000 })
    const index = drawn.findIndex(d => d.image === materials.alchemy)
    assert.ok(index > 0)
    const table = drawn[index]
    const floor = drawn[index - 1]
    assert.equal(floor.image, materials.floor)
    assert.deepEqual([floor.dx, floor.dy], [table.dx, table.dy])
  } finally {
    globalThis.window = previous
  }
})

test('成片高草：视野外保留草丛，重新看见时只更新被踩的格子', async t => {
  await import('../../../content/original/terrain.js')
  const { canvas, drawn } = setup(t)
  const world = worldWith()
  const map = world.curLevel
  for (const p of [6, 7, 8, 11, 12, 13]) map.grid[p] = T.TALL_GRASS
  map.knownTiles = map.grid.slice()
  const countGrass = () => {
    drawn.length = 0
    drawBoard(canvas, manager, world, { motion: false })
    return drawn.filter(d => d.image === 'core.tiles#66').length
  }
  assert.equal(countGrass(), 6)
  map.visible[7] = false
  map.grid[7] = T.WORN_GRASS
  assert.equal(countGrass(), 6)
  map.visible[7] = true
  assert.equal(countGrass(), 5)
})

test('踩草后保留绿草底纹并叠加横倒的草叶', () => {
  const previous = globalThis.window
  globalThis.window = { devicePixelRatio: 1 }
  try {
    const world = worldWith()
    const map = world.curLevel
    map.grid[6] = T.GRASS
    const { canvas, drawn, fills } = harness()
    const flattened = () => fills.some(f => f.color === '#518237' && f.w > f.h)
    drawBoard(canvas, manager, world, { motion: false, clock: 1000 })
    assert.ok(drawn.some((d) => d.sx === 32 && d.sy === 0), '草地画 2 号（草地底纹）')
    assert.ok(!flattened())

    map.grid[6] = T.WORN_GRASS
    drawn.length = 0
    drawBoard(canvas, manager, world, { motion: false, clock: 1000 })
    assert.ok(drawn.some((d) => d.sx === 32 && d.sy === 0), '踩过之后保留绿草底纹')
    assert.ok(flattened())
    assert.ok(!drawn.some((d) => d.sx === 176 && d.sy === 112), '不再使用灰草帧')
  } finally {
    globalThis.window = previous
  }
})

test('走过高草后，区域材质选择器不会中断后续地形与英雄绘制', async t => {
  const { assemble } = await import('../../../engine/api/index.js')
  const { canvas, drawn, fills } = setup(t)
  const rt = assemble().newRun({ seed: 2620311867, hero: true })
  const map = rt.world.curLevel
  // 从入口向右穿过两道门，再向下走到第一株高草。
  for (let x = 26; x <= 35; x++) {
    await rt.command({ type: 'move', to: 8 * map.width + x })
  }
  for (let y = 9; y <= 20; y++) {
    await rt.command({ type: 'move', to: y * map.width + 36 })
  }
  assert.equal(map.grid[20 * map.width + 36], T.WORN_GRASS)
  const art = { ...manager, material: (id, key) => rt.content.materials[id][key] }
  for (const id of ['original.sewers', 'original.prison']) {
    map.material = id
    drawn.length = fills.length = 0
    drawBoard(canvas, art, rt.world, { motion: false })
    assert.ok(fills.some(f => f.color === '#518237'))
    assert.ok(drawn.some(d => d.image === 'core.hero'))
  }
})

test('朝左时精灵水平镜像，朝右时保持原样', () => {
  const previous = globalThis.window
  globalThis.window = { devicePixelRatio: 1 }
  try {
    const left = harness()
    drawBoard(left.canvas, sprites, worldWith(), { motion: false, clock: 1000, facing: new Map([[1, -1]]) })
    assert.ok(left.scales.some(([x, y]) => x === -1 && y === 1), '朝左应做一次水平镜像')

    const right = harness()
    drawBoard(right.canvas, sprites, worldWith(), { motion: false, clock: 1000, facing: new Map([[1, 1]]) })
    assert.ok(!right.scales.some(([x]) => x === -1), '朝右不应镜像')
  } finally {
    globalThis.window = previous
  }
})

test('进入游戏时手机和桌面均放大地图，边缘角色也在可用区域中央', () => {
  const world = { curLevel: { width: 48, height: 48 } }
  for (const [width, height] of [[375, 812], [1440, 900]]) {
    const canvas = { getBoundingClientRect: () => ({ width, height }) }
    const zoom = entryZoom(canvas, world)
    const { cell, ox, oy } = layoutOf(canvas, world, { zoom, cx: 1.5, cy: 46.5, freeCenter: true })
    assert.ok(zoom > 1 && zoom <= MAX_ZOOM)
    assert.ok(cell >= 32 && cell <= 48)
    assert.ok(Math.abs(ox + 1.5 * cell - width / 2) <= 0.5)
    const mid = (height + Math.min(118, height * 0.14) - Math.min(196, height * 0.24)) / 2
    assert.ok(Math.abs(oy + 46.5 * cell - mid) <= 0.5)
  }
})

test('缩放上限为 800%，超过上限会被夹住', () => {
  const { canvas } = harness()
  const base = layoutOf(canvas, worldWith(), { zoom: 1 })
  const max = layoutOf(canvas, worldWith(), { zoom: 99 })
  assert.equal(MAX_ZOOM, 8)
  assert.equal(max.cell, Math.round(base.cell * MAX_ZOOM))
})

function setup(t) {
  const previous = globalThis.window
  globalThis.window = { devicePixelRatio: 1 }
  t.after(() => { globalThis.window = previous })
  return harness()
}

test('水岸按北东南西拼接，连续水面中间不画岸', () => {
  for (let mask = 0; mask < 16; mask++) {
    const tiles = Array(9).fill(T.WATER)
    for (const [i, pos] of [1, 5, 7, 3].entries()) {
      if (mask & (1 << i)) tiles[pos] = T.SAND
    }
    const center = buildLayers(tiles, 3, 3).ground.find(g => g.x === 1 && g.y === 1)
    assert.equal(center.frame, 32 + mask)
  }
})

test('水纹连续滚动，关闭动画时静止，尊重探索状态和自定义水面', t => {
  const { canvas, drawn } = setup(t)
  const world = worldWith()
  const map = world.curLevel
  map.grid[6] = map.grid[7] = T.WATER
  const custom = { ...manager, frame(ref) {
    return ref === 'core.water' ? { image: ref, sx: 0, sy: 0, sw: 32, sh: 32 } : manager.frame(ref)
  } }
  const water = motion => {
    drawn.length = 0
    drawBoard(canvas, custom, world, { motion, clock: 180 })
    return drawn.filter(d => d.image === 'core.water').map(d => [d.sx, d.sy, d.sh])
  }
  assert.deepEqual(water(false), [[16, 16, 16], [0, 16, 16]])
  assert.deepEqual(water(true), [[16, 17, 15], [16, 0, 1], [0, 17, 15], [0, 0, 1]])
  map.visited[7] = false
  assert.equal(water(false).length, 1)
  custom.material = (_, key) => key === 'water' ? 'custom.water' : null
  assert.deepEqual(water(false), [])
  assert.ok(drawn.some(d => d.image === 'custom.water'))
})

test('材质可分别指定区域水域底图和岸线帧', t => {
  const { canvas, drawn } = setup(t)
  const world = worldWith()
  const map = world.curLevel
  map.grid[6] = map.grid[7] = T.WATER
  map.material = 'mod.prison'
  const custom = {
    ...manager,
    material(id, key, info) {
      if (key === 'water') return null
      if (key === 'waterSheet') return id === 'mod.prison' ? 'mod.water' : null
      if (key === 'waterShore') return `mod.prison#${info.frame}`
      return null
    },
    frame(ref) {
      if (ref === 'mod.water') return { image: ref, sx: 0, sy: 0, sw: 32, sh: 32 }
      return manager.frame(ref)
    }
  }
  drawBoard(canvas, custom, world, { motion: false, clock: 180 })
  assert.ok(drawn.some(d => d.image === 'mod.water'))
  assert.ok(drawn.some(d => typeof d.image === 'string' && d.image.startsWith('mod.prison#')), '水面格使用区域图集的岸线帧')
  assert.ok(!drawn.some(d => d.image === 'core.water'))
})

test('已探索格离开视野后压暗，重新可见时恢复亮度，地图探明格单独着色', t => {
  const { canvas, drawn, fills } = setup(t)
  const grid = Array(25).fill(T.EMPTY)
  const world = worldFromGrid(grid)
  const map = world.curLevel
  map.mapped = Array(25).fill(false)
  map.visited[0] = true
  map.mapped[5] = true
  drawBoard(canvas, manager, world, { motion: false, clock: 0 })
  const countDim = () => fills.filter(f => f.color === 'rgba(3, 7, 6, .62)').length
  assert.equal(countDim(), 1)
  assert.equal(fills.filter(f => f.color === 'rgba(8, 16, 24, .70)').length, 1)
  assert.ok(drawn.some(d => d.image === 'core.tiles#0'), '探明格也会绘制地形')
  map.visible[0] = true
  fills.length = 0
  drawBoard(canvas, manager, world, { motion: false, clock: 0 })
  assert.equal(countDim(), 0)
})

test('地形沿用原帧和墙角掩码，切换材质不需要修改栅格，墙檐在英雄之后', t => {
  const { canvas, drawn } = setup(t)
  const world = worldWith()
  const map = world.curLevel
  map.grid[23] = T.WALL
  map.grid[6] = T.WALL
  map.grid[11] = T.WALL
  const calls = []
  const custom = { ...manager, material(id, key, info) {
    calls.push([id, key, info.layer, info.frame])
    return id === 'mod.mine' ? `mod.${key}#${info.frame}` : null
  } }
  drawBoard(canvas, custom, world)
  assert.deepEqual(calls[0], ['core.sewers', 'floor', 'ground', 0])
  assert.ok(drawn.some(d => d.image === 'core.tiles#159'))
  assert.ok(drawn.some(d => d.image === 'core.tiles#6'))
  map.material = 'mod.mine'
  drawn.length = 0
  drawBoard(canvas, custom, world)
  assert.ok(drawn.some(d => d.image === 'mod.wall#159'))
  assert.deepEqual(calls.at(-1), ['mod.mine', 'wall', 'overhang', 195])
  assert.deepEqual(drawn.slice(-3).map(d => d.image), ['core.hero', 'mod.wall#195', 'mod.wall#195'])
})

test('地形函数优先于材质槽，动态读取时钟，错误回退字形', t => {
  const { canvas, drawn, glyphs } = setup(t)
  const grid = Array(25).fill(T.EMPTY)
  grid[18] = 999
  const world = worldFromGrid(grid)
  t.after(() => { delete TILE_VISUAL[999] })
  const visual = TILE_VISUAL[999] = { glyph: 'X', material: 'ore', texture: info => `mod.ore#${info.clock}` }
  const custom = { ...manager, material: (_, key) => `mod.${key}#9` }
  drawBoard(canvas, custom, world, { clock: 1 })
  assert.equal(drawn[0].image, 'mod.ore#1')
  delete visual.texture
  drawBoard(canvas, custom, world, { clock: 2 })
  assert.equal(drawn[2].image, 'mod.ore#9')
  visual.texture = () => { throw new Error('bad texture') }
  drawBoard(canvas, custom, world)
  assert.ok(glyphs.includes('X'))
})

test('火场和野火按格升起缩小的火星，视野外不显示，关闭动画时静止', async t => {
  const { assemble } = await import('../../../engine/api/index.js')
  const { content } = assemble()
  const { canvas, fills } = setup(t)
  const world = worldWith()
  world.entities[2] = content.arcts['blob.fire']
  world.entities[3] = content.arcts['blob.wildfire']
  world.curLevel.blobs = { 6: { 2: 1 }, 7: { 3: 1 }, 8: { 3: 1 } }
  world.curLevel.visible[8] = false
  const sample = (clock, motion) => {
    fills.length = 0
    drawBoard(canvas, manager, world, { clock, motion })
    return fills.filter(f => f.color === '#ee7722').map(f => f.w)
  }
  const sizes = sample(15, true)
  assert.equal(sizes.length, 40)
  assert.ok(sizes[0] > sizes[19])
  assert.notDeepEqual(sample(25, true), sizes)
  assert.deepEqual(sample(15, false), sample(25, false))
})

test('视野外只显示见过的箱子，不重复绘制占格堆', t => {
  const { canvas, drawn } = setup(t)
  const world = worldWith()
  const map = world.curLevel
  for (const pos of [1, 2, 3]) {
    map.entities[pos] = map.heaps[pos] = { occupies: true, display: { texture: `mod.box#${pos}` } }
  }
  map.visible[1] = map.visible[2] = map.visited[2] = false
  drawBoard(canvas, manager, world)
  assert.deepEqual(drawn.map(d => d.image).filter(id => id.startsWith('mod.box')), ['mod.box#1', 'mod.box#3'])
})

test('按可见性和绘制顺序解析物品、陷阱、堆、植物、怪物与英雄的函数贴图', t => {
  const { canvas, drawn, glyphs } = setup(t)
  const calls = []
  const display = { texture(info) { calls.push(info); return `mod.${info.layer}#4` } }
  const rat = { id: 7, display }
  const world = worldWith(rat)
  const map = world.curLevel
  world.entities[1].display = display
  map.ground = { 0: { display }, 1: { display, trap: true }, 2: { display: { glyph: '!', texture() { throw Error() } } } }
  map.heaps = { 3: { display, items: [15] } }
  map.plants = { 4: { display }, 5: { display } }
  map.visible[5] = false
  drawBoard(canvas, manager, world, { clock: 222 })
  assert.deepEqual(calls.map(c => c.layer), ['item', 'trap', 'heap', 'plant', 'entity', 'hero'])
  assert.equal(calls[0].item, map.ground[0])
  assert.equal(calls[4].entity, rat)
  assert.equal(calls[4].map, map)
  assert.equal(calls[4].world, world)
  assert.deepEqual([calls[4].x, calls[4].y, calls[4].tile, calls[4].anim, calls[4].clock], [1, 1, T.EMPTY, 'idle', 222])
  assert.ok(glyphs.includes('!'))
  assert.deepEqual(drawn.slice(-6).map(d => d.image), calls.map(c => `mod.${c.layer}#4`))
})

test('实体移除后按原型贴图和死亡经过时间取帧，英雄缺图时显示字形', t => {
  const { canvas, drawn, glyphs } = setup(t)
  const world = worldWith()
  world.entities[1].display = { glyph: '@' }
  world.runtime = { content: { arcts: { 'mob.rat': { display: { texture: info => `mod.${info.anim}` } } } } }
  const anim = {
    deadAt: () => [{ id: 7, x: 2, y: 1, kind: 'mob.rat', anim: 'die', elapsed: 10 }],
    sample() {}, boltsAt: () => [], floatsAt: () => []
  }
  const calls = []
  drawBoard(canvas, { ...sprites, animation(ref, name, time) {
    calls.push([ref, name, time])
    return sprites.animation(ref, name, time)
  } }, world, { clock: 1000, anim })
  assert.deepEqual(calls, [['mod.die', 'die', 10]])
  assert.equal(drawn[0].sx, 16)
  assert.ok(glyphs.includes('@'))
})
