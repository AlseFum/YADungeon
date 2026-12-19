// decorate 表共用件：地形码解析。
import { T, TILE_PROPS } from '../../terrain.js'
import { isString } from '../../../../../lib/type.js'

/* 类型：
  tileCode(tile: string | number): number —— 地形名或地形码，非法时抛错
*/

// tileCode(tile: string | number): number
export function tileCode(tile) {
  const code = isString(tile) ? T[tile] : tile
  if (!Number.isInteger(code) || !TILE_PROPS[code]) throw Error(`未知地形：${tile}`)
  return code
}
