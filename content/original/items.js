// original 包的物品：种子、空瓶、三种露剂、两种饮剂，以及多种地面机关。
// 机关也是 item 类别（放在 map.ground 上，走 on_step），pickable:false 表示捡不起来。
import {
  burnTerrain, cellTarget, clearGas, clearStatus, extinguishFire, ignite,
  plantSeed, raiseStatus, seedGas
} from './actions.js'
import { placeEntity, applyDamage, T, TYPE, walkable } from '../../engine/api/content.js'
import { removeItem } from '../../engine/arct/index.js'
import { generalRng } from '../../engine/runtime/rng.js'
import { PLANT_OF_SEED } from './plants.js'

// 机关触发：先从地面摘下自己，再结算效果。先摘再打，避免一格里结算两次。
// 位置优先用踩踏传来的落点；工具命令直接 spawn 的机关没有 pos，再按槽位反查。
const consumeSelf = (item, world, at) => {
  if (item.spent) return false
  item.spent = true
  const ground = world.curLevel.ground ?? {}
  const pos = Number.isInteger(at) ? at : item.pos
  if (Number.isInteger(pos) && (ground[pos] === item || ground[pos] === item.id)) {
    delete ground[pos]
  } else {
    for (const [key, value] of Object.entries(ground)) {
      if (value !== item && value !== item.id) continue
      delete ground[key]
      break
    }
  }
  removeItem(world, item)
  return true
}

// 在目标位置放一团瘴气。毒囊和之后的毒草共用。
const venomBurst = (world, pos, amount = 10) => seedGas(world, pos, 'blob.miasma', amount)

// 传送机关的目的地：本层另一格可走空地，避开出入口、实体、植物、地面物和堆。
// 用 placeEntity 直移，不走移动管线，所以不会再次触发落点上的机关或植物。
const teleportSpot = (world, actor, from) => {
  const map = world.curLevel
  const choices = []
  for (let pos = 0; pos < map.grid.length; pos++) {
    if (pos === actor.pos || pos === from || pos === map.entrance || pos === map.exit) continue
    if (map.grid[pos] === T.ENTRANCE || map.grid[pos] === T.EXIT) continue
    if (!walkable(world, pos)) continue
    if (map.plants?.[pos] || map.ground?.[pos] || map.heaps?.[pos]) continue
    choices.push(pos)
  }
  return choices.length ? generalRng(world).oneOf(choices) : null
}

export const ITEMS = {
  // ---------------------------------------------------------------- 种子
  'item.seed-dewheart': {
    usage: ['use'], action: 'use', consumable: true, stackable: 9, value: 6,
    display: { texture: 'original.items#dewheart', name: '露心草之种', glyph: '·', unicode: '✧', color: '#7ed4a8' },
    desc: '圆润的小种子，种下后长成一株露心草。也可以交给炼金台煮成药水。',
    async on_use(item, world, { char, targetCell }) {
      return plantSeed(world, char, item.kind, PLANT_OF_SEED[item.kind], targetCell, '露心草种到哪一格？')
    }
  },

  'item.seed-emberbud': {
    usage: ['use'], action: 'use', consumable: true, stackable: 9, value: 7,
    display: { texture: 'original.items#emberbud', name: '炭芽之种', glyph: '·', unicode: '✧', color: '#e08a4a' },
    desc: '种皮带着焦痕。种下会长出炭芽，踩破就会烧起来，也能烧断木栅。',
    async on_use(item, world, { char, targetCell }) {
      return plantSeed(world, char, item.kind, PLANT_OF_SEED[item.kind], targetCell, '炭芽种到哪一格？')
    }
  },

  'item.seed-coldmoss': {
    usage: ['use'], action: 'use', consumable: true, stackable: 9, value: 7,
    display: { texture: 'original.items#coldmoss', name: '冷苔之种', glyph: '·', unicode: '✧', color: '#9fd8ef' },
    desc: '摸起来凉丝丝的种子。长出的冷苔能吸走附近的火气。',
    async on_use(item, world, { char, targetCell }) {
      return plantSeed(world, char, item.kind, PLANT_OF_SEED[item.kind], targetCell, '冷苔种到哪一格？')
    }
  },

  'item.seed-stoneleaf': {
    usage: ['use'], action: 'use', consumable: true, stackable: 9, value: 8,
    display: { texture: 'original.items#stoneleaf', name: '石叶之种', glyph: '·', unicode: '✧', color: '#b8b8a8' },
    desc: '沉甸甸的硬种子。长出的石叶踩碎后能留下一层护身硬壳。',
    async on_use(item, world, { char, targetCell }) {
      return plantSeed(world, char, item.kind, PLANT_OF_SEED[item.kind], targetCell, '石叶种到哪一格？')
    }
  },

  'item.seed-sungrass': {
    usage: ['use'], action: 'use', consumable: true, stackable: 9, value: 7,
    display: { texture: 'original.items#sungrass', name: '向阳草之种', glyph: '·', unicode: '✧', color: '#e8d86a' },
    desc: '摸起来暖烘烘的小种子。种下会长出向阳草，踩碎能回复生命和一点饱食。',
    async on_use(item, world, { char, targetCell }) {
      return plantSeed(world, char, item.kind, PLANT_OF_SEED[item.kind], targetCell, '向阳草种到哪一格？')
    }
  },

  'item.seed-sorrowmoss': {
    usage: ['use'], action: 'use', consumable: true, stackable: 9, value: 7,
    display: { texture: 'original.items#sorrowmoss', name: '悲苔之种', glyph: '·', unicode: '✧', color: '#7a9a5a' },
    desc: '颜色发暗的苔藓种子。长出的悲苔踩碎后会让踩踏者中毒。',
    async on_use(item, world, { char, targetCell }) {
      return plantSeed(world, char, item.kind, PLANT_OF_SEED[item.kind], targetCell, '悲苔种到哪一格？')
    }
  },

  'item.seed-blindweed': {
    usage: ['use'], action: 'use', consumable: true, stackable: 9, value: 8,
    display: { texture: 'original.items#blindweed', name: '致盲草之种', glyph: '·', unicode: '✧', color: '#c8c8d8' },
    desc: '泛着白霜的种子。长出的致盲草踩碎后会让踩踏者什么都看不清。',
    async on_use(item, world, { char, targetCell }) {
      return plantSeed(world, char, item.kind, PLANT_OF_SEED[item.kind], targetCell, '致盲草种到哪一格？')
    }
  },

  'item.seed-stormvine': {
    usage: ['use'], action: 'use', consumable: true, stackable: 9, value: 8,
    display: { texture: 'original.items#stormvine', name: '风暴藤之种', glyph: '·', unicode: '✧', color: '#b8a6e8' },
    desc: '表面偶尔会噼啪冒一下静电。长出的风暴藤踩碎后会让人手脚发颤。',
    async on_use(item, world, { char, targetCell }) {
      return plantSeed(world, char, item.kind, PLANT_OF_SEED[item.kind], targetCell, '风暴藤种到哪一格？')
    }
  },

  'item.seed-mageroyal': {
    usage: ['use'], action: 'use', consumable: true, stackable: 9, value: 9,
    display: { texture: 'original.items#mageroyal', name: '魔皇草之种', glyph: '·', unicode: '✧', color: '#d88ad8' },
    desc: '带着淡香的种子。长出的魔皇草踩碎后能驱散常见的负面状态。',
    async on_use(item, world, { char, targetCell }) {
      return plantSeed(world, char, item.kind, PLANT_OF_SEED[item.kind], targetCell, '魔皇草种到哪一格？')
    }
  },

  'item.seed-swiftthistle': {
    usage: ['use'], action: 'use', consumable: true, stackable: 9, value: 8,
    display: { texture: 'original.items#swiftthistle', name: '迅蓟之种', glyph: '·', unicode: '✧', color: '#9ad0a0' },
    desc: '带刺的种子。长出的迅蓟踩碎后能解除迟缓、回复少量生命与饱食。',
    async on_use(item, world, { char, targetCell }) {
      return plantSeed(world, char, item.kind, PLANT_OF_SEED[item.kind], targetCell, '迅蓟种到哪一格？')
    }
  },

  // ---------------------------------------------------------------- 炼金材料 / 产物
  'item.bottle': {
    stackable: 4, value: 3,
    display: { texture: 'original.items#bottle', name: '空瓶', glyph: '!', unicode: '🍶', color: '#b8d0d8' },
    desc: '洗干净的玻璃瓶。炼金时用来盛产物，配方会把它一起用掉。'
  },

  'item.antidote': {
    usage: ['use'], action: 'use', consumable: true, stackable: 3, value: 12,
    display: { texture: 'original.items#antidote', name: '解毒饮', glyph: '!', unicode: '🧪', color: '#8edce8' },
    desc: '一股辛辣的草汁，能把血里的毒逼出来。',
    on_use(item, world, { char }) {
      if (!clearStatus(world, char, 'status.poison')) {
        world.runtime?.log?.('你现在没有中毒。')
        return false
      }
      world.runtime?.log?.('解毒饮下肚，毒退了。')
      return true
    }
  },

  'item.ward-draught': {
    usage: ['use'], action: 'use', consumable: true, stackable: 3, value: 14,
    display: { texture: 'original.items#ward', name: '护身饮', glyph: '!', unicode: '🧪', color: '#d8c890' },
    desc: '石叶磨成的浑汤，喝下去皮肤会变硬一小会儿。',
    on_use(item, world, { char }) {
      raiseStatus(world, char, 'status.ward', { ttl: 8, ward: 2 })
      world.runtime?.log?.('护身饮让身上结了一层硬壳。')
      return true
    }
  },

  'item.fire-dew': {
    usage: ['use'], action: 'use', consumable: true, stackable: 3, value: 15,
    display: { texture: 'original.items#fire', name: '火露', glyph: '~', unicode: '💧', color: '#e08a4a' },
    desc: '一滴就能点着的暗红露水。泼到哪一格，哪里就烧起来。',
    async on_use(item, world, { char, targetCell }) {
      const pos = await cellTarget(world, char, targetCell, '火露泼到哪一格？')
      if (!Number.isInteger(pos)) return false
      ignite(world, pos, char?.id)
      burnTerrain(world, pos)
      world.runtime?.log?.('火露泼下，火苗窜了起来。')
      return true
    }
  },

  'item.cold-dew': {
    usage: ['use'], action: 'use', consumable: true, stackable: 3, value: 13,
    display: { texture: 'original.items#cold', name: '冷露', glyph: '~', unicode: '💧', color: '#9fd8ef' },
    desc: '冰凉的露珠，落在火里会把火气吸干。',
    async on_use(item, world, { char, targetCell }) {
      const pos = await cellTarget(world, char, targetCell, '冷露泼到哪一格？')
      if (!Number.isInteger(pos)) return false
      const cleared = extinguishFire(world, pos, 2)
      world.runtime?.log?.(cleared ? `冷露浇灭了 ${cleared} 格火。` : '冷露渗进地里，什么也没浇灭。')
      return true
    }
  },

  'item.purge-dew': {
    usage: ['use'], action: 'use', consumable: true, stackable: 3, value: 15,
    display: { texture: 'original.items#purge', name: '净雾露', glyph: '~', unicode: '💧', color: '#c8e8d0' },
    desc: '带着草腥味的清水，泼开后能把一片瘴气洗掉。',
    async on_use(item, world, { char, targetCell }) {
      const pos = await cellTarget(world, char, targetCell, '净雾露泼到哪一格？')
      if (!Number.isInteger(pos)) return false
      const cleared = clearGas(world, pos, 2, 'blob.miasma')
      world.runtime?.log?.(cleared ? `净雾露洗掉了 ${cleared} 格瘴气。` : '这里没有瘴气可洗。')
      return true
    }
  },

  // ---------------------------------------------------------------- 地面机关
  // 可见、一次性、敌我通用；踩中的人吃效果，机关随即从地面消失。
  'trap.venom-pouch': {
    pickable: false, trap: true,
    display: { texture: 'original.features#toxic', name: '毒囊', glyph: '^', unicode: '☣', color: '#9acd6a' },
    desc: '鼓胀的毒囊，踩破会喷出一团瘴气。',
    on_step(item, world, { actor, to }) {
      if (!consumeSelf(item, world, to)) return false
      venomBurst(world, Number.isInteger(to) ? to : item.pos, 10)
      world.runtime?.log?.('毒囊踩破了，瘴气涌了出来。')
      return true
    }
  },

  'trap.ember-vent': {
    pickable: false, trap: true,
    display: { texture: 'original.features#burning', name: '余烬', glyph: '^', unicode: '✹', color: '#e08a4a' },
    desc: '还冒着火星的裂缝，踩上去会喷出一股火。',
    on_step(item, world, { to }) {
      if (!consumeSelf(item, world, to)) return false
      const pos = Number.isInteger(to) ? to : item.pos
      ignite(world, pos)
      burnTerrain(world, pos)
      world.runtime?.log?.('脚下的余烬炸开，火舌卷了起来。')
      return true
    }
  },

  'trap.clamor-bell': {
    pickable: false, trap: true,
    display: { texture: 'original.features#alarm', name: '震铃', glyph: '^', unicode: '🔔', color: '#d8c890' },
    desc: '一碰就响的铜铃，响声会让人手抖。',
    on_step(item, world, { actor, to }) {
      if (!consumeSelf(item, world, to)) return false
      if (actor) raiseStatus(world, actor, 'status.stun', { layers: 2 })
      world.runtime?.log?.('震铃叮当作响，手脚一时不听使唤。')
      return true
    }
  },

  'trap.mire-sink': {
    pickable: false, trap: true,
    display: { texture: 'original.features#gripping', name: '泥陷', glyph: '^', unicode: '≈', color: '#8a7a5a' },
    desc: '一摊稀泥，踩进去要拔半天腿。',
    on_step(item, world, { actor, to }) {
      if (!consumeSelf(item, world, to)) return false
      if (actor) raiseStatus(world, actor, 'status.slow', { ttl: 8 })
      world.runtime?.log?.('脚陷进泥里，步子沉了下来。')
      return true
    }
  },

  'trap.spear': {
    pickable: false, trap: true,
    display: { texture: 'original.features#disintegration', name: '尖矛', glyph: '^', unicode: '🗡', color: '#c8c0a8' },
    desc: '从地砖下斜刺出来的尖矛，踩上去会被扎一下。',
    on_step(item, world, { actor, to }) {
      if (!consumeSelf(item, world, to)) return false
      if (actor) applyDamage(world, actor, 4, { type: TYPE.PHYSICAL })
      world.runtime?.log?.('地砖翻开，尖矛从下面刺了出来。')
      return true
    }
  },

  'trap.arrow': {
    pickable: false, trap: true,
    display: { texture: 'original.features#wornDart', name: '箭矢', glyph: '^', unicode: '🏹', color: '#d0b080' },
    desc: '藏在地砖缝里的弩箭，一踩就会朝上射出。',
    on_step(item, world, { actor, to }) {
      if (!consumeSelf(item, world, to)) return false
      if (actor) applyDamage(world, actor, 3, { type: TYPE.PHYSICAL })
      world.runtime?.log?.('砖缝里弹出一支短箭。')
      return true
    }
  },

  'trap.thunder': {
    pickable: false, trap: true,
    display: { texture: 'original.features#shocking', name: '雷击', glyph: '^', unicode: '⚡', color: '#f2e47a' },
    desc: '积着静电的旧线圈，踩中会被电得手脚不听使唤。',
    on_step(item, world, { actor, to }) {
      if (!consumeSelf(item, world, to)) return false
      if (actor) {
        raiseStatus(world, actor, 'status.stun', { layers: 2 })
        applyDamage(world, actor, 2, { type: TYPE.MAGIC })
      }
      world.runtime?.log?.('电弧从脚下窜遍全身，手脚一阵发麻。')
      return true
    }
  },

  'trap.toxic-gas': {
    pickable: false, trap: true,
    display: { texture: 'original.features#corrosion', name: '毒气', glyph: '^', unicode: '☣', color: '#8fcf6a' },
    desc: '裂开的毒气罐，踩破后会喷出一团瘴气。',
    on_step(item, world, { to }) {
      if (!consumeSelf(item, world, to)) return false
      venomBurst(world, Number.isInteger(to) ? to : item.pos, 10)
      world.runtime?.log?.('毒气罐裂开了，瘴气涌了出来。')
      return true
    }
  },

  'trap.burning': {
    pickable: false, trap: true,
    display: { texture: 'original.features#blazing', name: '烈焰', glyph: '^', unicode: '🔥', color: '#e08a4a' },
    desc: '埋在地下的火种，踩碎时火舌会窜起来。',
    on_step(item, world, { to }) {
      if (!consumeSelf(item, world, to)) return false
      const pos = Number.isInteger(to) ? to : item.pos
      ignite(world, pos)
      burnTerrain(world, pos)
      world.runtime?.log?.('脚下的火种炸开，火舌卷了起来。')
      return true
    }
  },

  'trap.freezing': {
    pickable: false, trap: true,
    display: { texture: 'original.features#chilling', name: '寒气', glyph: '^', unicode: '❄', color: '#9fd8ef' },
    desc: '凝着白霜的陷阱，寒气会钻进腿脚，让人慢下来。',
    on_step(item, world, { actor, to }) {
      if (!consumeSelf(item, world, to)) return false
      if (actor) raiseStatus(world, actor, 'status.slow', { ttl: 8 })
      world.runtime?.log?.('一阵寒气从脚底钻上来，腿脚僵住了。')
      return true
    }
  },

  'trap.teleporting': {
    pickable: false, trap: true,
    display: { texture: 'original.features#teleportation', name: '传送', glyph: '^', unicode: '🌀', color: '#b89ae8' },
    desc: '刻着漩涡纹路的石板，踩上去会把人甩到本层另一处空地。',
    on_step(item, world, { actor, to }) {
      if (!consumeSelf(item, world, to)) return false
      if (!actor) return true
      const dest = teleportSpot(world, actor, Number.isInteger(to) ? to : item.pos)
      if (dest != null && placeEntity(world, actor, dest)) {
        world.runtime?.log?.('传送石板光芒一闪，脚下一空，人已经被甩到了别处。')
      } else {
        world.runtime?.log?.('传送石板闪了一下，却没找到能落脚的地方。')
      }
      return true
    }
  },

  'trap.ooze': {
    pickable: false, trap: true,
    display: { texture: 'original.features#ooze', name: '淤泥', glyph: '^', unicode: '≈', color: '#7a8a5a' },
    desc: '一摊冒着酸气的黏泥，踩进去会沾上毒。',
    on_step(item, world, { actor, to }) {
      if (!consumeSelf(item, world, to)) return false
      if (actor) raiseStatus(world, actor, 'status.poison', { ttl: 2 })
      world.runtime?.log?.('黏泥没过脚面，毒气顺着皮肤渗了进去。')
      return true
    }
  }
}
