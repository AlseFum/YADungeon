import { performIntent } from '../../engine/api/content.js'
import { heroDefinition } from '../../engine/arct/index.js'

export const heroSpec = () => ({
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
