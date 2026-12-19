import { registerRoom } from '../registry.js'
import { paintStandard } from './standard.js'

/* 类型：本文件无导出，import 即向 ROOMS 注册 'secret'。
  RoomDef = { size: 'small', paint: (ctx: GenerationCtx, room: Room) => void, special: Special }
  Special = { kind: 'secret', hidden: true }
*/

registerRoom('secret', { size: 'small', paint: paintStandard, special: { kind: 'secret', hidden: true } })
