import { assetManager, game } from './game.js'

// 界面按当前世界版本重新解析函数引用，和地图使用同一张资源表。
export function textureStyle(ref, width, height, extra = {}) {
  void game.rev
  const manager = assetManager()
  if (!manager || !ref) return null
  const world = game.screen === 'game' ? game.world : null
  const rect = manager.frame(ref, { world, map: world?.curLevel, layer: 'ui', ...extra })
  if (!rect) return null
  const { image, sx, sy, sw, sh, id } = rect
  const asset = manager.get(id)
  const url = `url(${JSON.stringify(image.src)})`
  if (asset.type === 'ninepatch') {
    const { border = 0, scale = 1 } = asset
    const sides = typeof border === 'number' ? [border] : Array.isArray(border) ? border : [border.top, border.right, border.bottom, border.left]
    return { borderStyle: 'solid', borderColor: 'transparent', borderWidth: sides.map(n => `${n * scale}px`).join(' '), borderImage: `${url} ${sides.join(' ')} fill / 1 stretch` }
  }
  const w = width ?? (height == null ? sw : height * sw / sh)
  const h = height ?? w * sh / sw
  return {
    width: `${w}px`, height: `${h}px`, backgroundImage: url, backgroundRepeat: 'no-repeat',
    backgroundPosition: `${-sx * w / sw}px ${-sy * h / sh}px`,
    backgroundSize: `${image.width * w / sw}px ${image.height * h / sh}px`
  }
}
