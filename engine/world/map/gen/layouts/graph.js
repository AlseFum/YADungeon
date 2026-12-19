import { ROOMS, registerLayout } from '../registry.js'
import { carve } from '../geom.js'
import { defaultSpecs, resolveSize } from '../rooms/_shared.js'
import { topology } from './_shared.js'

/* 类型：
  layoutGraph(ctx: GenerationCtx, args: any): void
    注册名 'graph'（见 ./index.js）。按 args.method 取 topology 骨架，
    逐房 carve 落位并写 ctx.rooms / ctx.edges，走廊留给 link 阶段。
  Cell = Room & { spec: any, flags: string[] }
*/

// layoutGraph(ctx: GenerationCtx, args: any): void
function layoutGraph(ctx, args) {
  const rng = ctx.stream('layout:graph')
  const method = args.method ?? 'loop'
  const specs = ctx.roomSpecs.length ? ctx.roomSpecs : defaultSpecs(ctx, args, rng)
  const n = specs.length
  const { pos, edges } = topology(method, n, ctx.width, ctx.height, rng)
  const cells = []
  for (let i = 0; i < n; i++) {
    const rs = specs[i]
    const def = ROOMS.get(rs.type) ?? ROOMS.get('standard')
    const size = resolveSize(rs.size, def?.size)
    const w = Math.min(ctx.width - 2, rng.intRange(size.w[0], size.w[1]))
    const h = Math.min(ctx.height - 2, rng.intRange(size.h[0], size.h[1]))
    const x = Math.max(1, Math.min(ctx.width - w - 1, pos[i].x - Math.floor(w / 2)))
    const y = Math.max(1, Math.min(ctx.height - h - 1, pos[i].y - Math.floor(h / 2)))
    const room = { x, y, w, h, type: rs.type, spec: rs, flags: rs.flags ?? [] }
    carve(ctx.map, room)
    cells.push(room)
  }
  ctx.rooms = cells
  // 拓扑边交给 link 阶段连接（按 ports 连走廊 + 放门），layout 只负责落位/挖地。
  ctx.edges = edges
}

registerLayout('graph', layoutGraph)
