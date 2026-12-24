import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { assemble, DEFAULT_MANIFEST, previewContent, query, traceGeneration } from '../../../engine/api/index.js'
import { applyDamage, equip, T, unequip } from '../../../engine/api/content.js'
import { cards, lastDepth } from '../cards.js'
import { omens } from '../dungeon.js'
import { carried, floor, worn } from '../inventory.js'
import { act, count, hero, manifest, place, pose, put, reject, room, run, stock } from './helpers.js'

test('只依赖 core；预览无副作用，原版与独立内容包不能混装或误读彼此的存档', () => {
  assert.deepEqual(DEFAULT_MANIFEST, ['core', 'original'])
  const rt = assemble().newRun({ hero: true, seed: 2 })
  const original = rt.toSnapshot()
  assert.throws(() => previewContent(['vanitas']), /需要启用/)
  for (const other of ['original', 'tides', 'demo']) assert.throws(() => previewContent([...manifest, other]), /不兼容/)
  assert.deepEqual(previewContent(manifest).manifest, manifest)
  assert.equal(traceGeneration({ manifest, seed: 2, depth: 7 }).regionId, 'vanitas.vespers')
  assert.equal(rt.toSnapshot(), original)
  rt.newRun({ manifest, hero: true, seed: 1 })
  assert.equal(rt.content.arcts['item.sword'], undefined)
  assert.equal(rt.queries.survival, undefined)
  const snapshot = rt.toSnapshot()
  assert.throws(() => rt.resumeRun(original), /请恢复原内容包/)
  assert.equal(rt.toSnapshot(), snapshot)
  rt.resumeRun(original, { manifest: DEFAULT_MANIFEST })
  assert.throws(() => rt.resumeRun(snapshot), /请恢复原内容包/)
  assert.equal(hero(rt).level, 1)
  assert.equal(hero(rt).vp, undefined)
  assert.equal(rt.content.arcts['vanitas.foe.0'], undefined)
})

test('首层无设施，其后只生成炼金台；全层可达且世界本体唯一', () => {
  const rt = assemble({ manifest, onWarn: message => assert.fail(message) })
  const observed = new Set()
  for (let seed = 1; seed <= 12; seed++) {
    const deck = new Set()
    for (let depth = 1; depth <= lastDepth; depth++) {
      rt.newRun({ hero: true, depth, seed })
      const map = rt.world.curLevel, level = floor(rt.world)
      const seen = new Set([map.entrance])
      for (const p of seen) for (const next of query.neighbours(map, p)) {
        if (query.passable(map, next)) seen.add(next)
      }
      observed.add(level.omen)
      assert.equal(map.grid[map.entrance], T.ENTRANCE)
      assert.equal(map.grid[map.exit], T.EXIT)
      assert.ok(seen.has(map.exit))
      assert.equal(seen.size, map.grid.filter((_, p) => query.passable(map, p)).length)
      assert.ok(level.sites.every(site => seen.has(site.pos)))
      assert.deepEqual(rt.queries.vSites.nearby(), [])
      assert.deepEqual(level.sites.map(s => s.type), depth === 1 ? [] : ['bench'])
      const rooms = level.sites.map(({ pos }) => map.rooms.findIndex(r => {
        const x = query.xOf(map, pos), y = query.yOf(map, pos)
        return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h
      }))
      assert.ok(rooms.every(i => i > 0))
      assert.equal(new Set(rooms).size, rooms.length)
      const foes = Object.values(map.entities).filter(e => e.arcana != null)
      assert.ok(foes.length >= 4 && foes.length <= 6)
      foes.forEach(foe => deck.add(foe.arcana))
      assert.equal(foes.filter(foe => foe.arcana === 21).length, depth === lastDepth ? 1 : 0)
      if (level.omen === 'reflection') assert.ok(foes.every(foe => foe.reversed))
      if (level.omen === 'rain') assert.equal(level.blood.length, 3)
    }
    assert.equal(deck.size, cards.length)
  }
  assert.deepEqual(observed, new Set(Object.keys(omens).filter(id => id !== 'market')))
  assert.equal(run({ depth: 5 }).toSnapshot(), run({ depth: 5 }).toSnapshot())
})

test('不同种子轮换四种布局；侧墙与下墙按相邻地面切换图块', () => {
  const layout = (seed, depth) => traceGeneration({ manifest, seed, depth }).frames.find(f => f.stage === 'layout').name
  assert.deepEqual(new Set([1, 2, 3, 4, 5].map(depth => layout(42, depth))),
    new Set(['vanitas.streets', 'vanitas.cloister', 'vanitas.grotto', 'vanitas.nave']))
  assert.notEqual(layout(42, 2), layout(43, 2))
  const { materials } = run().content
  const map = { width: 3, grid: Array(9).fill(T.WALL) }
  for (const id of ['vanitas.vestibule', 'vanitas.vespers', 'vanitas.midnight']) {
    const wall = () => materials[id].wall({ map, x: 1, y: 1, frame: 145 })
    map.grid[1] = T.WALL
    assert.equal(wall(), `${id}#145`)
    map.grid[1] = T.EMPTY
    assert.equal(wall(), `${id}#161`)
  }
})

test('所有物品、牌面和旅人动画帧都落在本包图集内，渲染视图不改世界', () => {
  const rt = run(), { assets, arcts, ui } = rt.content
  const limits = {}
  for (const [id, asset] of Object.entries(assets)) {
    if (asset.pack !== 'vanitas') continue
    const image = readFileSync(new URL(asset.src))
    const w = image.readUInt32BE(16), h = image.readUInt32BE(20)
    const frames = limits[id] = (w / asset.frameWidth) * (h / asset.frameHeight)
    for (const anim of Object.values(asset.animations ?? {})) assert.ok(anim.frames.every(i => i >= 0 && i < frames))
    for (const frame of Object.values(asset.frames ?? {})) {
      if (Array.isArray(frame)) assert.ok(frame[0] + frame[2] <= w && frame[1] + frame[3] <= h)
      else assert.ok(frame < frames)
    }
  }
  assert.equal(limits['vanitas.arcana'], 44)
  for (const [, arct] of arcts) {
    if (!['item', 'char'].includes(arct.category)) continue
    const [id, frame = '0'] = arct.display.texture.split('#')
    assert.ok((assets[id].frames?.[frame] ?? Number(frame)) < limits[id], arct.kind)
  }
  const snapshot = rt.toSnapshot()
  const ctx = { queries: rt.queries, props: { site: 'phone', item: stock(rt, 'fig') }, state: {}, achievements: [] }
  for (const view of Object.values(ui.views)) view.render(ctx)
  for (const slot of Object.values(ui.slots).flat()) if (!slot.visible || slot.visible(ctx)) slot.render(ctx)
  assert.equal(rt.toSnapshot(), snapshot)
})

test('电话、贩售机、镜子和井分别校验距离、库存、代价和重访次数', async () => {
  const rt = room(), level = floor(rt.world)
  level.sites.push(...['phone', 'well', 'vendor', 'mirror'].map((type, i) => ({ type, pos: 24 + 2 * i })))
  level.stock = ['sold']
  const visit = (site, offer) => act(rt, 'vVisit', { site, offer })
  await reject(rt, 'vVisit', { site: 'phone', offer: 'listen' })
  pose(rt, 'phone')
  await visit('phone', 'listen')
  assert.deepEqual(hero(rt).calls, [1])
  await reject(rt, 'vVisit', { site: 'phone', offer: 'listen' })
  pose(rt, 'vendor')
  await reject(rt, 'vVisit', { site: 'vendor', offer: 'sold' })
  rt.world.gold = 5
  await visit('vendor', 'sold')
  assert.equal(rt.world.gold, 0)
  assert.equal(count(rt, 'sold'), 1)
  await reject(rt, 'vVisit', { site: 'vendor', offer: 'sold' })
  pose(rt, 'mirror')
  const token = put(rt, 'token.3'), sword = worn(rt.world, 'weapon')
  await visit('mirror', `bless.${sword.id}.${token.id}`)
  assert.equal(sword.blessed, true)
  assert.equal(count(rt, 'token.3'), 0)
  const cursed = put(rt, 'mail')
  cursed.cursed = true
  assert.ok(equip(rt.world, hero(rt), cursed))
  assert.ok(!unequip(rt.world, hero(rt), 'body'))
  await visit('mirror', `clean.${cursed.id}`)
  assert.ok(unequip(rt.world, hero(rt), 'body'))
  pose(rt, 'well')
  await visit('well', 'power')
  rt.resumeRun(rt.toSnapshot())
  assert.equal(hero(rt).vowPower, 2)
  assert.equal(hero(rt).vt, 85)
  await reject(rt, 'vVisit', { site: 'well', offer: 'power' })
  await reject(rt, 'vVisit', { site: 'well', offer: 'life' })
})

test('终点站守门、分层加载、通关结局和结束快照', async () => {
  const levels = new Map()
  const rt = assemble({ manifest, app: { loadLevel: async key => levels.get(key) } }).newRun({ depth: 11, seed: 3, hero: true })
  place(rt, rt.world.curLevel.exit)
  await reject(rt, 'stairs')
  const boss = Object.values(rt.world.curLevel.entities).find(e => e.arcana === 21)
  applyDamage(rt.world, boss, 999, { source: hero(rt) })
  assert.ok(floor(rt.world).unlocked)
  assert.ok(await rt.actions.travel.travel({ dir: -1 }))
  levels.set('0:11', structuredClone(rt.world.levels['0:11']))
  rt.world.levels['0:11'] = null
  rt.resumeRun(rt.toSnapshot())
  assert.ok(await rt.actions.travel.travel({ dir: 1 }))
  assert.ok(floor(rt.world).unlocked)
  place(rt, rt.world.curLevel.exit)
  await act(rt, 'stairs')
  rt.resumeRun(rt.toSnapshot())
  assert.ok(rt.world.win)
  assert.equal(rt.world.ending.id, 'vanitas.terminal')
  assert.deepEqual(rt.world.ending.manifest, manifest)
  assert.equal(rt.world.achievements['vanitas.dawn'].unlocked, true)
  await reject(rt, 'stairs')
})
