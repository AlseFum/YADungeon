// original 内容包：在 core 之上加地形、房间、机关、植物、炼金与配套物品。
// 原版基础玩法见 defaults.js，沿用已有职业和成就标识。
import { definePack } from '../../engine/api/content.js'
import './terrain.js'
import { ITEMS } from './items.js'
import { PLANTS, SEED_OF_PLANT } from './plants.js'
import { STATUSES } from './statuses.js'
import { BLOBS } from './blobs.js'
import { RECIPES } from './recipes.js'
import { alchemy } from './alchemy.js'
import { ui } from './ui.js'
import { escape, escapeEnding, escapeRule, originalEscape } from './escape.js'
import { LISTENERS } from './listeners.js'
import { learnTalent, survival, survivalUi } from './survival.js'
import { talentView } from './talents.js'
import { BOSSES } from './bosses.js'
import { shopViews } from './shop.js'
import { foeAssets } from './foe-assets.js'
import { EXPANDED_ITEMS, EXPANDED_ITEM_VIEWS } from './expanded-items.js'
import { ARTIFACT_ITEMS } from './artifacts.js'
import { LOOT } from './loot.js'
import { makeRegions } from './regions.js'
import { registerRooms } from './rooms.js'

const mergeSlots = (...tables) => {
  const out = {}
  for (const table of tables) {
    for (const [name, entries] of Object.entries(table ?? {})) (out[name] ??= []).push(...entries)
  }
  return out
}

// 每个区域的地板、墙、门和墙檐都沿用同一张区域图集，按拼接帧号取图。
const tileSlots = (tiles, extra = {}) => ({
  floor: ({ frame }) => `${tiles}#${frame}`,
  wall: ({ frame }) => `${tiles}#${frame}`,
  door: ({ frame }) => `${tiles}#${frame}`,
  entrance: ({ frame }) => `${tiles}#${frame}`,
  exit: ({ frame }) => `${tiles}#${frame}`,
  grass: ({ frame }) => `${tiles}#${frame}`,
  wornGrass: ({ frame }) => `${tiles}#${frame}`,
  rubble: ({ frame }) => `${tiles}#${frame}`,
  lava: ({ frame }) => `${tiles}#${frame}`,
  sand: ({ frame }) => `${tiles}#${frame}`,
  ice: ({ frame }) => `${tiles}#${frame}`,
  ...extra
})

const MATERIALS = {
  sewers: {
    ...tileSlots('core.tiles', {
      tallGrass: 'core.tiles#tallGrass',
      fence: 'core.tiles#fence',
      ash: 'core.tiles#rubble',
      alchemy: 'core.tiles#alchemy'
    }),
    waterSheet: 'core.water',
    waterShore: ({ frame }) => `core.tiles#${frame}`
  },
  prison: {
    ...tileSlots('original.prisonTiles', {
      tallGrass: ({ frame }) => `original.prisonTiles#${frame}`,
      fence: ({ frame }) => `original.prisonTiles#${frame}`,
      ash: ({ frame }) => `original.prisonTiles#${frame}`,
      alchemy: 'original.prisonTiles#alchemy'
    }),
    waterSheet: 'original.prisonWater',
    waterShore: ({ frame }) => `original.prisonTiles#${frame}`
  }
}

// 十层取护符，开局额外补一瓶药水。
const CONFIG = { maxDepth: 10 }

export const original = definePack({
  id: 'original',
  requires: ['core'],
  label: '原版地牢',
  description: '实验性内容包，仅复刻《破碎的像素地牢》的部分玩法。十层冒险包含粘咕与天狗两个 Boss、商店、装备、植物、陷阱和炼金。',
  load({ arcts }) {
    // 房间的 fill 闭包要捕获本次编译的 arct 表；生成期 world.runtime 还没挂。
    registerRooms(arcts)
    for (const [kind, spec] of Object.entries({ ...ITEMS, ...EXPANDED_ITEMS, ...ARTIFACT_ITEMS })) arcts.declare('item', kind, spec)
    for (const [kind, spec] of Object.entries(PLANTS)) arcts.declare('plant', kind, spec)
    for (const [kind, spec] of Object.entries(STATUSES)) arcts.declare('status', kind, spec)
    for (const [kind, spec] of Object.entries(BLOBS)) arcts.declare('blob', kind, spec)

    return {
      assets: {
        ...foeAssets,
        items: {
          type: 'atlas', src: '/assets/sprites/items.png', frameWidth: 16, frameHeight: 16,
          frames: {
            rotberry: 384, firebloom: 385, swiftthistle: 386, sungrass: 387, icecap: 388,
            stormvine: 389, sorrowmoss: 390, mageroyal: 391, earthroot: 392, starflower: 393,
            fadeleaf: 394, blindweed: 395,
            dewheart: 393, emberbud: 385, coldmoss: 388, stoneleaf: 392,
            potion: 352, bottle: 10, antidote: 355, ward: 363, fire: 353, cold: 357, purge: 356,
            strengthPotion: 354, experiencePotion: 359, purityPotion: 362, frostPotion: 356,
            liquidFlame: 353, toxicGas: 355, paralyticGas: 358,
            velvetPouch: 482, scrollHolder: 483, potionBandolier: 484, magicalHolster: 485,
            scrollUpgrade: 304, scrollRemoveCurse: 305, scrollMapping: 306, scrollTeleport: 307, scrollRecharge: 308,
            sword: 104, dagger: 100, spear: 106, handaxe: 105, mace: 113, longsword: 120,
            battleaxe: 121, warhammer: 129, greatsword: 128,
            armor: 177, clothArmor: 176, leatherArmor: 177, mailArmor: 178, scaleArmor: 179, plateArmor: 180,
            ringMight: 225, ringAccuracy: 226, ringEvasion: 227, ringTenacity: 235,
            ringElements: 232, ringEnergy: 231, ringForce: 229, ringWealth: 234, ringArcana: 230,
            ration: 437, smallRation: 435, pasty: 439, berries: 442,
            hornOfPlenty: 249, chaliceOfBlood: 253,
            stunStone: 342, bomb: 80, gold: 18, spent: 65, chest: 36, open: 36
          }
        },
        wands: {
          type: 'atlas', src: '/assets/sprites/items.png', frameWidth: 16, frameHeight: 16,
          frames: {
            fire: 209, frost: 210, bolt: 211, ward: 217, sentry: 220, magic: 208, slow: 214,
            disintegration: 212, corrosion: 213, prismatic: 215, blast: 216, regrowth: 218, stun: 219
          }
        },
        features: {
          type: 'atlas', src: '/assets/environment/terrain_features.png', frameWidth: 16, frameHeight: 16,
          frames: {
            alarm: 0, burning: 1, shocking: 2, ooze: 3, teleportation: 4, gripping: 7,
            toxic: 35, corrosion: 39, blazing: 49, frost: 54, chilling: 6,
            poisonDart: 83, disintegration: 85, wornDart: 87
          }
        },
        buffs: {
          type: 'atlas', src: '/assets/interfaces/large_buffs.png', frameWidth: 16, frameHeight: 16,
          frames: { poison: 3, paralysis: 4, hunger: 5, slow: 7, blind: 16, armor: 20, daze: 70 }
        },
        plants: {
          type: 'atlas', src: '/assets/environment/terrain_features.png', frameWidth: 16, frameHeight: 16,
          frames: {
            dewheart: 121, emberbud: 113, coldmoss: 116, stoneleaf: 120,
            swiftthistle: 114, sungrass: 115, stormvine: 117, sorrowmoss: 118,
            mageroyal: 119, blindweed: 123,
            firebloom: 113, icecap: 116, earthroot: 120, starflower: 121
          }
        },
        prisonTiles: {
          type: 'atlas', src: '/assets/environment/tiles_prison.png', frameWidth: 16, frameHeight: 16,
          frames: { floor: 0, flagstone: 1, grass: 2, worn: 2, rubble: 70, fence: 121, alchemy: 64, entrance: 16, exit: 17, tallGrass: 66 }
        },
        prisonWater: { type: 'image', src: '/assets/environment/water1.png' }
      },
      materials: MATERIALS,
      config: CONFIG,
      regions: makeRegions(arcts),
      loot: LOOT,
      systems: [alchemy, originalEscape, survival],
      commands: { learnTalent },
      endings: { escape },
      achievements: {
        apprentice: { name: '炼金学徒', icon: 'flask', description: '成功炼制一瓶药剂', event: 'brew:after', check: ctx => !!ctx.result },
        master: {
          name: '炼金大师', icon: 'flask', description: '本局炼成全部配方', event: 'brew:after',
          target: RECIPES.length, progress: ctx => ctx.queries.alchemy.proficiency().value
        }
      },
      options: {
        experimentMode: {
          type: 'boolean', default: true, edit: 'runtime',
          label: '炼金实验提示',
          description: '按背包里的种子和空瓶估算每种配方能炼几瓶。每次仍只炼一瓶。',
          ui: { slot: 'newRun.rules', component: 'switch' }
        }
      },
      ui: { ...ui, slots: mergeSlots(ui.slots, survivalUi.slots), views: { ...ui.views, ...shopViews, ...EXPANDED_ITEM_VIEWS, escapeEnding, talents: talentView } },
      recipes: RECIPES,
      harvest: SEED_OF_PLANT,
      listeners: {
        ...LISTENERS,
        'run:resumed': [...(LISTENERS['run:resumed'] ?? [])],
        'run:beforeStart': [...LISTENERS['run:beforeStart'], { fn: ({ world }) => { world.amulet = false } }],
        'stairs:guard': [{ fn: escapeRule, order: -10 }]
      }
    }
  }
})
