// 内置 decorate 汇总：import 即注册。新增 decorate 在此追加一行。
import './paint.js'
import './patch.js'
import './pillars.js'
import './markers.js'

/* 类型：本文件无导出，import 即向 DECORATES 注册
  'paint' / 'patch' / 'pillars' / 'entrance' / 'exit'。
  DecorateFn = (ctx: GenerationCtx, args: any) => void
*/
