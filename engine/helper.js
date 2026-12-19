/*
  engine 的调试 / 测试观察工具（不参与规则）。

  只读 world，不改状态：
    cellInfo(world, pos) -> { pos, x, y, tile, entity, heap, plant, ground } | null
    mapText(world, view?) -> string        把指定矩形渲染成 ASCII
    printMap(world, view?) -> string       同上，并 console.log
    entitiesText(world) -> string          有 pos 的实体，按格号排序
    printEntities(world) -> string         同上，并 console.log

  view 默认整张地图：
    { x?, y?, w?, h?, fog?, axes? }
      x / y     左上角格子坐标，缺省 0
      w / h     宽高，缺省铺到地图边界；超出边界自动裁剪
      fog       true 时只显示当前可见格，已探索格显示记忆地形
      axes      是否打印坐标轴，默认 true

  类型：
    MapView = { x?: number, y?: number, w?: number, h?: number, fog?: boolean, axes?: boolean }
    CellInfo = { pos: Pos, x: number, y: number, tile: number,
                 entity: Entity | null, heap: Entity | null,
                 plant: Entity | null, ground: Entity | null }
*/

import { TILE_VISUAL } from './world/map/terrain.js'
import { idx, xOf, yOf, inCells } from './world/map/index.js'
import { $id } from './world/ref.js'

// 文本地图统一用 ASCII 字形，不依赖终端列宽或全角字符。
const glyphOf = (value) => value?.display?.glyph ?? value?.glyph ?? '?'
const tileGlyph = (tile) => TILE_VISUAL[tile]?.glyph ?? '?'

const colorOf = (value) => value?.display?.color ?? value?.color ?? null
const bgOf = (value) => value?.display?.bg ?? value?.bg ?? null
const glyphAndColor = (value, ch) => ({ ch, color: colorOf(value), bg: bgOf(value), dim: false })

// 该格存量最大的 blob 实例（场叠场时只取最浓的那团），没有就 null。
const topBlob = (world, pos) => {
  const blobs = world?.curLevel?.blobs?.[pos]
  if (!blobs) return null
  let best = null
  let bestAmount = -1
  for (const [id, amount] of Object.entries(blobs)) {
    if (amount > bestAmount) {
      bestAmount = amount
      best = world.entities?.[id] ?? null
    }
  }
  return best
}

// 单格：字符 + 颜色，颜色跟着「谁画了这个字符」走；fog 时退到记忆地形并压暗。
// 返回 { ch, color, bg, dim }，color / bg 是 '#rrggbb' 或 null。
function cellAt(world, pos, fog) {
  const map = world.curLevel
  const tile = map.grid[pos]
  const visual = TILE_VISUAL[tile]
  const tileCell = () => ({ ch: tileGlyph(tile), color: visual?.color ?? null, bg: visual?.bg ?? null, dim: false })

  if (fog && !map.visible?.[pos]) {
    if (!map.visited?.[pos]) return { ch: ' ', color: null, bg: null, dim: true }
    const known = TILE_VISUAL[map.knownTiles?.[pos] ?? tile]
    return { ch: tileGlyph(map.knownTiles?.[pos] ?? tile), color: known?.color ?? null, bg: known?.bg ?? null, dim: true }
  }

  const entity = $id(world, map.entities?.[pos])
  if (entity) {
    if (entity.id === world.heroId) return { ch: '@', color: colorOf(entity) ?? '#f0f0f0', bg: bgOf(entity), dim: false }
    return glyphAndColor(entity, glyphOf(entity))
  }
  const plant = $id(world, map.plants?.[pos])
  if (plant) return glyphAndColor(plant, glyphOf(plant))
  const heap = $id(world, map.heaps?.[pos])
  if (heap) return glyphAndColor(heap, glyphOf(heap))
  const ground = $id(world, map.ground?.[pos])
  if (ground) return glyphAndColor(ground, glyphOf(ground))
  // blob：铺在地形上的「场」。同一格可能叠多个，画存量最大的那个。
  const blob = topBlob(world, pos)
  if (blob) return glyphAndColor(blob, glyphOf(blob))
  return tileCell()
}

// 单格字符：与 cellAt 的字符保持一致。
const glyphAt = (world, pos, fog) => cellAt(world, pos, fog).ch

// cellInfo(world: World, pos: Pos): CellInfo | null
export function cellInfo(world, pos) {
  const map = world?.curLevel
  if (!map || !inCells(map, pos)) return null
  return {
    pos,
    x: xOf(map, pos),
    y: yOf(map, pos),
    tile: map.grid[pos],
    entity: $id(world, map.entities?.[pos]),
    heap: $id(world, map.heaps?.[pos]),
    plant: $id(world, map.plants?.[pos]),
    ground: $id(world, map.ground?.[pos]),
    blob: topBlob(world, pos)
  }
}

// mapText(world: World, view?: MapView): string
export function mapText(world, { x = 0, y = 0, w = null, h = null, fog = false, axes = true } = {}) {
  const map = world?.curLevel
  if (!map) return ''
  const left = Math.max(0, Math.trunc(x))
  const top = Math.max(0, Math.trunc(y))
  const right = Math.min(map.width, left + (w == null ? map.width : Math.max(0, Math.trunc(w))))
  const bottom = Math.min(map.height, top + (h == null ? map.height : Math.max(0, Math.trunc(h))))
  if (right <= left || bottom <= top) return ''

  const digits = String(Math.max(0, bottom - 1)).length
  const lines = []
  if (axes) {
    const head = Array.from({ length: right - left }, (_, i) => String((left + i) % 10)).join('')
    lines.push(' '.repeat(digits + 1) + head)
  }
  for (let yy = top; yy < bottom; yy++) {
    let line = ''
    for (let xx = left; xx < right; xx++) {
      line += glyphAt(world, idx(map, xx, yy), fog)
    }
    lines.push((axes ? String(yy).padStart(digits) + ' ' : '') + line)
  }
  return lines.join('\n')
}

// printMap(world: World, view?: MapView): string
export function printMap(world, view) {
  const text = mapText(world, view)
  console.log(text)
  return text
}

// entitiesText(world: World): string
export function entitiesText(world) {
  const map = world?.curLevel
  if (!map) return ''
  const rows = Object.values(world.entities ?? {})
    .filter((entity) => Number.isInteger(entity.pos) && inCells(map, entity.pos))
    .sort((a, b) => a.pos - b.pos)
  return rows.map((entity) => {
    const mark = entity.id === world.heroId ? '*' : ' '
    const hp = Number.isFinite(entity.hp) ? ` hp=${entity.hp}/${entity.maxHp ?? '?'}` : ''
    return `${mark}${String(entity.pos).padStart(4)} ${entity.kind.padEnd(16)}${hp}`
  }).join('\n')
}

// printEntities(world: World): string
export function printEntities(world) {
  const text = entitiesText(world)
  console.log(text)
  return text
}
