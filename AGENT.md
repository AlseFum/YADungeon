# AGENT.md

## 先读

- 分层：`lib/` 是零依赖机制，不 import `engine/` `content/` `web/`，模块清单和契约见 [lib/README.md](lib/README.md)；
  `engine/` 把机制接进世界；
  `content/` 声明内容（kind / arct / category / hook 函数 / 内容包），可以调 engine 的 API，但 engine 里只有
  `engine/api/index.js` 的 `assemble` 装配入口认识 `content/`，别的生产模块不许反向依赖。
  内容包通过 `engine/api/content.js`、`engine/api/ports.js` 和 `engine/arct/` 使用引擎能力。
- `engine/api/`：对外接口。`index.js` 是装配与浏览器/Bot 入口，`content.js` 是内容包入口，
  `ports.js` 是宿主端口，`query.js` 是只读查询，`save.js` 负责快照，`command.js` 是命令常量。
- `engine/arct/`：实体模型与原型链；`engine/facet/`：标签查询的编译与使用；`engine/packs/`：内容包声明与编译；
  `engine/runtime/`：Runtime 对象、生命周期与内核机制（调度、随机、行动、伤害、特效队列）；
  `engine/systems/`：内建游戏系统与命令路由；`engine/world/`：世界状态、引用、地图生成。
- 浏览器与 Bot 通过 `engine/api/` 使用引擎。Web 只有 `web/session/` 直接引用引擎，组件和渲染器从
  `web/session/engine.js` 获取查询和事件接口。世界状态以 engine 为准，玩家操作走 `runtime.command`，不直接改 world。
- `content/` 目录：`core.js` 与 `original/` 是默认启用的正式内容包；`examples/demo/`
  是只依赖 `core` 的独立示例包（外观、药箱、深层与结局测试），与 `original` 互不依赖。
  默认 manifest 是 `['core', 'original']`。
  `original` 是十层内容：敌人池和深度缩放在 `regions.js` / `spawn.js`，Boss 在 `bosses.js`，
  商店在 `shop.js`，饱食/经验/护甲在 `survival.js`，扩展装备和消耗品在 `expanded-items.js` / `artifacts.js`。
  范围与差异见 [docs/original.md](docs/original.md)。
- Web 侧：`web/session/` 会话与桥接，`web/render/` 地图绘制与资源加载，`web/components/` 通用组件，
  `web/panels/` 面板，`web/screens/` 页面，`web/styles/` 样式。
  本地存档在 IndexedDB 中固定四个并行槽位，每槽独立保存快照和快捷栏；冒险历史全局共享，
  只读取当前格式，不迁移旧存档。入口和槽选择在 `web/session/save.js`、`lifecycle.js`。
  角色生命用 `hp` / `maxHp`，原版固定减伤用 `damageReduction`。
- 文档：[docs/pack-ui.md](docs/pack-ui.md) 是内容包、参数、界面、成就与材质的开发指南；
  [docs/README.md](docs/README.md) 是文档索引。

## 内容系统

- JS 原型链为 instance → arct → category → 父 category。`arct.original` 是独立引用，标签和
  `traitValue()` 查询会显式访问它。读档 / 换层后由 `attachInstances` 按 `kind` 恢复原型和挂载。
- `mount` 和 `unmount` 在声明时分别按自身、同类别 original、category 的顺序确定。`mount: null`
  关闭挂载。`spawnEntity` 只创建数据，运行中放置完成后调用 `$mount`，生成期由 `attachInstances` 统一挂载。
- `traits` 是标签，不是数据袋：有效标签是整条链的并集。反应参数（`burnTo`、`igniteChance` 这类）是
  普通字段，用 `traitValue()` 沿同一条链取，不要塞进 `traits`，也不要另起 `traitsData`。
- 内容包在 `definePack({ id, label, description, requires, after, conflicts, load })` 中声明依赖等元数据；
  manifest 仍是按顺序的包 ID 数组，`resolveManifest` 在 `load()` 前做依赖排序与冲突检查。
  `assemble({ manifest })`、`newRun({ manifest })`、`resumeRun(snapshot, { manifest })` 都走同一套重组。
- `load()` 返回的表：arct 类别、`systems`、`listeners`、`regions`、`loot`、`options`、`optionPatches`、
  `ui: { views, slots }`、`facetQueries`、`facets`、`assets`、`materials`、`assetPatches`、`achievements`。
  除 `listeners`、`systems`、`ui`、`options`、`facets`、`assets` 等有专门合并/编译语义外，
  其余表走 `mergers` 或后写覆盖。
- facet：机制在 `lib/facet.js`，接入引擎的查询在 `engine/facet/`（`usage.js` 与 `compile.js`）。
  内容包在 `load()` 里声明 `facets` / `facetQueries`，按会话编译，运行期通过
  `ctx.queries.facet.<名称>` 或 `runtime.queries.facet` 读取。`declareUsage(name, ...verbs)` 返回 Facet 声明。
  不要把引擎查询塞回 `arct/`，也不要让 `engine/arct/index.js` 转手导出 facet 助手。
- 跨 trait 的查询用 facet 写：一个 trait 名最多对应一个 facet（重复 `defineFacet` 会抛错）；
  要回答多条 query 就写多个 `answers` + `resolve(obj, params, args, query)`。
- `usage` 是 UNION 查询：标签自己贡献动词（`throwable` → `throw`、`food` → `eat`）；
  `usageOf(item, { world, char })` 把字段声明和标签贡献并起来。
- System：`defineSystem({ name, fields, queries, commands, actions, listeners, asyncActions, batches, bind, perform })`。
  `actions` 和 `commands` 都是 `[事件点, 默认步骤]` 的步骤数组；`commands` 必须有同名 action。
  动作在 `runtime.actions.<system>.<action>`、查询在 `runtime.queries.<system>.<query>`；
  `ctx` 上有 `runtime/world/queries/actions/ui/result` 以及系统 bind 的字段。
- 行动管线（`engine/runtime/action.js`）和伤害管线（`engine/runtime/damage.js`）同样跑在 `runtime.bus` 上。
- 资源：内容包声明 `assets`（`image` / `atlas` / `sprite` / `ninepatch`）、`materials`、`assetPatches`；
  对象用 `display.texture`，地形用 `visual.texture` / `visual.material`，区域的 `material` 在建图时求值并存入地图。
  资源函数接收 `{ world, map, x, y, tile, layer, frame, clock, anim, entity, item }`，不得修改世界或消耗随机流。
- 开局参数：`options` 声明类型/范围/默认值/`edit`/`ui` 等，`optionPatches` 做跨包增改与锁定；
  有效值在生成首层之前写入 `world.options`，`newRun` 接收 `options`，`resumeRun` 恢复存档值。
- 成就：`achievements` 声明 `name/description/icon/event/check/progress/target`；进度存于
  `world.achievements`，随局存读档，新局清零（没有跨局 Profile）。
- UI：`ui.views` 声明页面，`ui.slots` 挂到宿主位置（`title.menu`、`pause.menu`、`hero.tabs`、`hero.stats`、
  `item.detail`、`hud.meters`、`play.actions`，以及内容包自己的插槽）。宿主在 Web 侧渲染声明式节点；
  等待式交互用 `ctx.ui.modal({ view, props })`，由宿主的 `app.modal` 回答。

## 命令

- `npm test`：全量测试（`node --test "**/__test__/*.test.js"`）。
- `npm run bot -- --seed 3`：无头机器人跑一局；`npm run bot:test`：回归 seed 1–5。
- `npm run build:web` / `npm run dev:web`：浏览器前端（唯一的界面）。
- 线上：`https://152.136.119.107:5013/`，对应 process-keeper 里的 `yadungeon-web`
  （`vite preview` 读 `dist/`，Caddy 5013 → 127.0.0.1:4013）。改完前端在
  `/home/ubuntu/process-keeper` 里 `node bin/pk.js reload yadungeon-web` 重跑 `build:web`，不用重启；
  日志用 `node bin/pk.js logs yadungeon-web`。

## 测试

- 测试跟着被测目录走：`engine/__test__/`、`engine/arct/__test__/`、`engine/api/__test__/`、`engine/facet/__test__/`、
  `engine/packs/__test__/`、`engine/world/map/gen/__test__/`、`content/original/__test__/`、`lib/__test__/`、
  `web/render/__test__/`、`web/session/__test__/`、`scripts/__test__/` —— 用例和 showcase 都放在被测模块旁边的 `__test__/`。
- `test/` 只放便利函数（`helpers.js`：搭世界、找空位、取英雄），不放具体用例；测试从这里 import。

## 风格

- 无分号、2 空格、单引号；签名注释写成 `// name(args): 返回`；长文件用 `// ---- 小节 ----` 分隔。
- 只在本来就要动的文件里顺手统一，不单开「风格化」提交。

## 提交

- 一次改动一个提交，不要拆成几个；提交信息用英文 conventional commit，只写标题。
- 提交前跑 `npm test`；动了 `web/` 要重新 build 再确认。
- 设计层面的新增（新机制、新字段、新常量、新配置）先说清楚是提议，不要当成既定方案直接写进代码。

## 之后渐进式地：把不产出对象的函数改成箭头函数

- 判定：不构造、不返回新对象/实例的函数（纯计算、谓词、取值、转换、格式化、log 这类）写成箭头函数。
  产出对象/实例的（工厂、构造器、`createXxx` / `spawnXxx` / `ScopedRNG` 这种）保持 `function`，不要动。
- 渐进式：不要为这条规则单开一轮全量重构。只在本来就要动的文件里顺手改，改到哪算哪；
  不要为了统一而重排无关代码，也不要单独造一个「箭头函数化」的提交。
- 边界：
  - 只改声明形式，函数名、参数、返回值、注释、导出名都不变；调用点一律不动。
  - 不能用箭头的别硬换：需要 `arguments`、`new`、`prototype`、`function*`，或依赖声明提升的。
  - 对象字面量方法、class 方法、arct category 里的 `create` / `make` / `mount` / `meta` 保留原写法。
- 拿不准就留着；这条规则可以慢慢来，不改也能跑。
