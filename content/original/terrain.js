// original 包的地形：高草、木栅、灰地、炼金台。
// frame 是浏览器图集帧号（web/render/art.js 的 FRAME），节点 / 无头局忽略它。
import { defineTerrain } from '../../engine/api/content.js'

export const ORIGINAL_TERRAIN = {
  TALL_GRASS: defineTerrain('TALL_GRASS', {
    passable: true,
    los: true,
    flamable: true,
    trample: 'WORN_GRASS',
    visual: { glyph: '"', uni: '❦', color: '#5a8f4a', bg: '#0a0e12', material: 'tallGrass', frame: 66 }
  }),

  FENCE: defineTerrain('FENCE', {
    solid: true,
    flamable: true,
    visual: { glyph: '#', uni: '╫', color: '#9a7a4a', bg: '#151a20', material: 'fence', frame: 121 }
  }),

  ASH: defineTerrain('ASH', {
    passable: true,
    visual: { glyph: ';', uni: '░', color: '#8a8a80', bg: '#101418', material: 'ash', frame: 70 }
  }),

  ALCHEMY: defineTerrain('ALCHEMY', {
    solid: true,
    visual: { glyph: '&', uni: '⚗', color: '#8ad0c0', bg: '#101418', material: 'alchemy', frame: 64 }
  })
}
