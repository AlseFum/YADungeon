// original 包的材质：区域图集、水域、物件帧和所有声明纹理都要落在项目的公共资源里。
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { assemble } from '../../../engine/api/index.js'

const PUBLIC = new URL('../../../public/', import.meta.url)

function assetInfo(spec) {
  const path = fileURLToPath(new URL(spec.src.slice(1), PUBLIC))
  if (!existsSync(path)) throw new Error(`资源文件不存在：${spec.src}`)
  const png = readFileSync(path)
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) }
}

function checkRef(content, ref, info) {
  const [id, name] = ref.split('#')
  const spec = content.assets[id]
  assert.ok(spec, `${info} 引用了不存在的资源：${ref}`)
  assert.ok(spec.src.startsWith('/assets/'), `${info} 应引用项目的公共资源：${ref} -> ${spec.src}`)
  const { width, height } = assetInfo(spec)
  const sw = spec.frameWidth ?? width
  const sh = spec.frameHeight ?? height
  if (name == null) return
  const index = /^\d+$/.test(name) ? Number(name) : spec.frames?.[name]
  assert.notEqual(index, undefined, `${info} 的帧不存在：${ref}`)
  if (Array.isArray(index)) {
    const [x, y, w, h] = index
    assert.ok(x + w <= width && y + h <= height, `${info} 的矩形帧越界：${ref}`)
    return
  }
  const cols = Math.floor(width / sw)
  const rows = Math.floor(height / sh)
  assert.ok(Number.isInteger(index) && index >= 0 && Math.floor(index / cols) < rows,
    `${info} 的帧越界：${ref} (${index})`)
}

test('炼金台采用各区域完整的平面帧，不单独显示立体炉底', () => {
  const { assets, materials } = assemble().content
  for (const [region, atlas] of [['original.sewers', 'core.tiles'], ['original.prison', 'original.prisonTiles']]) {
    assert.equal(materials[region].alchemy, `${atlas}#alchemy`)
    assert.equal(assets[atlas].frames.alchemy, 64)
  }
})

test('original 包的所有资源都指向 public 下的项目文件', () => {
  const runtime = assemble()
  for (const [id, spec] of Object.entries(runtime.content.assets)) {
    if (!id.startsWith('original.')) continue
    assert.ok(spec.src.startsWith('/assets/'), `${id} 应使用项目的公共资源`)
    if (spec.src.endsWith('.svg')) continue
    assert.ok(existsSync(fileURLToPath(new URL(spec.src.slice(1), PUBLIC))), `${id} 缺资源文件`)
    const { width, height } = assetInfo(spec)
    if (spec.frameWidth) assert.equal(width % spec.frameWidth, 0, `${id} 的帧宽应整除图片宽度`)
    if (spec.frameHeight) assert.equal(height % spec.frameHeight, 0, `${id} 的帧高应整除图片高度`)
    for (const name of Object.keys(spec.frames ?? {})) checkRef(runtime.content, `${id}#${name}`, id)
    if (spec.film) {
      const film = fileURLToPath(new URL(spec.film.slice(1), PUBLIC))
      assert.ok(existsSync(film), `${id} 缺帧表文件`)
    }
  }
})

test('角色、物品、植物、状态和堆放都引用已声明的图集帧', () => {
  const runtime = assemble()
  const content = runtime.content
  for (const [kind, arct] of Object.entries(content.arcts)) {
    const raw = arct.display?.texture
    if (raw == null) continue
    const ref = typeof raw === 'function'
      ? raw({ item: { charges: 1 }, entity: arct, x: 0, y: 0, layer: 'item', frame: 0, clock: 0, anim: null })
      : raw
    if (ref) checkRef(content, ref, kind)
  }
})

test('十层前五层用下水道材质，后五层用监狱材质，各槽位都有项目贴图', () => {
  const runtime = assemble()
  const region = runtime.content.regions.find(entry => entry.id === 'original-dungeon')
  assert.equal(region.material({ depth: 1 }), 'original.sewers')
  assert.equal(region.material({ depth: 5 }), 'original.sewers')
  assert.equal(region.material({ depth: 6 }), 'original.prison')
  assert.equal(region.material({ depth: 10 }), 'original.prison')
  const frames = [0, 2, 6, 12, 16, 17, 32, 56, 57, 70, 96, 112, 113, 120, 121, 122, 144, 159, 192, 195, 208, 212, 224, 227]
  for (const id of ['original.sewers', 'original.prison']) {
    const material = runtime.content.materials[id]
    assert.ok(material, `缺少材质 ${id}`)
    for (const key of ['floor', 'wall', 'door', 'entrance', 'exit', 'grass', 'wornGrass', 'rubble', 'tallGrass', 'fence', 'ash', 'alchemy', 'waterSheet', 'waterShore']) {
      assert.ok(Object.hasOwn(material, key), `${id} 缺少槽位 ${key}`)
    }
    for (const [key, value] of Object.entries(material)) {
      for (const frame of frames) {
        const ref = typeof value === 'function' ? value({ frame, layer: 'ground', x: 0, y: 0 }) : value
        if (ref) checkRef(runtime.content, ref, `${id}.${key}@${frame}`)
      }
    }
  }
})

test('original 包不再引用自定义占位图，法杖、陷阱、状态和消耗品都使用图集帧', () => {
  const runtime = assemble()
  const content = runtime.content
  for (const id of ['original.wands', 'original.items', 'original.features', 'original.plants', 'original.buffs', 'core.tiles', 'original.prisonTiles']) {
    assert.ok(content.assets[id], `缺少资源 ${id}`)
  }
  assert.ok(!content.assets['original.garden'])
  const wands = Object.values(content.arcts).filter(arct =>
    arct.category === 'item' && (arct.kind.endsWith('-wand') || arct.kind === 'item.stun-staff'))
  const wandTextures = wands.map(arct => arct.display.texture({ item: { charges: 1 } }))
  assert.equal(new Set(wandTextures).size, wands.length)
  for (const ref of wandTextures) assert.ok(ref.startsWith('original.wands#'))
  for (const kind of ['trap.venom-pouch', 'trap.arrow', 'trap.thunder', 'trap.teleporting', 'trap.ooze']) {
    assert.match(content.arcts[kind].display.texture, /^original\.features#/)
  }
  for (const kind of ['status.poison', 'status.stun', 'status.slow', 'status.ward', 'status.blind', 'status.hunger']) {
    assert.match(content.arcts[kind].display.texture, /^original\.buffs#/)
  }
  for (const kind of ['item.potion', 'item.ration', 'item.bomb', 'item.stun-stone', 'item.scroll-upgrade', 'item.ring-might', 'item.berries']) {
    assert.match(content.arcts[kind].display.texture, /^original\.items#/)
  }
})
