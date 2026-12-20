// 地图渲染：整层俯视，按可见性压暗；不依赖 Vue。
import { T, TILE_VISUAL, idx, xOf, yOf } from '../session/engine.js'
import { buildLayers, gridSignature, MATERIAL_KEY } from './layers.js'
import { drawGroundFire, drawParticles } from './animation.js'

const OVERLAY_TILES = new Set([T.SAND, T.ICE, T.LAVA])
const BLOB_COLOR = {
  'blob.miasma': 'rgba(154, 205, 106, .30)',
  'blob.spring': 'rgba(106, 200, 232, .30)'
}

const layerCache = new WeakMap()

// 图层缓存：栅格原地改了（开门、踩草）就按指纹重建，否则一直用旧贴图。
function layersFor(map, tiles) {
  const sig = gridSignature(tiles)
  const cached = layerCache.get(map)
  if (cached && cached.sig === sig) return cached.layers
  const layers = buildLayers(tiles, map.width, map.height)
  layerCache.set(map, { sig, layers })
  return layers
}

export const MIN_ZOOM = 1
export const MAX_ZOOM = 8

function clampZoom(value) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value))
}

// 短边约 11 格，大屏限制单格尺寸，避免把周围环境放得太大。
export function entryZoom(canvas, world) {
  const { w, h, cell } = layoutOf(canvas, world)
  if (!cell) return MIN_ZOOM
  const height = h - Math.min(118, h * 0.14) - Math.min(196, h * 0.24)
  return clampZoom(Math.max(1.25, Math.min(48, Math.min(w, height) / 11) / cell))
}

export function layoutOf(canvas, world, opts = {}) {
  const rect = canvas.getBoundingClientRect()
  const w = Math.max(1, rect.width)
  const h = Math.max(1, rect.height)
  const map = world?.curLevel
  if (!map) return { w, h, cell: 0, ox: 0, oy: 0, mw: 0, mh: 0, rect }
  const top = opts.top ?? Math.min(118, h * 0.14)
  const bottom = opts.bottom ?? Math.min(196, h * 0.24)
  const side = opts.side ?? (w < 640 ? 10 : 28)
  const availW = Math.max(40, w - side * 2)
  const availH = Math.max(40, h - top - bottom)
  const zoom = clampZoom(Number.isFinite(opts.zoom) ? opts.zoom : MIN_ZOOM)
  const baseCell = Math.max(5, Math.floor(Math.min(availW / map.width, availH / map.height)))
  const cell = zoom === MIN_ZOOM ? baseCell : Math.max(5, Math.round(baseCell * zoom))
  const mw = cell * map.width
  const mh = cell * map.height

  // 1× 保持原来的居中适配；放大后以地图坐标 (cx, cy) 为视野中心，并夹住地图边缘。
  if (zoom === MIN_ZOOM) {
    return {
      w,
      h,
      rect,
      cell,
      mw,
      mh,
      ox: Math.round((w - mw) / 2),
      oy: Math.round(top + (availH - mh) / 2)
    }
  }

  const cx = Number.isFinite(opts.cx) ? opts.cx : map.width / 2
  const cy = Number.isFinite(opts.cy) ? opts.cy : map.height / 2
  let ox = Math.round(w / 2 - cx * cell)
  let oy = Math.round(top + availH / 2 - cy * cell)
  // 游戏镜头自行约束中心点，允许边缘出生时地图外留白。
  if (opts.freeCenter) return { w, h, rect, cell, mw, mh, ox, oy }
  ox = mw <= w ? Math.round((w - mw) / 2) : Math.min(0, Math.max(w - mw, ox))
  oy = mh <= availH ? Math.round(top + (availH - mh) / 2) : Math.min(top, Math.max(top + availH - mh, oy))

  return { w, h, rect, cell, mw, mh, ox, oy }
}

export function posAt(clientX, clientY, layout, world) {
  const map = world?.curLevel
  if (!map || !layout.cell) return null
  const x = Math.floor((clientX - layout.rect.left - layout.ox) / layout.cell)
  const y = Math.floor((clientY - layout.rect.top - layout.oy) / layout.cell)
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return null
  return idx(map, x, y)
}

// 内容函数每次绘制只求值一次。异常只影响当前格，不打断整帧。
function textureFrame(manager, texture, info, elapsed) {
  if (!manager) return null
  try {
    const ref = typeof texture === 'function' ? texture(info) : texture
    if (!ref) return null
    if (info.anim && !(typeof ref === 'string' && ref.includes('#'))) {
      return manager.animation(ref, info.anim, elapsed, info)
    }
    return manager.frame(ref, info)
  } catch {
    return null
  }
}

function drawFrame(ctx, rect, px, py, w, h) {
  ctx.drawImage(rect.image, rect.sx, rect.sy, rect.sw, rect.sh, px, py, w, h)
}

function drawItemGlyph(ctx, item, cx, cy, cell) {
  const glyph = item?.display?.glyph ?? '?'
  const color = item?.display?.color ?? '#d8cba0'
  ctx.save()
  ctx.font = `${Math.max(9, Math.round(cell * 0.72))}px "Fusion Pixel", monospace`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = 'rgba(0,0,0,.65)'
  ctx.fillText(glyph, cx + 1, cy + 1)
  ctx.fillStyle = color
  ctx.fillText(glyph, cx, cy)
  ctx.restore()
}

function drawItem(ctx, manager, info, px, py, cell) {
  const item = info.item
  if (!item) return
  const rect = textureFrame(manager, item.display?.texture, info)
  if (!rect) {
    drawItemGlyph(ctx, item, px + cell / 2, py + cell * 0.58, cell)
    return
  }
  const size = Math.max(7, Math.round(cell * 0.62))
  drawFrame(ctx, rect, px + (cell - size) / 2, py + cell - size - cell * 0.16, size, size)
}

function drawGlyph(ctx, entity, px, py, cell) {
  const glyph = entity?.display?.unicode ?? entity?.display?.glyph ?? '?'
  const color = entity?.display?.color ?? '#c9bdaa'
  ctx.save()
  ctx.font = `${Math.max(10, Math.round(cell * 0.78))}px "Fusion Pixel", "Noto Sans SC", monospace`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = 'rgba(0,0,0,.7)'
  ctx.fillText(glyph, px + cell / 2 + 1, py + cell * 0.56 + 1)
  ctx.fillStyle = color
  ctx.fillText(glyph, px + cell / 2, py + cell * 0.56)
  ctx.restore()
}

function drawSprite(ctx, manager, info, elapsed, px, py, cell, facing = 1) {
  const rect = textureFrame(manager, info.entity.display?.texture, info, elapsed)
  if (!rect) return false
  const s = cell / 16
  const w = rect.sw * s
  const h = rect.sh * s
  const dx = px + (cell - w) / 2
  const dy = py + cell - h - cell * (6 / 16)
  if (facing < 0) {
    // 以精灵自身包围盒为轴镜像，避免翻转时整体横移一格。
    ctx.save()
    ctx.translate(dx + w, dy)
    ctx.scale(-1, 1)
    drawFrame(ctx, rect, 0, 0, w, h)
    ctx.restore()
  } else {
    drawFrame(ctx, rect, dx, dy, w, h)
  }
  return true
}

export function drawBoard(canvas, manager, world, opts = {}) {
  const map = world?.curLevel
  if (!map) return
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const layout = layoutOf(canvas, world, opts)
  const { w, h, cell, ox, oy, mw, mh } = layout
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.imageSmoothingEnabled = false

  // 背景：深色地牢 + 四周压暗
  ctx.fillStyle = '#060b09'
  ctx.fillRect(0, 0, w, h)
  const bg = ctx.createRadialGradient(w / 2, h * 0.46, 40, w / 2, h * 0.46, Math.max(w, h) * 0.78)
  bg.addColorStop(0, 'rgba(24, 44, 37, .55)')
  bg.addColorStop(0.55, 'rgba(10, 19, 16, .35)')
  bg.addColorStop(1, 'rgba(2, 5, 4, .92)')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)

  if (cell < 5) return
  const clock = opts.clock ?? performance.now()
  // 未显式传入时按“有动画”处理，避免外部调用画出僵住的精灵。
  const motion = opts.motion !== false
  const visible = map.visible ?? []
  const visited = map.visited ?? []
  const mapped = map.mapped ?? []
  // 视野外只画最后见过的地形，避免怪物踩草或开门时提前改变探索记忆。
  const grid = map.grid ?? []
  const tiles = map.knownTiles
    ? grid.map((tile, p) => visible[p] ? tile : (map.knownTiles[p] ?? tile))
    : grid

  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,.75)'
  ctx.shadowBlur = 28
  ctx.fillStyle = '#0a100d'
  ctx.fillRect(ox, oy, mw, mh)
  ctx.restore()

  const layers = layersFor(map, tiles)

  const at = (x, y) => y * map.width + x
  const isVisited = (x, y) => !!visited[at(x, y)]
  const isVisible = (x, y) => !!visible[at(x, y)]
  const isMapped = (x, y) => !!mapped[at(x, y)]
  const isKnown = (x, y) => isVisited(x, y) || isMapped(x, y)

  function context(layer, x, y, entity, item, anim, frame, tile = tiles[at(x, y)]) {
    return { world, map, entity, item, tile, x, y, layer, frame, clock, anim }
  }

  function materialRef(key, info) {
    try {
      return manager?.material?.(map.material ?? 'core.sewers', key, info) ?? null
    } catch {
      return null
    }
  }

  // 32×32 的水纹覆盖 2×2 格，按世界坐标取样，纹理循环时分两段画，岸线固定。
  let water
  function drawWater(info, px, py) {
    if (water === undefined) {
      const sheet = materialRef('waterSheet', info)
      water = textureFrame(manager, sheet ?? 'core.water', info)
    }
    if (!water) {
      ctx.fillStyle = '#356c70'
      ctx.fillRect(px, py, cell, cell)
    } else {
      const { image, sx, sy, sw, sh } = water
      const left = sx + (info.x % 2) * sw / 2
      const top = ((info.y % 2) * sh / 2 + (motion ? Math.floor(clock / 180) : 0)) % sh
      const rows = Math.min(sh / 2, sh - top)
      const split = Math.round(cell * rows * 2 / sh)
      ctx.drawImage(image, left, sy + top, sw / 2, rows, px, py, cell, split)
      if (split < cell) ctx.drawImage(image, left, sy, sw / 2, sh / 2 - rows, px, py + split, cell, cell - split)
    }
    const shoreRef = materialRef('waterShore', info) ?? `core.tiles#${info.frame}`
    const shore = textureFrame(manager, shoreRef, info)
    if (shore) drawFrame(ctx, shore, px, py, cell, cell)
  }

  function drawTile(g, layer) {
    const { x, y, frame, tile = tiles[at(x, y)] } = g
    const visual = TILE_VISUAL[tile]
    const info = context(layer, x, y, null, null, null, frame, tile)
    const key = visual?.material ?? MATERIAL_KEY[tile] ?? 'floor'
    const px = ox + x * cell
    const py = oy + y * cell
    if (tile === T.WATER && layer === 'ground' && visual?.texture == null) {
      // `water` 材质仍是整格覆盖；水域底色和岸线分别由 waterSheet / waterShore 指定。
      const override = materialRef('water', info)
      if (override == null) {
        drawWater(info, px, py)
        return
      }
      const rect = textureFrame(manager, override, info)
      if (rect) {
        drawFrame(ctx, rect, px, py, cell, cell)
        return
      }
    }
    let ref = visual?.texture
    if (ref == null) {
      ref = materialRef(key, info)
      if (ref == null && tile !== T.WATER) ref = `core.tiles#${frame}`
    }
    // 先解析地形选择器，绘制和草叶判断共用同一次求值。
    if (typeof ref === 'function') {
      try {
        ref = ref(info)
      } catch {
        ref = null
      }
    }
    const rect = textureFrame(manager, ref, info)
    if (rect) {
      drawFrame(ctx, rect, px, py, cell, cell)
      if (tile === T.WORN_GRASS && layer === 'ground' && visual?.texture == null &&
          typeof ref === 'string' && ref.endsWith(`#${frame}`)) {
        // 在 16 像素网格上画横倒的叶片。朝向由坐标决定，重绘时保持不变。
        const unit = cell / 16
        const flip = (x + y * 3) % 2
        const blade = (u, v, length) => {
          const left = px + (flip ? 16 - u - length : u) * unit
          ctx.fillRect(left, py + v * unit, length * unit, unit)
        }
        ctx.fillStyle = '#254321'
        blade(2, 6, 6)
        blade(7, 9, 7)
        blade(3, 12, 6)
        ctx.fillStyle = '#518237'
        blade(2, 5, 4)
        blade(5, 6, 4)
        blade(6, 9, 5)
        blade(10, 8, 4)
        blade(3, 11, 5)
        ctx.fillStyle = '#88ac4d'
        blade(6, 5, 3)
        blade(11, 7, 2)
        blade(7, 10, 3)
      }
    }
    else if (tile === T.WATER && layer === 'ground') drawWater(info, px, py)
    else if (layer !== 'overhang') drawGlyph(ctx, { display: visual }, px, py, cell)
  }

  // 地面：未探索格不画
  for (const g of layers.ground) {
    if (!isKnown(g.x, g.y)) continue
    drawTile(g, 'ground')
  }
  // 液体 / 特殊地形叠色
  for (let y = 0; y < map.height; y += 1) {
    for (let x = 0; x < map.width; x += 1) {
      const tile = tiles[at(x, y)]
      if (!OVERLAY_TILES.has(tile) || !isKnown(x, y)) continue
      const color = TILE_VISUAL[tile]?.color ?? '#4a8'
      ctx.globalAlpha = tile === T.LAVA ? 0.4 : 0.28
      ctx.fillStyle = color
      ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell)
      ctx.globalAlpha = 1
    }
  }
  // 地面标记：内容注册的地形可以带一个 mark 字形（炼金台这类没有专用图集的设施）。
  // 只画已经看过的格子，和地面贴图同一套可见性。
  for (let y = 0; y < map.height; y += 1) {
    for (let x = 0; x < map.width; x += 1) {
      const mark = TILE_VISUAL[tiles[at(x, y)]]?.mark
      if (!mark || !isKnown(x, y)) continue
      const px = ox + x * cell
      const py = oy + y * cell
      ctx.save()
      ctx.font = `${Math.max(9, Math.round(cell * 0.72))}px "Fusion Pixel", "Noto Sans SC", monospace`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = 'rgba(0,0,0,.65)'
      ctx.fillText(mark, px + cell / 2 + 1, py + cell * 0.6 + 1)
      ctx.fillStyle = TILE_VISUAL[tiles[at(x, y)]]?.color ?? '#d8cba0'
      ctx.fillText(mark, px + cell / 2, py + cell * 0.6)
      ctx.restore()
    }
  }

  // 墙体：只在真正见过（已探索或当前可见）的格子上画；未知区域连墙也不能透露。
  for (const g of layers.walls) {
    if (!isKnown(g.x, g.y)) continue
    drawTile(g, 'walls')
  }

  // 场（瘴气 / 火 / 泉）
  for (const [pos, cellMap] of Object.entries(map.blobs ?? {})) {
    const x = xOf(map, Number(pos))
    const y = yOf(map, Number(pos))
    if (!isVisible(x, y)) continue
    for (const id of Object.keys(cellMap)) {
      const blob = world.entities?.[id]
      const info = context('blob', x, y, blob)
      const rect = textureFrame(manager, blob?.display?.texture, info)
      if (rect) {
        drawFrame(ctx, rect, ox + x * cell, oy + y * cell, cell, cell)
        continue
      }
      if (blob?.kind === 'blob.fire' || blob?.kind === 'blob.wildfire') {
        if (cellMap[id] > 0) drawGroundFire(ctx, Number(pos), ox + x * cell, oy + y * cell, cell, motion ? clock : 315)
        continue
      }
      const color = BLOB_COLOR[blob?.kind] ?? 'rgba(200,200,200,.18)'
      ctx.fillStyle = color
      ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell)
    }
  }

  // 地面物品 / 箱子
  for (const [pos, item] of Object.entries(map.ground ?? {})) {
    const x = xOf(map, Number(pos))
    const y = yOf(map, Number(pos))
    if (!isVisible(x, y)) continue
    const info = context(item?.trap ? 'trap' : 'item', x, y, item, item)
    drawItem(ctx, manager, info, ox + x * cell, oy + y * cell, cell)
  }
  for (const [pos, heap] of Object.entries(map.heaps ?? {})) {
    const x = xOf(map, Number(pos))
    const y = yOf(map, Number(pos))
    if (!isVisible(x, y) && !(isVisited(x, y) && heap.occupies && heap.display?.texture)) continue
    const px = ox + x * cell
    const py = oy + y * cell
    const item = world.items?.[heap.items?.[0]]
    const rect = textureFrame(manager, heap.display?.texture, context('heap', x, y, heap, item))
    if (rect) {
      drawFrame(ctx, rect, px, py, cell, cell)
    } else if (item && heap.display?.texture == null) {
      drawItem(ctx, manager, context('item', x, y, item, item), px, py, cell)
      ctx.fillStyle = '#d7b779'
      ctx.fillRect(px + cell - Math.max(3, cell * 0.18), py + Math.max(2, cell * 0.12), Math.max(3, cell * 0.18), Math.max(3, cell * 0.18))
    } else {
      drawGlyph(ctx, heap.display ? heap : { display: { glyph: '▣', color: '#b99a54' } }, px, py, cell)
    }
  }
  for (const [pos, plant] of Object.entries(map.plants ?? {})) {
    const x = xOf(map, Number(pos))
    const y = yOf(map, Number(pos))
    if (!isVisible(x, y)) continue
    const rect = textureFrame(manager, plant.display?.texture, context('plant', x, y, plant))
    const px = ox + x * cell
    const py = oy + y * cell
    if (rect) drawFrame(ctx, rect, px, py, cell, cell)
    else drawGlyph(ctx, plant, px, py, cell)
  }

  // 残影：死亡实体已经从 map.entities 里移除，但表现层还要把 die 播完。
  const anim = opts.anim
  const side = (id) => (opts.facing?.get?.(id) === -1 ? -1 : 1)
  for (const ghost of anim?.deadAt(clock) ?? []) {
    // 尸体在下一回合才真正移除；死亡后立刻交给残影，避免活实体和残影抢同一帧。
    const live = world.entities?.[ghost.id]
    if (live && !live.dead) continue
    const entity = live ?? world.runtime?.content?.arcts?.[ghost.kind] ?? ghost
    const px = ox + ghost.x * cell
    const py = oy + ghost.y * cell
    ctx.save()
    ctx.globalAlpha = Math.max(0, ghost.alpha ?? 1)
    const dying = ghost.anim === 'die'
    const info = context('ghost', ghost.x, ghost.y, entity, null, dying ? 'die' : 'idle')
    const elapsed = dying ? ghost.elapsed : clock + ghost.id * 170
    const ok = drawSprite(ctx, manager, info, elapsed, px, py, cell, side(ghost.id))
    // 没有精灵图的怪物沿用生前的字形；已被移除的才退回墓碑。
    if (!ok) drawGlyph(ctx, live ?? { display: { unicode: '†', color: '#8b9187' } }, px, py, cell)
    if (!dying && ghost.hit > 0) {
      ctx.strokeStyle = `rgba(255, 246, 218, ${0.75 * ghost.hit})`
      ctx.lineWidth = Math.max(1, cell * 0.06)
      ctx.strokeRect(px + cell * 0.16, py + cell * 0.2, cell * 0.68, cell * 0.62)
    }
    ctx.restore()
  }

  // 实体：先怪，后英雄；位置取表现层采样，命中判定仍用世界坐标。
  const hero = world.entities?.[world.heroId]
  for (const [pos, entity] of Object.entries(map.entities ?? {})) {
    if (map.heaps?.[pos] === entity) continue
    if (!entity || entity.dead || entity.id === world.heroId || entity.kind?.startsWith('status.')) continue
    const x = xOf(map, Number(pos))
    const y = yOf(map, Number(pos))
    if (!isVisible(x, y)) continue
    const pose = anim?.sample(entity.id, Number(pos), clock)
    const px = ox + (pose?.x ?? x) * cell
    const py = oy + (pose?.y ?? y) * cell
    const shown = pose && pose.anim !== 'idle' && pose.anim !== 'hit' ? pose.anim : 'idle'
    const t = shown === 'run' || shown === 'idle'
      ? (motion ? clock + entity.id * 170 : 0)
      : pose.elapsed
    ctx.save()
    if (pose?.alpha != null) ctx.globalAlpha = pose.alpha
    const info = context('entity', x, y, entity, null, shown)
    const ok = drawSprite(ctx, manager, info, t, px, py, cell, side(entity.id))
    if (!ok) drawGlyph(ctx, entity, px, py, cell)
    ctx.restore()
    if (pose?.hit > 0) {
      ctx.save()
      ctx.strokeStyle = `rgba(255, 246, 218, ${0.75 * pose.hit})`
      ctx.lineWidth = Math.max(1, cell * 0.06)
      ctx.strokeRect(px + cell * 0.16, py + cell * 0.2, cell * 0.68, cell * 0.62)
      ctx.restore()
    }
    if (entity.hp != null && entity.maxHp != null && entity.hp < entity.maxHp) {
      const bw = cell * 0.68
      ctx.fillStyle = 'rgba(0,0,0,.6)'
      ctx.fillRect(px + (cell - bw) / 2, py + cell - 2.5, bw, 2.5)
      ctx.fillStyle = '#c8553d'
      ctx.fillRect(px + (cell - bw) / 2, py + cell - 2.5, bw * (entity.hp / entity.maxHp), 2.5)
    }
  }
  if (hero && !hero.dead) {
    const pose = anim?.sample(hero.id, hero.pos, clock)
    const px = ox + (pose?.x ?? xOf(map, hero.pos)) * cell
    const py = oy + (pose?.y ?? yOf(map, hero.pos)) * cell
    const shown = pose && pose.anim !== 'idle' && pose.anim !== 'hit'
      ? pose.anim
      : (motion && opts.heroMoving ? 'run' : 'idle')
    const t = shown === 'run' || shown === 'idle'
      ? (motion ? clock : 0)
      : pose.elapsed
    ctx.save()
    if (pose?.alpha != null) ctx.globalAlpha = pose.alpha
    const info = context('hero', xOf(map, hero.pos), yOf(map, hero.pos), hero, null, shown)
    if (!drawSprite(ctx, manager, info, t, px, py, cell, side(hero.id))) drawGlyph(ctx, hero, px, py, cell)
    ctx.restore()
    if (pose?.hit > 0) {
      ctx.save()
      ctx.strokeStyle = `rgba(255, 120, 120, ${0.8 * pose.hit})`
      ctx.lineWidth = Math.max(1, cell * 0.07)
      ctx.strokeRect(px + cell * 0.14, py + cell * 0.18, cell * 0.72, cell * 0.66)
      ctx.restore()
    }
  }

  // 远程弹道：从施法者格飞向目标格，画在实体之上、悬垂物之下。
  if (anim) {
    for (const bolt of anim.boltsAt(clock)) {
      const t = Math.max(0, Math.min(1, bolt.age))
      const tail = Math.max(0, t - 0.32)
      const x1 = ox + (bolt.x1 + 0.5) * cell
      const y1 = oy + (bolt.y1 + 0.5) * cell
      const x2 = ox + (bolt.x2 + 0.5) * cell
      const y2 = oy + (bolt.y2 + 0.5) * cell
      const hx = x1 + (x2 - x1) * t
      const hy = y1 + (y2 - y1) * t
      const tx = x1 + (x2 - x1) * tail
      const ty = y1 + (y2 - y1) * tail
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.strokeStyle = bolt.color
      ctx.globalAlpha = 0.55
      ctx.lineWidth = Math.max(2, cell * 0.18)
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(tx, ty)
      ctx.lineTo(hx, hy)
      ctx.stroke()
      ctx.globalAlpha = 1
      ctx.strokeStyle = '#fff6d8'
      ctx.lineWidth = Math.max(1, cell * 0.07)
      ctx.beginPath()
      ctx.moveTo(tx, ty)
      ctx.lineTo(hx, hy)
      ctx.stroke()
      const s = Math.max(2, cell * 0.24)
      ctx.fillStyle = '#fffbe8'
      ctx.fillRect(hx - s / 2, hy - s / 2, s, s)
      ctx.restore()
    }
  }

  // 墙檐同理：它属于脚下这一格，未探索就不该出现。
  for (const g of layers.overhang) {
    if (!isKnown(g.x, g.y)) continue
    drawTile(g, 'overhang')
  }

  // 粒子与伤害飘字：在实体之上、压暗与 UI 之下。
  if (anim) {
    if (anim.particles?.length) drawParticles(ctx, anim.particles, cell, ox, oy)
    for (const float of anim.floatsAt(clock)) {
      const fx = ox + (xOf(map, float.cell) + 0.5) * cell
      const fy = oy + yOf(map, float.cell) * cell - float.age * cell * 1.4
      const alpha = 1 - float.age
      ctx.save()
      ctx.globalAlpha = alpha
      ctx.font = `bold ${Math.max(10, Math.round(cell * 0.62))}px "Fusion Pixel", monospace`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = 'rgba(0, 0, 0, .85)'
      ctx.fillText(float.text, fx + 1, fy + 1)
      ctx.fillStyle = float.color
      ctx.fillText(float.text, fx, fy)
      ctx.restore()
    }
  }

  // 英雄受击：屏幕边缘的暗红脉冲，比精灵白框更容易在混战中看到。
  const heroPose = hero ? anim?.sample(hero.id, hero.pos, clock) : null
  if (heroPose?.hit > 0) {
    const edge = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.62)
    edge.addColorStop(0, 'rgba(150, 24, 20, 0)')
    edge.addColorStop(1, `rgba(150, 24, 20, ${0.3 * heroPose.hit})`)
    ctx.fillStyle = edge
    ctx.fillRect(0, 0, w, h)
  }

  // 当前可见格不遮盖；探索记忆和仅由地图探明的地形分别着色。
  for (let y = 0; y < map.height; y += 1) {
    for (let x = 0; x < map.width; x += 1) {
      if (isVisible(x, y) || !isKnown(x, y)) continue
      ctx.fillStyle = isVisited(x, y) ? 'rgba(3, 7, 6, .62)' : 'rgba(8, 16, 24, .70)'
      ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell)
    }
  }

  // 英雄火把光
  if (hero && !hero.dead) {
    const hx = ox + (heroPose?.x ?? xOf(map, hero.pos)) * cell + cell / 2
    const hy = oy + (heroPose?.y ?? yOf(map, hero.pos)) * cell + cell / 2
    const flicker = motion ? 1 + Math.sin(clock / 260) * 0.04 : 1
    const glow = ctx.createRadialGradient(hx, hy, cell * 0.3, hx, hy, cell * 4.6 * flicker)
    glow.addColorStop(0, 'rgba(255, 196, 110, .18)')
    glow.addColorStop(0.45, 'rgba(255, 176, 92, .08)')
    glow.addColorStop(1, 'rgba(255, 160, 70, 0)')
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.fillStyle = glow
    ctx.fillRect(hx - cell * 5, hy - cell * 5, cell * 10, cell * 10)
    ctx.restore()
  }

  // 楼梯提示
  if (map.exit != null && visible[map.exit]) {
    const ex = ox + xOf(map, map.exit) * cell
    const ey = oy + yOf(map, map.exit) * cell
    const pulse = motion ? 0.45 + Math.sin(clock / 340) * 0.25 : 0.5
    ctx.strokeStyle = `rgba(215, 183, 121, ${pulse})`
    ctx.lineWidth = Math.max(1, cell * 0.08)
    ctx.strokeRect(ex + 1, ey + 1, cell - 2, cell - 2)
  }

  // 选格模式
  if (opts.selectMode) {
    ctx.save()
    ctx.strokeStyle = 'rgba(215,183,121,.55)'
    ctx.setLineDash([4, 4])
    ctx.strokeRect(ox + 0.5, oy + 0.5, mw - 1, mh - 1)
    ctx.setLineDash([])
    if (Number.isInteger(opts.hover)) {
      const hx = ox + xOf(map, opts.hover) * cell
      const hy = oy + yOf(map, opts.hover) * cell
      ctx.fillStyle = 'rgba(215,183,121,.24)'
      ctx.fillRect(hx, hy, cell, cell)
      ctx.strokeStyle = '#d7b779'
      ctx.strokeRect(hx + 0.5, hy + 0.5, cell - 1, cell - 1)
    }
    ctx.restore()
  } else if (Number.isInteger(opts.hover)) {
    const hx = ox + xOf(map, opts.hover) * cell
    const hy = oy + yOf(map, opts.hover) * cell
    ctx.strokeStyle = 'rgba(238,229,210,.22)'
    ctx.lineWidth = 1
    ctx.strokeRect(hx + 0.5, hy + 0.5, cell - 1, cell - 1)
  }

  // 网格
  if (opts.grid) {
    ctx.save()
    ctx.strokeStyle = 'rgba(215,183,121,.06)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let x = 0; x <= map.width; x += 1) {
      ctx.moveTo(ox + x * cell + 0.5, oy)
      ctx.lineTo(ox + x * cell + 0.5, oy + mh)
    }
    for (let y = 0; y <= map.height; y += 1) {
      ctx.moveTo(ox, oy + y * cell + 0.5)
      ctx.lineTo(ox + mw, oy + y * cell + 0.5)
    }
    ctx.stroke()
    ctx.restore()
  }
}
