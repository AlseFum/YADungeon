// original 包覆盖 blob.fire：保留 core 的短时火焰，另外补两条地形反应。
//   1. 水格把火熄掉（水边 / 浅滩房间）；
//   2. 火格与八邻里的木栅、高草变成灰地（炭芽、火露、炸弹都能清障）。
// blob.wildfire 仍由 core 提供，不参与随机生成。
import { $id, TYPE, applyDamage, tilePropsAt } from '../../engine/api/content.js'
import { amountAt, cellsOf } from '../../engine/arct/index.js'
import { burnTerrain } from './actions.js'

import { sentry } from './ward.js'

export const BLOBS = {
  'blob.sentry': sentry,
  'blob.fire': {
    // core 已经声明过这个 kind；overrides 让重新声明不报警，并把行为换成本包的版本。
    overrides: true,
    ttl: 2,
    display: { name: '火焰', glyph: '≈', unicode: '🔥', color: '#e07040' },
    on_evolve(blob, world) {
      const map = world.curLevel
      const diff = {}
      for (const pos of cellsOf(world, blob)) {
        // 水格：火被浇灭，不再伤到站在水里的人。
        if (tilePropsAt(map, pos).liquid) {
          diff[pos] = -amountAt(world, pos, blob.id)
          continue
        }
        const target = $id(world, map.entities[pos])
        if (target && target.hp > 0) {
          applyDamage(world, target, 2, { source: $id(world, blob.sourceId), type: TYPE.FIRE })
        }
        burnTerrain(world, pos)
        diff[pos] = -1
      }
      return diff
    }
  }
}
