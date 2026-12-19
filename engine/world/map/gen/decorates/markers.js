import { T } from '../../terrain.js'
import { registerDecorate } from '../registry.js'
import { markRoom } from '../geom.js'

/* 类型：
  registerDecorate('entrance' | 'exit', fn): void
  fn(ctx: GenerationCtx, args: { index?: number }): void —— 在 args.index 指的房间里放 ENTRANCE / EXIT，写入 ctx.entrance / ctx.exit
    'exit' 的 index 默认为 -1（最后一间房）。
*/

registerDecorate('entrance', (ctx, args) => { ctx.entrance = markRoom(ctx, args?.index ?? 0, T.ENTRANCE) })
registerDecorate('exit', (ctx, args) => { ctx.exit = markRoom(ctx, args?.index ?? -1, T.EXIT) })
