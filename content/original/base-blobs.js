import { $id, applyDamage, TYPE, inCells, neighbours, tilePropsAt } from '../../engine/api/content.js'
import { cellsOf, diffuseDiff } from '../../engine/arct/index.js'

/*
  场（blob）：铺在层上的区域效果。on_evolve 返回 diff { pos: amountDiff }，
  引擎负责落账；同时 on_evolve 里可以直接对场里的活物做副作用（伤害 / 治疗），
  所以「场覆盖到谁就对谁生效」在这里实现，前端 / 生成器不用管。
*/

// 该格上的活实体（char），没有就 null。
const charAt = (world, pos) => $id(world, world.curLevel.entities[pos])

// 对场覆盖到的每个活物施加效果。跳过已死 / 已移除的实体。
const affectOccupants = (world, blob, fn) => {
  for (const pos of cellsOf(world, blob)) {
    const ent = charAt(world, pos)
    if (ent && ent.hp > 0) fn(ent, pos)
  }
}

export const BLOBS = {
  // 瘴气：缓慢扩散，覆盖到的活物每回合中毒受伤。
  'blob.miasma': {
    display: { name: '瘴气', glyph: '≈', unicode: '☁', color: '#9acd6a' },
    on_evolve(blob, world) {
      affectOccupants(world, blob, (ent) => {
        applyDamage(world, ent, 1, { type: TYPE.POISON })
      })
      return diffuseDiff(world, blob)
    }
  },

  // 火焰：炸弹落点的短暂火场。不扩散，覆盖到的活物每 tick 受 2 点火焰伤害；
  // ttl 是总 tick 数（量每 tick 掉 1，2 点量 = 烧两回合）。
  'blob.fire': {
    ttl: 2,
    display: { name: '火焰', glyph: '≈', unicode: '🔥', color: '#e07040' },
    on_evolve(blob, world) {
      affectOccupants(world, blob, (ent) => {
        applyDamage(world, ent, 2, { source: $id(world, blob.sourceId), type: TYPE.FIRE })
      })
      const diff = {}
      for (const pos of cellsOf(world, blob)) diff[pos] = -1
      return diff
    }
  },

  // 野火：比默认扩散更快地蔓开，覆盖到的活物受火焰伤害，量烧尽得快（爆发后熄灭）。
  'blob.wildfire': {
    display: { name: '野火', glyph: '≈', unicode: '🔥', color: '#e07040' },
    on_evolve(blob, world) {
      const map = world.curLevel
      affectOccupants(world, blob, (ent) => {
        applyDamage(world, ent, 2, { type: TYPE.FIRE })
      })
      const diff = diffuseDiff(world, blob)
      for (const pos of cellsOf(world, blob)) {
        for (const near of neighbours(map, pos)) {
          if (inCells(map, near) && !tilePropsAt(map, near).solid) diff[near] = (diff[near] ?? 0) + 1
        }
        // 燃烧自身消耗：这一格额外掉量，火头烧完就熄灭。
        diff[pos] = (diff[pos] ?? 0) - 1
      }
      return diff
    }
  },

  // 生命泉：不扩散、不消散，站在上面的活物持续回血。
  'blob.spring': {
    display: { name: '生命泉', glyph: '≈', unicode: '💧', color: '#6ac8e8' },
    on_evolve(blob, world) {
      affectOccupants(world, blob, (ent) => {
        if (ent.hp < ent.maxHp) {
          ent.hp = Math.min(ent.maxHp, ent.hp + 1)
          world.runtime?.log?.(`${ent.kind ?? '生物'} 在生命泉边恢复了一点`)
        }
      })
      return {} // 不扩散，量保持不变，场长期存在。
    }
  }
}
