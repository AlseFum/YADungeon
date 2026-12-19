// original 包的角色状态：迟缓、护身、致盲。
// 与 core 的 status.poison / status.stun 并列；引擎只认 on_tick / on_adjudicate 契约。
import { removeStatus } from '../../engine/arct/index.js'
import { hungerTick } from './survival.js'

export const STATUSES = {
  // 饱食是角色身上常驻的状态，每次行动推进一点；它不阻挡行动，只决定恢复与挨饿。
  'status.hunger': {
    display: { texture: 'original.buffs#hunger', name: '饱食', glyph: '~', unicode: '🍖', color: '#c9a878' },
    desc: '胃里还有没有食物。饿空了会持续掉血。',
    on_tick(status, world, ctx) { hungerTick(status, world, ctx) }
  },
  // 迟缓：每两次移动只放行一次，另一次被裁决拦下但照常消耗回合——等于走得更慢。
  // 不拦攻击 / 使用物品，和战栗（只拦攻击）刚好互补。
  'status.slow': {
    ttl: 8,
    display: { texture: 'original.buffs#slow', name: '迟缓', glyph: '~', unicode: '🐌', color: '#8ab0b8' },
    desc: '腿脚像灌了泥，走一步要缓半天。',
    on_attach(status, world) {
      status.moves = 0
      world.runtime?.log?.('你的脚步沉了下来。')
    },
    on_adjudicate(status, world, { action }) {
      if (action?.type !== 'move') return
      status.moves = (status.moves ?? 0) + 1
      if (status.moves % 2 === 1) return
      world.runtime?.log?.('腿脚发沉，这一步没迈出去。')
      return false
    },
    on_tick(status, world, { actor }) {
      status.ttl -= 1
      if (status.ttl > 0) return
      removeStatus(world, status)
      actor.vanish()
    },
    on_detach(status, world) {
      world.runtime?.log?.('脚步轻快回来了。')
    }
  },

  // 护身：物理伤害减免由 original 包的 damage:reduce 监听器读取 ward 字段。
  // 状态本身只负责计时，不直接改伤害，避免和伤害管线重复结算。
  'status.ward': {
    ttl: 8,
    ward: 2,
    display: { texture: 'original.buffs#armor', name: '护身', glyph: '~', unicode: '🛡', color: '#d8c890' },
    desc: '一层薄薄的硬壳贴在身上，挡住一部分物理伤害。',
    on_attach(status, world) {
      world.runtime?.log?.('一层硬壳覆在身上。')
    },
    on_tick(status, world, { actor }) {
      status.ttl -= 1
      if (status.ttl > 0) return
      removeStatus(world, status)
      actor.vanish()
    },
    on_detach(status, world) {
      world.runtime?.log?.('硬壳碎落，护身效果结束了。')
    }
  },

  // 致盲：视野半径收窄到身边一格，靠倒计时解除。
  // 引擎读 status.sight（见 vision.js）；不额外拦行动，眼睛看不远不等于走不动。
  'status.blind': {
    ttl: 10,
    sight: 1,
    display: { texture: 'original.buffs#blind', name: '致盲', glyph: '~', unicode: '🌫', color: '#c8c8d8' },
    desc: '眼前糊着一层白雾，只能看清身边一格。',
    on_attach(status, world) {
      world.runtime?.log?.('眼前一白，视线糊成了一片。')
    },
    on_tick(status, world, { actor }) {
      status.ttl -= 1
      if (status.ttl > 0) return
      removeStatus(world, status)
      actor.vanish()
    },
    on_detach(status, world) {
      world.runtime?.log?.('视线慢慢清楚了。')
    }
  }
}
