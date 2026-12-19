import { declareUsage, give } from '../../engine/api/content.js'
import { achievements, achievementsView, runAchievementsView } from './base-achievements.js'
import { FOES as BASE_FOES } from './base-foes.js'
import { MORE_FOES } from './more-foes.js'
import { BOSSES } from './bosses.js'
import { shopkeeper } from './shop.js'
import { ITEMS } from './base-items.js'
import { HEAPS, PLANTS, STATUSES } from './base-props.js'
import { BLOBS } from './base-blobs.js'

// 开局携带：物品进背包，不自动装备，用不用、怎么用仍旧归玩家。
// 其它包想加东西，各自挂一条 run:beforeStart，不必知道 core 发了什么。
const STARTING = ['item.stun-staff', 'item.stun-stone']

// giveStarting(ctx): void —— ctx = { runtime, world, hero }，无英雄局 hero 为 null。
const giveStarting = ({ runtime, hero }) => {
  if (!hero) return
  const arcts = runtime.content?.arcts
  for (const kind of STARTING) {
    const arct = arcts?.[kind]
    if (arct) give(runtime.world, hero, arct)
    else runtime.log?.(`内容里没有 ${kind}：开局没发出来`)
  }
}

export function originalDefaults(arcts) {
  for (const [kind, spec] of Object.entries({ ...BASE_FOES, ...MORE_FOES, ...BOSSES })) {
    arcts.declare('char', kind, { originalAwareness: true, state: 'wandering', ...spec })
  }
  arcts.declare('char', 'npc.shopkeeper', shopkeeper)
  for (const [kind, spec] of Object.entries(ITEMS)) arcts.declare('item', kind, spec)
  for (const [kind, spec] of Object.entries(HEAPS)) arcts.declare('heap', kind, spec)
  for (const [kind, spec] of Object.entries(PLANTS)) arcts.declare('plant', kind, spec)
  for (const [kind, spec] of Object.entries(STATUSES)) arcts.declare('status', kind, spec)
  for (const [kind, spec] of Object.entries(BLOBS)) arcts.declare('blob', kind, spec)

  return {
    achievements,
    facets: [
      declareUsage('throwable', 'throw'),
      declareUsage('food', 'eat')
    ],
    options: {
      profession: {
        type: 'choice', label: '职业', default: 'adventurer',
        choices: [
          { id: 'adventurer', label: '冒险者', description: '手里的短剑轻便趁手，刃口已有些钝了。身上的皮甲能抵挡野兽的利爪。' }
        ],
        ui: { slot: 'newRun.hero', component: 'cards', view: 'core.professionPicker', order: 10 }
      }
    },
    ui: {
      views: {
        achievements: achievementsView,
        runAchievements: runAchievementsView,
        professionPicker: {
          render: ({ option, value }) => [
            { type: 'row', children: option.choices.map(choice => ({
              type: 'button', text: choice.label, selected: value === choice.id, setValue: choice.id
            })) },
            { type: 'text', text: option.choices.find(choice => choice.id === value)?.description }
          ]
        }
      },
      slots: {
        'title.menu': [{ id: 'achievements', render: () => ({ type: 'button', icon: 'gold', text: '成就', open: 'core.achievements' }) }],
        'pause.menu': [{ id: 'achievements', render: () => ({ type: 'button', icon: 'gold', text: '本局成就', open: 'core.runAchievements' }) }],
        'hero.stats': [{
          id: 'profession', order: -10,
          render: ({ options, definitions }) => ({
            type: 'stat', label: '职业',
            value: definitions['core.profession'].choices.find(c => c.id === options['core.profession'])?.label
          })
        }]
      }
    },
    listeners: {
      'run:beforeStart': [
        { fn: giveStarting, order: 0, name: 'core-starting' },
        ({ world, hero }) => { world.stats.woreWeapon = !!hero?.belongings.weapon }
      ],
      'item:equipped': ({ hero, world, slots }) => {
        if (hero.id === world.heroId && slots.includes('weapon')) world.stats.woreWeapon = true
      }
    }
  }
}
