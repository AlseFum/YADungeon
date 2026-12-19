// 地形码与属性表。每格只存一个码，属性由 TILE_PROPS[码] 查表得到。
// 布尔属性按字段存储，trample 指定踩踏后切换的地形名。

/* 类型：
  T: Readonly<Record<string, number>>
  TILE_PROPS: TileProps[]
  TileProps = { passable: boolean, los: boolean, solid: boolean, avoid: boolean,
            liquid: boolean, pit: boolean, flamable: boolean, secret: boolean, trample?: string }
  tilePropsAt(map: LevelMap, pos: Pos): TileProps
  passable(map: LevelMap, pos: Pos): boolean
  TILE_VISUAL: Readonly<Record<number, { glyph: string, uni: string, color: string, bg: string }>>
*/

// T: Readonly<Record<string, number>>
export const T = {
  CHASM: 0,
  EMPTY: 1,
  GRASS: 2,
  WALL: 3,
  DOOR: 4,
  OPEN_DOOR: 5,
  ENTRANCE: 6,
  EXIT: 7,
  WATER: 8,
  SAND: 9,
  RUBBLE: 10,
  ICE: 11,
  LAVA: 12,
  WORN_GRASS: 13
}

// base(): TileProps
const base = () => ({
  passable: false,
  los: false,
  solid: false,
  avoid: false,
  liquid: false,
  pit: false,
  flamable: false,
  secret: false
})

// TILE_PROPS: ReadonlyArray<TileProps>
export const TILE_PROPS = []
TILE_PROPS[T.CHASM] = { ...base(), avoid: true, pit: true }
TILE_PROPS[T.EMPTY] = { ...base(), passable: true }
// trample：走过这一格之后换成哪个地形名。移动层只认这个字段，不认识具体草种。
TILE_PROPS[T.GRASS] = { ...base(), passable: true, flamable: true, trample: 'WORN_GRASS' }
TILE_PROPS[T.WALL] = { ...base(), los: true, solid: true }
TILE_PROPS[T.DOOR] = { ...base(), passable: true, los: true, solid: true, flamable: true }
TILE_PROPS[T.OPEN_DOOR] = { ...base(), passable: true, flamable: true }
TILE_PROPS[T.ENTRANCE] = { ...base(), passable: true }
TILE_PROPS[T.EXIT] = { ...base(), passable: true }
TILE_PROPS[T.WATER] = { ...base(), passable: true, liquid: true }
TILE_PROPS[T.SAND] = { ...base(), passable: true }
TILE_PROPS[T.RUBBLE] = { ...base(), passable: true }
TILE_PROPS[T.ICE] = { ...base(), passable: true }
TILE_PROPS[T.LAVA] = { ...base(), los: true, liquid: true }
// 踩过的草：还是草，只是被踩平了——能走、能烧，其它行为与 GRASS 一致。
TILE_PROPS[T.WORN_GRASS] = { ...base(), passable: true, flamable: true }

// ---------------------------------------------------------------- 内容扩展
// 内容包可以注册自己的地形：码从现有最大值往后排，属性、名字、显示一起登记。
// 只登记一次：同名地形重复注册时直接返回已有码，打包 / 多次 assemble 都安全。
const BOOLEAN_PROP_KEYS = ['passable', 'los', 'solid', 'avoid', 'liquid', 'pit', 'flamable', 'secret']

// defineTerrain(name: string, spec?: TerrainSpec): number
// TerrainSpec = { passable?, los?, solid?, avoid?, liquid?, pit?, flamable?, secret?,
//                 trample?: string, visual?: { glyph, uni, color, bg, frame?, mark?, texture?, material? } }
export function defineTerrain(name, spec = {}) {
  if (typeof name !== 'string' || !name.trim() || name !== name.trim()) {
    throw new TypeError(`地形名必须是非空字符串：${name}`)
  }
  if (Object.hasOwn(T, name)) return T[name]
  if (spec.trample != null && typeof spec.trample !== 'string') {
    throw new TypeError(`${name}: trample 必须是地形名`)
  }
  const code = Object.keys(T).length
  T[name] = code
  const props = base()
  for (const key of BOOLEAN_PROP_KEYS) if (spec[key] != null) props[key] = !!spec[key]
  if (spec.trample != null) props.trample = spec.trample
  TILE_PROPS[code] = props
  TILE_NAME[code] = name
  const visual = spec.visual ?? {}
  TILE_VISUAL[code] = {
    glyph: visual.glyph ?? '?',
    uni: visual.uni ?? visual.glyph ?? '?',
    color: visual.color ?? '#cccccc',
    bg: visual.bg ?? '#0a0e12',
    ...(visual.texture == null ? {} : { texture: visual.texture }),
    ...(visual.material == null ? {} : { material: visual.material }),
    ...(visual.frame == null ? {} : { frame: visual.frame }),
    ...(visual.mark == null ? {} : { mark: visual.mark })
  }
  return code
}

// 反向表：地形码 -> 名字。给「地形 get / set」这类按名字读写的命令用。
// TILE_NAME: Readonly<Record<number, string>>
export const TILE_NAME = Object.fromEntries(Object.entries(T).map(([name, code]) => [code, name]))

// 名字或码 -> 码。写地图前统一走这里，未知地形直接抛错。
// tileCode(value: string | number): number
export function tileCode(value) {
  if (Number.isInteger(value)) return value
  const code = T[String(value).toUpperCase()]
  if (!Number.isInteger(code)) throw new Error(`未知地形：${value}（terrain list 看全部）`)
  return code
}

// tilePropsAt(map: LevelMap, pos: Pos): TileProps
export const tilePropsAt = (map, pos) => TILE_PROPS[map.grid[pos]] ?? TILE_PROPS[T.WALL]
// passable(map: LevelMap, pos: Pos): boolean
export const passable = (map, pos) => tilePropsAt(map, pos).passable && !map.heaps?.[pos]?.occupies

// 显示：ascii glyph（node TUI）与 unicode（web TUI）+ 前景/背景色
// TILE_VISUAL: Readonly<Record<number, { glyph: string, uni: string, color: string, bg: string }>>
export const TILE_VISUAL = {
  [T.CHASM]: { glyph: ' ', uni: ' ', color: '#1a1f26', bg: '#000000' },
  [T.EMPTY]: { glyph: '.', uni: '·', color: '#4a5560', bg: '#0a0e12' },
  [T.GRASS]: { glyph: '"', uni: '"', color: '#5a8f4a', bg: '#0a0e12' },
  [T.WALL]: { glyph: '#', uni: '█', color: '#7a828a', bg: '#151a20' },
  [T.DOOR]: { glyph: '+', uni: '╬', color: '#b98a3a', bg: '#0a0e12' },
  [T.OPEN_DOOR]: { glyph: '/', uni: '│', color: '#b98a3a', bg: '#0a0e12' },
  [T.ENTRANCE]: { glyph: '<', uni: '◄', color: '#39d98a', bg: '#0a0e12' },
  [T.EXIT]: { glyph: '>', uni: '►', color: '#39d98a', bg: '#0a0e12' },
  [T.WATER]: { glyph: '~', uni: '≈', color: '#3a6ea5', bg: '#08151f' },
  [T.SAND]: { glyph: ':', uni: '∴', color: '#c9b070', bg: '#141007' },
  [T.RUBBLE]: { glyph: '^', uni: '▒', color: '#7d8790', bg: '#101418' },
  [T.ICE]: { glyph: '*', uni: '❄', color: '#9fd8ef', bg: '#0b1620' },
  [T.LAVA]: { glyph: '~', uni: '≈', color: '#e0562a', bg: '#2a0f07' },
  [T.WORN_GRASS]: { glyph: ',', uni: ',', color: '#719943', bg: '#0a0e12' }
}
