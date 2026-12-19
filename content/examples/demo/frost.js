// 只调整外观：不读写游戏随机流，也不依赖原版的任何资源命名。
const light = { variants: ['demo.tiles#slate', 'demo.tiles#crack'], weights: [9, 1] }
const deep = { ...light, weights: [6, 4] }
const floor = ({ world }) => world?.depth >= 3 ? deep : light

export const frostAssets = {
  tiles: {
    type: 'atlas', src: new URL('./tiles.svg', import.meta.url).href,
    frameWidth: 16, frameHeight: 16, frames: { slate: 0, crack: 1, crystal: 2 }
  }
}

export const frostPatches = {
  'core.tiles#floor': floor, 'core.tiles#6': floor, 'core.tiles#12': floor,
  'core.items#stone': 'demo.tiles#crystal'
}
