import { deploy } from './ward.js'
import { burnTerrain, extinguishFire, raiseStatus } from './actions.js'
import { emit, applyDamage, TYPE, throwEffect, $arct, $id, $mount, arctsOf, vfxEmit, neighbours, $statuses } from '../../engine/api/content.js'
import { KIND } from '../../engine/api/ports.js'
import { label } from '../../engine/arct/display.js'
import { createStatus, seedBlob } from '../../engine/arct/index.js'

// 落点火：在撞击格放一团 blob.fire，量 = blob.fire.ttl（默认 2），每 tick 烧 1 点量、烧完熄灭。
// due 挪到下一 tick，落点这一回合先能看见火，而不是刚生成就烧掉一层。
const ignite = (world, pos, sourceId) => {
  const runtime = world.runtime
  const arct = $arct(world, 'blob.fire')
  if (!runtime?.scheduler || !arct) return null
  const blob = seedBlob(world, arct, pos, arct.ttl ?? 2)
  if (!blob) return null
  blob.sourceId = sourceId
  blob.due = runtime.scheduler.now + 1
  $mount(arctsOf(world), 'blob.fire', blob, runtime)
  return blob
}

// 投掷落点：行动里带了 targetCell / targetId 就用它；否则通过 app.select 让宿主问玩家。
// 宿主没提供 select（bot / 无头局）时直接失败，不自己编目标。
// verb 只管提示语（“炸弹扔到哪？”/“法杖打到哪？”），不影响落点怎么来。
const pickThrowTarget = async (world, item, char, targetId, targetCell, verb = '扔') => {
  if (Number.isInteger(targetCell)) return targetCell
  const explicit = $id(world, targetId)?.pos
  if (Number.isInteger(explicit)) return explicit
  const app = world.runtime?.app
  if (typeof app?.select !== 'function') return null
  const answer = await app.select({ kind: KIND.CELL, title: `${label(item)}${verb}到哪？`, from: char?.pos })
  return answer?.ok && Number.isInteger(answer.value) ? answer.value : null
}

/*
  基础物品。字段语义由 engine 的 item 类别校验：
    usage     可用的方式（use / eat / throw …），引擎调 on_<usage>
    action    默认动作：快捷栏单击时执行哪一个 usage，不写取 usage[0]
    occupies  装备槽，hero 的同槽物品会被换下
    stackable false 或正整数
    desc      详情面板里的一句话描述；也可以是 (item, world, { char }) => string
*/
function wand(name, frame, color, effect, impact) {
  return {
    usage: ['use'], action: 'use', consumable: false, charges: 4, maxCharges: 4, value: 35,
    display: { name, glyph: '|', color, texture: ({ item }) => item?.charges === 0 ? 'original.items#spent' : `original.wands#${frame}` },
    projectile: { color },
    desc: item => `${effect} 剩余 ${item.charges} 发。`,
    canUse: item => item.charges > 0 ? undefined : '法杖能量耗尽',
    async on_use(item, world, { char, targetId, targetCell }) {
      if (!(item.charges > 0)) return false
      const pos = await pickThrowTarget(world, item, char, targetId, targetCell, '射')
      if (!Number.isInteger(pos) || pos < 0 || pos >= world.curLevel.grid.length || pos === char.pos) return false
      if (impact === deploy) return deploy(item, world, char, pos)
      item.charges--
      world.runtime?.log?.(`${name}释放魔力（还剩 ${item.charges} 发）`)
      return throwEffect(world, char, item, pos)
    },
    on_impact(item, world, { char, pos }) {
      const target = $id(world, world.curLevel.entities[pos])
      const damage = (victim, amount, type = TYPE.MAGIC) => {
        if (victim && victim.id !== char.id) applyDamage(world, victim, amount, { source: char, type })
      }
      impact(world, pos, char, target, damage)
      return true
    }
  }
}

export const ITEMS = {
  'item.warding-wand': wand('哨卫法杖', 'ward', '#d59aff', '在可见空格部署哨卫，自动攻击 5 格内最近的可见怪物，每击造成 3 点魔法伤害。再次施法补充能量，每次 3 击，最多 6 击。', deploy),
  'item.fireblast-wand': wand('烈焰法杖', 'fire', '#ff8844', '造成 3 点火焰伤害，点燃落点，烧毁附近的木栅和高草。',
    (world, pos, char, target, damage) => {
      burnTerrain(world, pos)
      ignite(world, pos, char.id)
      damage(target, 3, TYPE.FIRE)
    }),
  'item.frost-wand': wand('冰霜法杖', 'frost', '#81eaff', '造成 3 点魔法伤害，令目标迟缓 6 回合，并熄灭落点附近的火。',
    (world, pos, char, target, damage) => {
      extinguishFire(world, pos, 1)
      damage(target, 3)
      if (target?.hp > 0 && target.id !== char.id) raiseStatus(world, target, 'status.slow', { ttl: 6 })
    }),
  'item.lightning-wand': wand('雷霆法杖', 'bolt', '#fff282', '造成 5 点魔法伤害，并对目标相邻的其他生物造成 3 点魔法伤害，施法者免疫。',
    (world, pos, char, target, damage) => {
      if (!target || target.id === char.id) return
      damage(target, 5)
      for (const cell of neighbours(world.curLevel, pos, true)) {
        damage($id(world, world.curLevel.entities[cell]), 3)
      }
    }),
  'item.sword': {
    min: 3, max: 6, value: 20, occupies: ['weapon'],
    display: { texture: 'original.items#sword', name: '短剑', glyph: '/', unicode: '🗡', color: '#d8d8d8' },
    desc: '轻便的短剑，刃口已经有些钝了。',
    on_equip(item, world, { char }) { world.runtime?.log?.(`${char.kind} 装备了${item.display.name}`) }
  },

  'item.armor': {
    armor: 3, value: 15, occupies: ['body'], traits: ['flammable'],
    display: { texture: 'original.items#armor', name: '皮甲', glyph: '[', unicode: '🛡', color: '#b8a06a' },
    desc: '鞣制皮甲，挡得住野兽的爪子。'
  },

  'item.potion': {
    usage: ['use'], action: 'use', consumable: true, stackable: 5, value: 8,
    traits: ['throwable', 'flammable', 'liquid'],
    display: { texture: 'original.items#potion', name: '药水', glyph: '!', unicode: '🧪', color: '#e06a9a' },
    desc: '浑浊的红色药液，闻着有点刺鼻。',
    on_use(item, world, { char }) {
      char.hp = Math.min(char.maxHp, char.hp + Math.ceil(char.maxHp * 0.6) + 10)
      world.runtime?.log?.(`喝下药水，hp=${char.hp}/${char.maxHp}`)
      return true
    },
    // throwable 让它多一个“扔”：摔在落点，药液溅到谁身上就治谁。
    async on_throw(item, world, { char, targetId, targetCell }) {
      const pos = await pickThrowTarget(world, item, char, targetId, targetCell)
      if (!Number.isInteger(pos)) return false
      return throwEffect(world, char, item, pos)
    },
    on_impact(item, world, { char, pos }) {
      const target = $id(world, world.curLevel.entities[pos])
      if (target && target.id !== char.id && Number.isFinite(target.hp)) {
        target.hp = Math.min(target.maxHp ?? target.hp, target.hp + 3)
        world.runtime?.log?.(`药水溅在${label(target)}身上，hp=${target.hp}/${target.maxHp}`)
      } else {
        world.runtime?.log?.('药水在地上摔碎了')
      }
      return true
    }
  },

  'item.ration': {
    consumable: true, stackable: 3, value: 4,
    traits: ['flammable', 'food'],
    display: { texture: 'original.items#ration', name: '口粮', glyph: '%', unicode: '🍞', color: '#d8b878' },
    desc: '硬得能砸核桃的干粮，嚼久了有点甜。',
    on_eat(item, world, { char }) {
      char.hp = Math.min(char.maxHp, char.hp + 3)
      world.satiety = Math.min(300, (world.satiety ?? 240) + 150)
      world.runtime?.log?.('啃了几口口粮')
      return true
    }
  },

  'item.gold': {
    currency: true, stackable: 999,
    display: { texture: 'original.items#gold', name: '金币', glyph: '$', unicode: '🪙', color: '#e8c84a' },
    desc: '闪着微光的金币，地牢里通用的钱。'
  },

  'item.bomb': {
    consumable: true, value: 6,
    traits: ['throwable', 'flammable', 'explosive'],
    display: { texture: 'original.items#bomb', name: '炸弹', glyph: '*', unicode: '💣', color: '#e07040' },
    desc: '裹着火药的粗布罐，扔出去就会炸。',
    // 目标来源：行动里的 targetCell / targetId，否则交给宿主的 app.select 问玩家。
    async on_throw(item, world, { char, targetId, targetCell }) {
      const pos = await pickThrowTarget(world, item, char, targetId, targetCell)
      if (!Number.isInteger(pos)) return false
      return throwEffect(world, char, item, pos)
    },
    on_impact(item, world, { char, pos }) {
      const target = $id(world, world.curLevel.entities[pos])
      if (target && target.id !== char.id) applyDamage(world, target, 8, { source: char, type: TYPE.FIRE })
      ignite(world, pos, char?.id)
      world.runtime?.log?.('炸弹炸开了')
      return true
    }
  },

  // 沿用旧 kind，读档时保留法杖的剩余次数。
  'item.stun-staff': {
    usage: ['use'], action: 'use', consumable: false, charges: 5, maxCharges: 5, value: 25,
    display: { texture: ({ item }) => item?.charges === 0 ? 'original.items#spent' : 'original.wands#stun', name: '普通法杖', glyph: '|', unicode: '🪄', color: '#b48ae0' },
    // 飞行道具在表现层的颜色。落在 content 里，换成火球杖只要改这一行。
    projectile: { color: '#a8e4ff' },
    desc: (item) => (item.charges > 0
      ? `杖头缠着一圈冷光，还能打出 ${item.charges} 发。命中造成 4 点魔法伤害。`
      : '杖头的冷光熄了，现在只是一根顺手的手杖。'),
    // 命令层先问一句：没次数就别提交动作，免得不小心空按一下烧掉整回合。
    canUse(item) {
      return (item.charges ?? 0) > 0 ? undefined : '杖头没有冷光了'
    },
    async on_use(item, world, { char, targetId, targetCell }) {
      const left = item.charges ?? 0
      if (left <= 0) {
        world.runtime?.log?.('杖头没有冷光了')
        return false
      }
      const pos = await pickThrowTarget(world, item, char, targetId, targetCell, '打')
      if (!Number.isInteger(pos)) return false
      item.charges = left - 1
      world.runtime?.log?.(`杖尖弹出一团冷光（还剩 ${item.charges} 发）`)
      // 和炸弹共用一条“沿射线飞到第一个障碍/生物”的路径；区别只在 on_impact 干什么。
      return throwEffect(world, char, item, pos)
    },
    on_impact(item, world, { char, pos }) {
      const target = $id(world, world.curLevel.entities[pos])
      if (!target || target.id === char?.id) {
        world.runtime?.log?.('冷光打在空处，散了')
        return true
      }
      applyDamage(world, target, 4, { source: char, type: TYPE.MAGIC })
      return true
    }
  },

  'item.stun-stone': {
    consumable: true, stackable: 20, action: 'throw', traits: ['throwable'],
    display: { texture: 'original.items#stunStone', name: '眩晕符石', glyph: '*', unicode: '◆', color: '#c8a6e8' },
    projectile: { color: '#c8a6e8' },
    desc: '投出后碎裂，使落点周围 3×3 格内的所有角色陷入战栗，接下来两次攻击失效。小心波及自己。',
    async on_throw(item, world, { char, targetId, targetCell }) {
      const pos = await pickThrowTarget(world, item, char, targetId, targetCell)
      if (!Number.isInteger(pos)) return false
      return throwEffect(world, char, item, pos)
    },
    on_impact(item, world, { char, pos }) {
      const map = world.curLevel
      const arct = $arct(world, 'status.stun')
      world.runtime.log('眩晕符石碎裂了')
      let hits = 0
      for (const cell of [pos, ...neighbours(map, pos, true)]) {
        const target = $id(world, map.entities[cell])
        if (target?.category !== 'char' || target.hp <= 0) continue
        let status = $statuses(world, target).find(entry => entry.kind === arct.kind)
        if (status) status.layers = Math.min(4, status.layers + 2)
        else {
          status = createStatus(world, arct, target)
          $mount(arctsOf(world), arct.kind, status, world.runtime)
        }
        if (target.id !== char.id) hits++
        vfxEmit(world, 'stunned', { sourceId: char.id, targetId: target.id, cell, layers: status.layers })
      }
      emit(world.runtime.bus, 'stone:impact', { world, runtime: world.runtime, char, pos, hits })
      return true
    }
  }
}
