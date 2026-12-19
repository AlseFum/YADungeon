import { $arct, $id, $mount, arctsOf, canSee, passable, applyDamage, TYPE } from '../../engine/api/content.js'
import { addBlob, amountAt, blobsOf, cellsOf, seedBlob } from '../../engine/arct/index.js'

const kind = 'blob.sentry'
const capacity = 6

export async function deploy(item, world, char, pos) {
  const map = world.curLevel
  if (!passable(map, pos) || map.entities[pos] || !map.visible[pos]) {
    world.runtime.log?.('请选择视野内可通行的空格')
    return false
  }
  const existing = blobsOf(world, kind).find(b => amountAt(world, pos, b.id))
  if (existing) {
    const left = amountAt(world, pos, existing.id)
    if (left >= capacity) {
      world.runtime.log?.('哨卫已充满能量')
      return false
    }
    addBlob(world, existing, pos, Math.min(3, capacity - left))
  } else {
    const ward = seedBlob(world, $arct(world, kind), pos, 3)
    ward.sourceId = char.id
    ward.due = world.runtime.scheduler.now + 1
    $mount(arctsOf(world), kind, ward, world.runtime)
  }
  item.charges--
  world.runtime.log?.(`${existing ? '补充哨卫能量' : '部署哨卫'}，法杖剩余 ${item.charges} 发`)
  return true
}

// 每个哨卫独立调度，格子上的场强就是剩余攻击次数。
export const sentry = {
  display: { name: '哨卫', glyph: '◆', color: '#cf93ff', texture: 'original.wands#sentry' },
  on_evolve(blob, world) {
    const [pos] = cellsOf(world, blob)
    if (pos == null) return {}
    const map = world.curLevel
    let closest = Infinity
    let target
    for (const id of Object.values(map.entities)) {
      const mob = $id(world, id)
      if (!mob?.kind?.startsWith('mob.') || mob.hp <= 0 || mob.id === blob.sourceId) continue
      const dx = pos % map.width - mob.pos % map.width
      const dy = Math.floor(pos / map.width) - Math.floor(mob.pos / map.width)
      const distance = dx * dx + dy * dy
      if (distance < closest && canSee(map, pos, mob.pos, 5)) {
        closest = distance
        target = mob
      }
    }
    if (!target) return {}
    applyDamage(world, target, 3, { source: $id(world, blob.sourceId), type: TYPE.MAGIC })
    const left = amountAt(world, pos, blob.id) - 1
    world.runtime.log?.(left ? `哨卫释放魔力，剩余 ${left} 次` : '哨卫释放最后一道魔力，消散了')
    return { [pos]: -1 }
  }
}
