import { ROOMS, registerLayout } from '../registry.js'
import { num } from '../../../../../lib/expr.js'
import { carve } from '../geom.js'
import { defaultSpecs, placeRect, resolveSize } from '../rooms/_shared.js'

/* 类型：
  registerLayout('rooms', fn): void
  fn(ctx: GenerationCtx, args: any): void —— 逐房 placeRect 落位后 carve，写入 ctx.rooms
    args.pad 控制房间距（默认 1），args.tries 是每房的落位尝试次数。
  Cell = Room & { spec: any, flags: string[] }
*/

registerLayout('rooms', (ctx, args) => {
  const rng = ctx.stream('layout:rooms')
  const specs = ctx.roomSpecs.length ? ctx.roomSpecs : defaultSpecs(ctx, args, rng)
  const pad = args.pad ?? 1
  const tries = Math.max(1, Math.floor(num(args.tries, ctx, 80, rng)))
  const cells = []
  for (const rs of specs) {
    const def = ROOMS.get(rs.type) ?? ROOMS.get('standard')
    const size = resolveSize(rs.size, def?.size)
    let room = placeRect(ctx, cells, size, pad, rng, tries)
    let type = rs.type
    let spec = rs
    // 内容房型放不下时回退成普通房，别让整层少一间、甚至丢掉关键设施。
    if (!room && rs.type !== 'standard') {
      room = placeRect(ctx, cells, size, pad, rng, tries)
      if (room) {
        type = 'standard'
        spec = { type, size: rs.size }
      }
    }
    // 记录实际尝试（包括隐式房间、失败和回退），不再次抽尺寸。
    ctx.trace?.placement(rs, room, type)
    if (!room) continue
    room.type = type
    room.spec = spec
    room.flags = spec.flags ?? []
    carve(ctx.map, room)
    cells.push(room)
  }
  ctx.rooms = cells
})
