// 表现层朝向：只根据已发生的位移/攻击事件翻转精灵，不写回世界。
import { xOf } from '../session/engine.js'

export const FACE_RIGHT = 1
export const FACE_LEFT = -1

// 水平位移决定朝向；纯上下移动保留上一次朝向。
export function applyFacing(facing, map, event) {
  if (!facing || !map || !event || event.visible !== true) return facing
  if (event.type === 'moved') {
    const { entityId, from, to } = event
    if (!Number.isInteger(entityId) || !Number.isInteger(from) || !Number.isInteger(to)) return facing
    const dx = xOf(map, to) - xOf(map, from)
    if (dx) facing.set(entityId, dx < 0 ? FACE_LEFT : FACE_RIGHT)
  } else if (event.type === 'attack') {
    const { actorId, actorCell, cell } = event
    if (!Number.isInteger(actorId) || !Number.isInteger(actorCell) || !Number.isInteger(cell)) return facing
    const dx = xOf(map, cell) - xOf(map, actorCell)
    if (dx) facing.set(actorId, dx < 0 ? FACE_LEFT : FACE_RIGHT)
  }
  return facing
}
