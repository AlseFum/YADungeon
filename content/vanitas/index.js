import { declareUsage, definePack } from '../../engine/api/content.js'
import { alchemy, recipes } from './alchemy.js'
import { assets, materials } from './assets.js'
import { assist, configure, rememberTarget } from './auto.js'
import { lastDepth } from './cards.js'
import { combatListeners } from './combat.js'
import { makeRegions } from './dungeon.js'
import { declareFoes, foeListeners } from './foes.js'
import { dropSpoils, harvest } from './harvest.js'
import { declareItems } from './items.js'
import { achievements, declareTraveler, endings, journey, journeyListeners } from './journey.js'
import { ui } from './ui.js'
import { visits } from './visits.js'
import { vitalityListeners } from './vitality.js'

const options = {
  keepsake: {
    type: 'choice', label: '行李中多了一件东西', default: 'coat', ui: { slot: 'newRun.hero', component: 'cards', summary: true },
    choices: [
      { id: 'coat', label: '旅人 · 旧外套', description: '出发时穿着外套，物理减伤 1。' },
      { id: 'lamp', label: '旅人 · 旧提灯', description: '出发时带着提灯，视野扩大 2 格。' },
      { id: 'kit', label: '旅人 · 小药箱', description: '多带一只空瓶、一片骨和一份肉。' }
    ]
  },
  pace: {
    type: 'number', min: 0.5, max: 2, default: 1, label: 'VP 自然消耗倍率',
    description: '只影响经过时间的消耗，不改变敌人的招式或食物效果。', ui: { slot: 'newRun.rules' }
  }
}

function mergeListeners(...tables) {
  const listeners = {}
  for (const table of tables) for (const [event, entries] of Object.entries(table)) {
    const list = listeners[event] ??= []
    list.push(...[entries].flat())
  }
  return listeners
}

export const vanitas = definePack({
  id: 'vanitas', label: 'Vanitas · 末班车', requires: ['core'], conflicts: ['original', 'demo', 'tides'],
  description: '独立的十一层冒险。以食物维持 V Stage，收集二十二张塔罗牌的信物，在废墟中赶上末班车。请只搭配地牢核心。',
  load({ arcts }) {
    declareTraveler(arcts)
    declareItems(arcts)
    declareFoes(arcts)
    return {
      config: { maxDepth: lastDepth }, options, ui, assets, materials, assetPatches: { 'core.hero': 'vanitas.traveler' },
      regions: makeRegions(arcts), systems: [journey, harvest, alchemy, visits, assist],
      commands: {
        vAssist: configure,
        vAutoNote: (runtime, { reason }) => { runtime.log(`自动探索暂停：${reason}。`) }
      },
      facets: [declareUsage('food', 'eat')], recipes, achievements, endings,
      listeners: mergeListeners(journeyListeners, vitalityListeners, combatListeners, foeListeners, {
        'char:killed': dropSpoils, 'action:before': rememberTarget
      })
    }
  }
})
