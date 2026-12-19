import { registerRoom } from '../registry.js'
import { paintStandard } from './standard.js'

/* 类型：本文件无导出，import 即向 ROOMS 注册 'locked'。
  RoomDef = { size: 'medium', paint: (ctx: GenerationCtx, room: Room) => void, special: Special }
  Special = { kind: 'locked', locked: true }
*/

registerRoom('locked', { size: 'medium', paint: paintStandard, special: { kind: 'locked', locked: true } })
