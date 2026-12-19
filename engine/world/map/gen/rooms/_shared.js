// room 表共用件：尺寸档位、落位、默认清单（各房型的内部绘制在各自文件里）。
import { num } from '../../../../../lib/expr.js'
import { overlap } from '../geom.js'
import { isString } from '../../../../../lib/type.js'

/* 类型：
  SIZE_CLASSES: Readonly<Record<'small' | 'medium' | 'large', { w: [number, number], h: [number, number] }>>
  resolveSize(spec: any, fallback: any): RoomSize
  placeRect(ctx: GenerationCtx, cells: Room[], size: RoomSize, pad: number, rng: Rng, tries: number): Room | null
  defaultSpecs(ctx: GenerationCtx, args: any, rng: Rng): RoomSpec[]
  RoomSize = { w: [number, number], h: [number, number] }
  RoomSpec = { type: string, size?: any, ...其余 step 参数 }
*/

const SIZE_CLASSES = {
  small: { w: [3, 5], h: [3, 4] },
  medium: { w: [4, 7], h: [3, 5] },
  large: { w: [6, 9], h: [4, 6] }
}

// 尺寸统一归一成 [min, max] 范围：数组原样，数字归为 [n, n]，缺省取档位。
function sizeRange(value, fallback) {
  if (value == null) return fallback
  return Array.isArray(value) ? value : [value, value]
}

// size 可为：档位名 'small'|'medium'|'large'，或 { w, h }。
// w/h 接受精确数字（= 定死该边长）或 [min, max]（范围）。
// resolveSize(spec: any, fallback: any): RoomSize
export function resolveSize(spec, fallback) {
  if (spec == null) spec = fallback
  if (spec == null) spec = 'medium'
  if (isString(spec)) return SIZE_CLASSES[spec] ?? SIZE_CLASSES.medium
  return {
    w: sizeRange(spec.w, SIZE_CLASSES.medium.w),
    h: sizeRange(spec.h, SIZE_CLASSES.medium.h)
  }
}

// placeRect(ctx: GenerationCtx, cells: Room[], size: RoomSize, pad: number, rng: Rng, tries: number): Room | null
export function placeRect(ctx, cells, size, pad, rng, tries) {
  for (let t = 0; t < tries; t++) {
    const w = rng.intRange(size.w[0], size.w[1])
    const h = rng.intRange(size.h[0], size.h[1])
    if (ctx.width - w - 2 < 1 || ctx.height - h - 2 < 1) return null
    const room = { x: rng.intRange(1, ctx.width - w - 2), y: rng.intRange(1, ctx.height - h - 2), w, h }
    if (cells.some((other) => overlap(other, room, pad))) continue
    return room
  }
  return null
}

// 没写 room step 时，layout 自己造标准房。
// defaultSpecs(ctx: GenerationCtx, args: any, rng: Rng): RoomSpec[]
export function defaultSpecs(ctx, args, rng) {
  const count = Math.max(1, Math.floor(num(args.count, ctx, 7, rng)))
  return Array.from({ length: count }, () => ({ type: 'standard', size: args.size }))
}
