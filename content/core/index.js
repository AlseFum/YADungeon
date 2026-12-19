import { definePack } from '../../engine/api/content.js'
import { assets, materials } from './assets.js'
import { heroSpec } from './hero.js'
import { originalDefaults } from '../original/defaults.js'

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
