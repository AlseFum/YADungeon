// 内置房间类型汇总：import 即注册。新增房间在此追加一行。
import './standard.js'
import './cave.js'
import './maze.js'
import './secret.js'
import './locked.js'
import './reward.js'
import './shop.js'

/* 类型：本文件无导出，import 即向 ROOMS 注册
  'standard' / 'cave' / 'maze' / 'secret' / 'locked' / 'reward' / 'shop'。
  RoomDef = { size?: any, paint?: (ctx: GenerationCtx, room: Room) => void,
              special?: Special, ports?: any, fill?: any, handler?: (ctx: GenerationCtx, args: any) => void }
*/
