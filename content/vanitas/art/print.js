// 在项目根目录运行 node content/vanitas/art/print.js 重绘图集。仅使用 Node 内置模块。
import { writeFileSync } from 'node:fs'
import { crc32, deflateSync } from 'node:zlib'
import { arcana, sites, traveler } from './figures.js'
import { landscapes } from './landscapes.js'
import { things } from './things.js'

const word = n => Buffer.from([n >>> 24, n >>> 16, n >>> 8, n])
function chunk(name, data) {
  const body = Buffer.concat([Buffer.from(name), data])
  return Buffer.concat([word(data.length), body, word(crc32(body))])
}

// 单字节索引色；索引 0 透明，行首 0 表示无滤镜。
function png(frames, columns) {
  const w = frames[0][0].length, h = frames[0].length
  const width = columns * w, height = frames.length / columns * h
  const colors = new Map([[null, 0]])
  const pixels = Buffer.alloc((width + 1) * height)
  for (const [i, frame] of frames.entries()) {
    if (frame.length !== h) throw Error(`帧高错误：${i}`)
    for (const [y, line] of frame.entries()) {
      if (line.length !== w) throw Error(`帧宽错误：${i} 第 ${y} 行`)
      const at = (Math.floor(i / columns) * h + y) * (width + 1) + i % columns * w + 1
      for (const [x, color] of line.entries()) {
        if (!colors.has(color)) {
          if (!/^[\da-f]{6}$/i.test(color) || colors.size >= 256) throw Error(`颜色错误：${color}`)
          colors.set(color, colors.size)
        }
        pixels[at + x] = colors.get(color)
      }
    }
  }
  const palette = '000000' + Array.from(colors.keys()).join('')
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([word(width), word(height), Buffer.from([8, 3, 0, 0, 0])])),
    chunk('PLTE', Buffer.from(palette, 'hex')), chunk('tRNS', Buffer.from([0])),
    chunk('IDAT', deflateSync(pixels, { level: 9 })), chunk('IEND', Buffer.alloc(0))
  ])
}

for (const [name, frames, columns] of [
  ['arcana', arcana, 11], ['traveler', traveler, traveler.length], ['sites', sites, sites.length],
  ['things', things, 13],
  ...Object.entries(landscapes).map(([id, tiles]) => [id, tiles, 16])
]) {
  writeFileSync(new URL(`./${name}.png`, import.meta.url), png(frames, columns))
}
