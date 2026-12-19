// 只提供资源描述。图集和动画帧表由浏览器读取，生成地图时无需图片。
const sprite = (name, image = name) => ({
  type: 'sprite', src: `/assets/sprites/${image}.png`, film: `/assets/sprites/${name}.json`
})
const chrome = (name, border) => ({
  type: 'ninepatch', src: `/assets/interfaces/derived/${name}.png`, border, scale: 2
})

export const assets = {
  water: { type: 'image', src: '/assets/environment/water0.png' },
  tiles: {
    type: 'atlas', src: '/assets/environment/tiles_sewers.png', frameWidth: 16, frameHeight: 16,
    frames: { floor: 0, flagstone: 1, grass: 2, worn: 2, rubble: 70, fence: 121, alchemy: 64, entrance: 16, exit: 17, tallGrass: 66 }
  },
  items: {
    type: 'atlas', src: '/assets/sprites/items.png', frameWidth: 16, frameHeight: 16,
    frames: { sword: 104, armor: 177, potion: 353, ration: 437, bomb: 80, gold: 18, staff: 208, spent: 65, stone: 342, chest: 36, open: 36 }
  },
  effects: { type: 'atlas', src: new URL('./effects.svg', import.meta.url).href, frameWidth: 16, frameHeight: 16, frames: { spike: 0, poison: 1, stun: 2 } },
  hero: { ...sprite('hero', 'rogue'), row: 0 },
  rat: sprite('rat'), slime: sprite('slime'), snake: sprite('snake'),
  wraith: sprite('wraith'), brute: sprite('brute'), shaman: sprite('shaman'),
  window: chrome('window', 6), button: chrome('button-grey', 2), primary: chrome('button-red', 2),
  title: { type: 'image', src: '/assets/interfaces/ya-dungeon.svg' }
}

// 保留墙体、门和地板的拼接帧，由区域选择图集。
export const materials = { sewers: {} }
