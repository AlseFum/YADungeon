// 注册表：按名字登记 / 查找房间、layout、decorate 定义。
// pack 可在 import 期调用 register* 扩展；内置项在各自的类型文件里注册。
import { num } from '../../../../lib/expr.js'

/* 类型：
  registerRoom(name: string, def: RoomDef): RoomDef
  registerLayout(name: string, fn: LayoutFn): LayoutFn
  registerDecorate(name: string, fn: DecorateFn): DecorateFn
  roomNames(): string[]
  layoutNames(): string[]
  decorateNames(): string[]
  lookup(table: Map<string, any>, kind: string, name: string): any
  RoomDef = { size?: any, paint?: (ctx: GenerationCtx, room: Room) => void,
              special?: { kind: string, hidden?: boolean, locked?: boolean },
              ports?: any, fill?: any, handler?: (ctx: GenerationCtx, args: any) => void }
  LayoutFn / DecorateFn = (ctx: GenerationCtx, args: any) => void
*/

const ROOMS = new Map()
const LAYOUTS = new Map()
const DECORATES = new Map()

// 默认房间 handler：读 count，往 ctx.roomSpecs 推 count 份 spec。
// args 是 room 步的参数；除 room/count 外的字段全部透传到房间（size/fill/flags/自定义…）；
// flags 归一成数组，方便后续按 flag 选房。
function roomHandler(type, def) {
  return (ctx, args) => {
    const rng = ctx.stream(`room:${type}`)
    const count = Math.max(0, Math.floor(num(args.count, ctx, 1, rng)))
    const { room: _r, count: _c, flags, ...rest } = args
    const extra = flags == null ? rest : { ...rest, flags: Array.isArray(flags) ? flags : [flags] }
    for (let i = 0; i < count; i++) ctx.roomSpecs.push({ type, ...extra })
  }
}

// registerRoom(name: string, def: RoomDef): RoomDef
export function registerRoom(name, def) {
  const entry = { ...def, handler: def.handler ?? roomHandler(name, def) }
  ROOMS.set(name, entry)
  return entry
}
// registerLayout(name: string, fn: LayoutFn): LayoutFn
export function registerLayout(name, fn) { LAYOUTS.set(name, fn); return fn }
// registerDecorate(name: string, fn: DecorateFn): DecorateFn
export function registerDecorate(name, fn) { DECORATES.set(name, fn); return fn }

// roomNames(): string[]
export const roomNames = () => [...ROOMS.keys()]
// layoutNames(): string[]
export const layoutNames = () => [...LAYOUTS.keys()]
// decorateNames(): string[]
export const decorateNames = () => [...DECORATES.keys()]

// lookup(table: Map<string, any>, kind: string, name: string): any
export function lookup(table, kind, name) {
  const entry = table.get(name)
  if (!entry) throw Error(`未知${kind}：${name}`)
  return entry
}

// 供 gen 内部各类型模块读取，不对外导出。
// ROOMS / LAYOUTS / DECORATES: Map<string, RoomDef | LayoutFn | DecorateFn>
export { ROOMS, LAYOUTS, DECORATES }
