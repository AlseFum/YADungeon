import { definePack, performIntent } from '../engine/api/content.js'
import { heroDefinition } from '../engine/arct/index.js'
import { originalDefaults } from './original/defaults.js'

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
  hero: { ...sprite('hero', 'rogue'), row: 0 },
  rat: sprite('rat'), slime: sprite('slime'), snake: sprite('snake'),
  wraith: sprite('wraith'), brute: sprite('brute'), shaman: sprite('shaman'),
  window: chrome('window', 6), button: chrome('button-grey', 2), primary: chrome('button-red', 2),
  title: { type: 'image', src: '/assets/interfaces/ya-dungeon.svg' }
}

// 保留墙体、门和地板的拼接帧，由区域选择图集。
export const materials = { sewers: {} }

const heroSpec = () => ({
  ...heroDefinition,
  display: { ...heroDefinition.display, texture: 'core.hero' },
  str: 12,
  traits: ['humanoid', 'fleshy', 'playable'],

  on_hurt(hero, world, { amount }) {
    world.runtime?.log?.(`你受到 ${amount} 点伤害`)
  },
  on_death(hero, world) {
    if (world.runtime?.endRun) world.runtime.endRun('core.death')
    else world.gameOver = true
    world.runtime?.log?.('你倒下了。')
  },

  chooseAction(hero) {
    const intent = hero.intent ?? null
    hero.intent = null
    return intent
  },

  performAction(hero, world, { action }) {
    return performIntent(world, hero, action)
  }
})

const endings = {
  death: {
    name: '葬身地牢', description: '你倒下了。', outcome: 'loss',
    collect: ({ world }) => ({ depth: world.depth, gold: world.gold }),
    ui: { stats: [{ key: 'depth', label: '所在层数' }, { key: 'gold', label: '金币' }] }
  }
}

export const core = definePack({
  id: 'core', label: '地牢核心', description: '基础英雄与显示资源。单独启用时提供一间空房。',
  load({ arcts, hasPack }) {
    arcts.declare('char', 'hero', heroSpec())
    // 沿用原版已有的 core.* 职业、成就和视图标识。
    if (hasPack?.('original')) return { assets, materials, endings, ...originalDefaults(arcts) }
    return {
      assets, materials, endings,
      config: { maxDepth: 1 },
      ui: {}, facets: [],
      regions: [{
        id: 'blank', material: 'core.sewers', weight: 1,
        size: { width: 15, height: 11 },
        steps: [{ room: 'standard', size: { w: 11, h: 7 } }, { layout: 'rooms' }]
      }]
    }
  }
})
