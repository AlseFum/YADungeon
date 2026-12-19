// 房间选择器：生成 DSL 的 rooms 字段。认 ctx.rooms 与 room.flags，属于地图生成层；
// 通用公式求值与数值参数归一化在 lib/expr.js。
import { isFunction, isString } from '../../../../lib/type.js'

/* 类型：
  selectRooms(selector: RoomSelector | null | undefined, ctx: GenerationCtx): Room[]
  RoomSelector = 'all' | 'a..b' | '@flag' | '!@flag' | number[] | ((rooms: Room[], ctx: GenerationCtx) => Room[])
*/

// 'all' | 'a..b' | '@flag'（含该 flag）| '!@flag'（不含）| [i,...] | (rooms,ctx)=>rooms。
// selectRooms(selector: RoomSelector | null | undefined, ctx: GenerationCtx): Room[]
export function selectRooms(selector, ctx) {
  const rooms = ctx.rooms
  if (selector == null || selector === 'all') return rooms.slice()
  if (isFunction(selector)) return selector(rooms, ctx)
  if (isString(selector) && (selector.startsWith('@') || selector.startsWith('!@'))) {
    const exclude = selector.startsWith('!@')
    const flag = exclude ? selector.slice(2) : selector.slice(1)
    return rooms.filter((room) => (room.flags ?? room.spec?.flags ?? []).includes(flag) !== exclude)
  }
  if (Array.isArray(selector)) return selector.map((i) => rooms[i < 0 ? rooms.length + i : i]).filter(Boolean)
  const range = /^(-?\d*)\.\.(-?\d*)$/.exec(selector)
  if (range) {
    const start = range[1] === '' ? 0 : Number(range[1])
    const end = range[2] === '' ? rooms.length - 1 : Number(range[2]) < 0 ? rooms.length + Number(range[2]) : Number(range[2])
    return rooms.slice(Math.max(0, start), end + 1)
  }
  throw Error(`无法解析房间选择器：${selector}`)
}
