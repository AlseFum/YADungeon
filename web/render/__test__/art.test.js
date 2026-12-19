import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FOES } from '../../../content/original/base-foes.js'
import { assets } from '../../../content/core/assets.js'
import { filmFromJson, frameAt } from '../art.js'

const ROOT = new URL('../../../public/', import.meta.url)

function sheet({ src, film }) {
  const png = readFileSync(new URL(src.slice(1), ROOT))
  const json = JSON.parse(readFileSync(new URL(film.slice(1), ROOT), 'utf8'))
  return { img: { width: png.readUInt32BE(16), height: png.readUInt32BE(20) }, json }
}

test('每只怪都有自己的项目图集', () => {
  for (const [kind, foe] of Object.entries(FOES)) {
    assert.match(foe.display.texture, /^core\./, `${kind} 没登记精灵`)
    const id = foe.display.texture.slice('core.'.length)
    assert.ok(assets[id]?.src, `${kind} 缺图集地址`)
    assert.ok(assets[id]?.film, `${kind} 缺帧表地址`)
  }
})

test('帧表里的帧号都落在自己的图集内', () => {
  for (const [name, spec] of Object.entries(assets)) {
    if (!spec.film) continue
    const { img, json } = sheet(spec)
    const [cw, ch] = json.cell
    const slots = Math.floor(img.width / cw) * Math.floor(img.height / ch)
    const film = filmFromJson(json, img, spec.row)
    for (const [anim, meta] of Object.entries(json.anims)) {
      if (meta.of) continue
      for (const id of meta.frames) assert.ok(id < slots, `${name}.${anim} 的 ${id} 号帧超出 ${slots} 格`)
    }
    for (const anim of ['idle', 'run', 'attack', 'die']) {
      const rect = frameAt(film, anim, 0)
      assert.ok(rect, `${name} 缺 ${anim}`)
      assert.ok(rect.sx + rect.sw <= img.width && rect.sy + rect.sh <= img.height, `${name}.${anim} 切到图外了`)
    }
  }
})
