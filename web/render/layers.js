// 地形图层拼装：地面 / 墙 / 墙檐（门与墙角的拼法沿用 Shattered 的规则）。
import { T, TILE_VISUAL } from '../session/engine.js'
import { FRAME } from './art.js'

// 只缓存拼接几何和来源地形，材质与动态贴图每次绘制时解析。
const TERRAIN_FRAME = {
  [T.ENTRANCE]: FRAME.ENTRANCE,
  [T.EXIT]: FRAME.EXIT,
  [T.GRASS]: FRAME.GRASS,
  [T.RUBBLE]: FRAME.RUBBLE,
  [T.WORN_GRASS]: FRAME.WORN_GRASS
}

export const MATERIAL_KEY = {
  [T.EMPTY]: 'floor', [T.WALL]: 'wall', [T.DOOR]: 'door', [T.OPEN_DOOR]: 'door',
  [T.ENTRANCE]: 'entrance', [T.EXIT]: 'exit', [T.GRASS]: 'grass', [T.WORN_GRASS]: 'wornGrass',
  [T.RUBBLE]: 'rubble', [T.WATER]: 'water', [T.LAVA]: 'lava', [T.SAND]: 'sand', [T.ICE]: 'ice'
}

function floorVariant(x, y) {
  const v = (x * 73 + y * 151 + x * y * 7) % 100
  if (v >= 95) return FRAME.FLOOR_ALT_2
  if (v >= 50) return FRAME.FLOOR_ALT_1
  return FRAME.FLOOR
}

// 栅格指纹：开门、踩草都是原地改一格，靠它判断图层缓存该不该重建。
export function gridSignature(tiles) {
  let sig = 0
  for (let i = 0; i < tiles.length; i += 1) sig = (sig * 31 + (tiles[i] | 0)) | 0
  return sig
}

export function buildLayers(tiles, w, h) {
  const tileAt = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? undefined : tiles[y * w + x])
  const isWall = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return true
    return tiles[y * w + x] === T.WALL
  }
  const isDoor = (x, y) => {
    const t = tileAt(x, y)
    return t === T.DOOR || t === T.OPEN_DOOR
  }

  const ground = []
  const walls = []
  const overhang = []

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const tile = tiles[y * w + x]
      if (tile === T.CHASM) continue

      if (tile === T.WALL) {
        if (isWall(x, y + 1)) {
          let f = FRAME.WALL_INTERNAL
          if (!isWall(x + 1, y)) f += 1
          if (!isWall(x + 1, y + 1)) f += 2
          if (!isWall(x - 1, y + 1)) f += 4
          if (!isWall(x - 1, y)) f += 8
          walls.push({ frame: f, x, y })
        } else {
          let f = isDoor(x, y + 1) ? FRAME.RAISED_WALL_DOOR : FRAME.RAISED_WALL
          if (!isWall(x + 1, y)) f += 1
          if (!isWall(x - 1, y)) f += 2
          ground.push({ frame: f, x, y })
          if (tileAt(x, y + 1) === T.DOOR) walls.push({ tile: T.DOOR, frame: FRAME.DOOR_SIDEWAYS, x, y })
        }
        continue
      }

      if (tile === T.WATER) {
        const mask = (tileAt(x, y - 1) !== T.WATER ? 1 : 0) |
          (tileAt(x + 1, y) !== T.WATER ? 2 : 0) |
          (tileAt(x, y + 1) !== T.WATER ? 4 : 0) |
          (tileAt(x - 1, y) !== T.WATER ? 8 : 0)
        ground.push({ frame: FRAME.WATER_EDGE + mask, x, y })
      } else if (tile === T.DOOR || tile === T.OPEN_DOOR) {
        const f = isWall(x, y - 1)
          ? FRAME.RAISED_DOOR_SIDEWAYS
          : tile === T.DOOR
            ? FRAME.RAISED_DOOR
            : FRAME.RAISED_DOOR_OPEN
        ground.push({ frame: f, x, y })
      } else {
        // 用材质槽绘制且带独立图集帧的内容地形（高草、木栅、炼金台等），先铺同坐标地板让透明处露出底纹。
        const visual = TILE_VISUAL[tile]
        if (visual?.material != null && visual.frame != null && visual.texture == null) {
          ground.push({ tile: T.EMPTY, frame: floorVariant(x, y), x, y })
        }
        const base = TERRAIN_FRAME[tile] ?? TILE_VISUAL[tile]?.frame ?? floorVariant(x, y)
        ground.push({ frame: base, x, y })
      }

      if (y + 1 < h && isWall(x, y + 1)) {
        let f = FRAME.WALL_OVERHANG
        if (tile === T.DOOR) f = FRAME.DOOR_SIDEWAYS_OVERHANG_CLOSED
        else if (tile === T.OPEN_DOOR) f = FRAME.DOOR_SIDEWAYS_OVERHANG
        if (!isWall(x + 1, y + 1)) f += 1
        if (!isWall(x - 1, y + 1)) f += 2
        overhang.push({ tile: isDoor(x, y) ? tile : T.WALL, frame: f, x, y })
      } else if (tileAt(x, y + 1) === T.DOOR) {
        overhang.push({ tile: T.DOOR, frame: FRAME.DOOR_OVERHANG, x, y })
      } else if (tileAt(x, y + 1) === T.OPEN_DOOR) {
        overhang.push({ tile: T.OPEN_DOOR, frame: FRAME.DOOR_OVERHANG_OPEN, x, y })
      }
    }
  }
  return { ground, walls, overhang }
}
