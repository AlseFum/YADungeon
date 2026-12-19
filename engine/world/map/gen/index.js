/*
  生成 DSL（规则层）：把“一层怎么造”写成一串有序 step，由 buildMap 解释执行。
  region 用 `steps`（Step[] 或 (world) => Step[]）声明；没有时用 map/index.js 的 DEFAULT_STEPS。
  区域选择与尺寸不在这里：runtime 选好 region、算好 size 与 steps 之后直接交给 createMap。

  本目录只放生成机制：step 解释、注册表、几何、内置房型/layout、地形表。
  内容型 pass / 房型由内容层自己 registerRoom / registerDecorate，引擎不提供。

  阶段（作者只写 room / layout / decorate，fn 可插任意位置）：
    room   声明房间清单（类型/数量/尺寸/参数）
    layout 落位 + 挖地（+ graph 的拓扑边）；定 entrance/exit
    fill   [内部] 逐房 paint 内部、生成 ports、登记 specials
    link   [内部] 按 ports 连走廊 + 在用到的 port 外侧放门（route: pair/cross）
    decorate 关卡级 / 跨房 pass（地形微调、全局内容等）
  fill / link 由 buildMap 在 layout 之后自动执行；fill 拆成 shape（paint/ports/specials）
  与 content（房内 fill）两拍，出入口在两者之间定，内容因此会避开楼梯。

  ================================================================
  step 形态（恰好一个类别键）：
    { room: 'cave', count: 3, ... }        // 声明
    { layout: 'rooms', ... }               // 唯一
    { decorate: 'patch', ... }             // pass
    (ctx) => { ... }  或  { fn: (ctx) => {} } // 逃生舱
    顶层顺序：room -> layout -> decorate；fn 不受约束。validateSteps 会整体先校验。

  ================================================================
  通用参数（room / layout / decorate 的 args 都可用）：
    num 值：number | [min,max] | {min,max} | 公式字符串 | (ctx) => number
            公式变量 depth/branch/width/height，函数 floor/ceil/round/abs/min/max/sqrt/pow。
    rooms 选择器（selectRooms）：
            'all' | 'a..b'（含端点，负数从末尾）| '@flag' / '!@flag' | [索引,...] | (rooms, ctx) => rooms
    flags：string 或 string[]；room 步里会被归一成数组，挂在 room.flags，可用 '@flag' 选房。
    ports：连接口。单个或数组，可为函数 (ctx, room) => 值。取值：
            'n'|'s'|'e'|'w'            该边中点
            { side, at }               at∈[0,1] 沿边定位
            { x, y } 或 cell 号        具体格（不在边界会夹到最近边）
            归一成 room.ports = [{ pos, x, y, dir }]；spec / 房型 def / 房型登记的 prefabPorts 三处合并去重。

  ================================================================
  rooms：{ room: <type>, count?, ...其余字段 }

  count  房间数量（num，默认 1）；room 步会展开成 count 份 { type, ...其余字段 }。
         除 `room` / `count` 外的字段全部透传到房间 spec（size/flags/ports/fill/自定义…）。

  内置房型（registerRoom 在各自文件注册）：
    standard  medium  内部填 EMPTY，保留门/楼梯
    cave      large   元胞自动机洞穴 + 十字保连通
    maze      medium  回溯法完美迷宫，门接进迷宫
    secret    small   standard + special { kind:'secret', hidden:true }
    locked    medium  standard + special { kind:'locked', locked:true }
    reward    medium  standard + special { kind:'reward' }
    shop      large   standard + special { kind:'shop' }

  内容 pack 可在 import 期继续 registerRoom（core/dungeon 的 ratnest/shrine/vault/
  armory/library/kitchen/garden/prison/forge/camp/traproom/arena 就是这么加的）；
  引擎只认注册名，不认具体房型。

  room 步常用字段：
    size    'small'|'medium'|'large' | { w, h } / { width, height }
            w/h 是数字=定死该边，[min,max]=范围。缺省用房型 size，再缺省 medium。
    flags   string | string[]（落在 room.flags）
    ports   见上；被 link 用到的口外侧会放门。
    fill    单个或一串 decorate / fn step，只作用于本房、随机按房间隔离。

  自定义房型：registerRoom(name, def)，def 字段：
    size    默认尺寸（同 room 步 size）
    paint   (ctx, room) => void            画内部（结构）
    special { kind, hidden?, locked? }     登记到 map.specials 并挂 room.special
    ports   (ctx, room) => ports | ports   房型默认连接口（paint 后求值）
    fill    decorate/fn step 或数组         房型默认房内内容
    handler (ctx, args) => void            覆盖默认“room 步 → roomSpecs”的逻辑

  ================================================================
  layouts：{ layout: <name>, ... }（只能有一步；没写 room 步时 layout 自造标准房）

  rooms  参数：
    entrance / exit  出入口所在房间索引（默认 0 / -1）。楼梯落在该房“可达”的格上
                     （中心被结构围死时自动退到最近的、旁边可通行的空格）。
    exit             也可传 (ctx) => 房间索引，在入口确定后按实际落位选择。
    pad              房间间距（默认 1）
    tries            落位尝试次数（num，默认 80）；放不下的房间会被丢弃
    order            房间连接顺序：'seq'（默认）| 'mst'
    style            走廊走向：'l'（默认，先横后竖）| 'vertical'
    无 room 步时的兜底：count（默认 7）、w/h 或 width/height、size

  graph  参数：
    method           拓扑：'loop'（默认）| 'grid' | 'line' | 'branches' | 'figure8'
    entrance / exit  同 rooms
    无 room 步时的兜底：count、size

  ================================================================
  link（内部，不是 author step）：route 由 layout 步参数控制
    route:'pair'（默认）  按顺序/MST（或 graph 的 ctx.edges）逐对连接，走廊允许交叉；
                          优先用两端 ports，没有 port 的一端退回房间中心。
    route:'cross'         地图中央挖十字主干，各房用 port 引支路接进去。
    门只在“被用到的 port”外侧那格生成；没有 port 的房间只接走廊、不放门。
    走廊会绕开房间内部（BFS 避让），不会挖坏房间里的结构。

  ================================================================
  decorates：{ decorate: <name>, ... }（关卡级/跨房 pass）

    patch     tile（必填）、rooms（默认 'all'）、seeds（或 count，默认 1）、size（默认 6）
              在选中房间做游走式铺地。
    pillars   tile（默认 'WALL'）、rooms（默认 '1..'）、spacing（默认 3）、chance（默认 1）
              按网格摆柱子。
    paint     tile（必填）、rooms（默认 'all'）、every（每 n 格）或 chance（默认 0）
              逐格替换地形。
    entrance  index（默认 0）  手动覆盖入口（默认已由 layout 的 entrance 决定）。
    exit      index（默认 -1） 手动覆盖出口。

  ================================================================
  ctx 字段（map/index.js 的 createMap 构造，贯穿 buildMap）：
    world / map / rng / depth / branch / width / height / vars / stream(name)
    roomSpecs   room 步产物，元素 { type, ...其余 step 参数 }
    rooms       layout 产物，元素 { x, y, w, h, type, spec, flags, ports, special? }
    edges       graph 的拓扑边（房间索引对），交给 link
    entrance/exit  出入口格索引

  随机：每步用 ctx.stream(name) 的命名子流（depth:branch:name），互不干扰；
        房内 fill 再按房间打标，各房随机隔离。

  三张注册表可扩展：registerRoom / registerLayout / registerDecorate（JS pack import 期注册即可）。

  类型：
    evaluate(source: string, vars?: Record<string, number>): number
    num(value: any, ctx: GenerationCtx, fallback?: number, rng?: Rng): number
    selectRooms(selector: RoomSelector | null | undefined, ctx: GenerationCtx): Room[]
    registerRoom(name: string, def: RoomDef): RoomDef
    registerLayout(name: string, fn: LayoutFn): LayoutFn
    registerDecorate(name: string, fn: DecorateFn): DecorateFn
    roomNames(): string[]
    layoutNames(): string[]
    decorateNames(): string[]
    buildMap(ctx: GenerationCtx, steps: Step[]): void
    randomSteps(rng: Rng): Step[]
    validateSteps(steps?: Step[] | null): void
    Step = { room?: string, layout?: string, decorate?: string, fn?: StepFn, ...其余参数透传 }
    StepFn = ((ctx: GenerationCtx) => void) | { run: (ctx: GenerationCtx) => void }
    RoomDef = { size?: any, paint?: (ctx: GenerationCtx, room: Room) => void,
                special?: { kind: string, hidden?: boolean, locked?: boolean },
                ports?: any, fill?: any, handler?: (ctx: GenerationCtx, args: any) => void }
    LayoutFn / DecorateFn = (ctx: GenerationCtx, args: any) => void
    RoomSelector = 'all' | 'a..b' | '@flag' | '!@flag' | number[] | ((rooms: Room[], ctx: GenerationCtx) => Room[])
*/

// 触发内置类型注册（副作用）。新增类型文件后，在对应 */index.js 追加 import 即可。
import './rooms/index.js'
import './layouts/index.js'
import './decorates/index.js'

// 对外 API：外界只从这里访问，勿直接 import gen/ 内部模块。
// evaluate(source: string, vars?: Record<string, number>): number
// num(value: any, ctx: GenerationCtx, fallback?: number, rng?: Rng): number
export { evaluate, num } from '../../../../lib/expr.js'
// selectRooms(selector: RoomSelector | null | undefined, ctx: GenerationCtx): Room[]
export { selectRooms } from './select.js'
// registerRoom(name: string, def: RoomDef): RoomDef
// registerLayout(name: string, fn: LayoutFn): LayoutFn
// registerDecorate(name: string, fn: DecorateFn): DecorateFn
// roomNames(): string[]
// layoutNames(): string[]
// decorateNames(): string[]
export { registerRoom, registerLayout, registerDecorate, roomNames, layoutNames, decorateNames } from './registry.js'
// buildMap(ctx: GenerationCtx, steps: Step[]): void
// randomSteps(rng: Rng, options?: { mobs?: string[] }): Step[]
// validateSteps(steps?: Step[] | null): void
export { buildMap, randomSteps, validateSteps } from './build.js'
