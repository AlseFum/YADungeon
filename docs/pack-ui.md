# 内容包、开局参数与界面

在设置的「内容包」页启用「独立示例」，可以只保留地牢核心。新建冒险时选择炼金术士，设定药箱次数；药箱可在行动区打开，取消不花回合，提炼黄金消耗一次药箱和一回合。示例包自带地图、霜纹外观、深层罗盘和结局印章，不依赖原版地牢。局内设置的「玩法参数」可单独关闭药箱余量显示。

参考 [独立示例包](../content/examples/demo/index.js)、[工坊视图](../content/original/ui.js)、[采集与炼制管线](../content/original/alchemy.js)。

## 规则函数与实例钩子

命令里的目标用 ID 表示。执行时从当前世界解析实例，读档后重新查询。规则函数从 `engine/api/content.js` 导入，依次传 `world`、主体、目标和可选参数。直接调用这些函数会执行相应规则，推进玩家回合仍用 `runtime.command`。

```js
import { attack, move, applyDamage, TYPE, give, equip, use } from '../engine/api/content.js'

// 以下调用分别展示参数顺序，彼此独立。
attack(world, attacker, defender) // true 表示已经出手，包含挥空
move(world, actor, to)
const damage = applyDamage(world, defender, 5, { source: attacker, type: TYPE.FIRE })
const sword = give(world, hero, swordArct, { level: 1 })
if (sword) equip(world, hero, sword)
await use(world, hero, wand, { targetCell: 0, usage: 'use' })
```

`give` 创建物品，返回物品或 `null`。`acquireItem(world, char, item, { onOverflow })` 收取已有实例，返回布尔值。`storeInBag` 和 `takeFromBag` 均接收 `(world, char, container, item)`。物品留在世界中时保存 ID，跨读档使用旧实例可能会被拒绝。

角色钩子接收 `(self, world, args)`。`may_act` 可返回布尔值，省略时按存活状态判断。`chooseAction` 提议动作，`performAction(self, world, { action })` 执行裁决后的动作。`on_hurt` 接收的参数含 `amount`、`source`、`type`。管线监听器只接收 `ctx`，在 `ctx.result` 写结果，返回 `STOP` 或 `GOTO` 控制流程。

原版追兵由内容包维护 `state` 与 `lastSeen`。其他包可自行定义状态，也可在 `attack:accuracy` 默认步骤之前设置 `ctx.guaranteedHit = true` 跳过闪避。旧包的 `purposeAction`、`doAction(self, action, world)`、`may_active`、`doAttack`、`doMove`、`doTalk` 和 `proc` 仍可使用。

## 注册与排序

内容包用 `engine/api/content.js` 的 `definePack` 声明。宿主通过 `engine/api/index.js` 的 `registerPack` 注册可信包，再用 `assemble({ manifest })` 选择 ID 列表。Web 的设置页列出已注册的包。注册不会自动启用，默认启用 `core` 和 `original`。Web 游戏需要 `core` 提供英雄。

```js
const extra = definePack({
  id: 'extra', label: '铁匠铺', description: '增加铁匠职业',
  requires: ['core'], after: ['original'], conflicts: ['no-crafting'],
  load() {
    return {
      options: {
        hints: { label: '锻造提示', type: 'boolean', default: true, edit: 'runtime', ui: { slot: 'newRun.rules' } }
      },
      optionPatches: [
        { target: 'core.profession', addChoices: [{ id: 'smith', label: '铁匠' }] }
      ]
    }
  }
})
```

`requires` 必须同时选中，`after` 在对方启用时生效，`conflicts` 排斥同时启用。引擎在执行 `load` 前查错，按依赖顺序加载，同等条件按选择顺序。JS 和 JSON 包共享这些元数据。系统按包追加。全部声明加载完才处理参数补丁、视图引用和挂载排序。监听器的 `order` 只决定同一个事件点内的执行顺序。

设置预览会执行同步装配。保持 `load()` 可重复执行，不要在其中发放物品或修改当前世界。游戏效果放进 System 或生命周期监听器。JS 内容与宿主共享进程，只加载可信代码。

## 参数与存档

局部参数 `hints` 编译为 `extra.hints`。类型支持 `boolean`、`integer`、`number`、`string`、`choice`、`multiple`。每项声明 `default`。`min`、`max` 约束数值、字符数或多选数量，`choices` 是带 `id`、`label`、可选 `description` 的对象数组。

- `edit` 缺省为 `newRun`。`runtime` 还允许局内提交补丁，`preset` 仅由宿主预设，`locked` 固定为默认值。
- `visible` 与 `enabled` 接收布尔值或 `({ options }) => boolean`，`dependsOn` 使用完整参数 ID。条件应当是纯函数。
- `ui.slot` 决定分组，内置 `newRun.hero`、`newRun.world`、`newRun.rules`、`newRun.advanced`。`ui.order` 决定展示顺序。`ui.component` 可选 `cards`、`radio`、`slider`、`switch`、`checkbox`、`textarea` 等。`ui.view` 用完整视图 ID 指定自定义编辑器，使用 `option`、`value`、`values`、`options` 和 `setValue(value)`。草稿此时没有游戏世界。
- 附属包用 `optionPatches` 指向完整 `target`，支持 `addChoices`、`removeChoices`、`min`、`max`、`default`、`lock` 和 `reason`。数值范围取交集，冲突的锁会报错。`lock: false` 固定为关闭。编译后的 `sources` 保留声明和补丁来源。新增职业的实际效果由包自己负责。

```js
const game = assemble({ manifest: ['core', 'demo'] })
game.newRun({ hero: true, seed: 3, options: { 'demo.role': 'alchemist' } })
game.updateOptions({ 'demo.showMeter': false })
await game.command({ type: 'demoDistill', effect: 'gold' })
```

`world.options` 在首层区域权重、尺寸与生成步骤运行前就能读取。`newRun` 接受玩家 `options` 和宿主 `preset`。`resumeRun` 恢复存档值，新参数补默认值，未知键保留。切换内容包在下一次开局或读档生效；Web 将选包偏好和新局默认值单独存放，存档不附带包清单。遇到缺失类型、角色或锁定冲突，恢复原来的内容包后再读档。

## 视图与挂载

`load()` 返回的 `ui.views` 是局部名称到视图的映射。用完整 ID 引用，例如 `original.workshop`。`layout: 'page'` 使用整页，其余自由视图使用普通面板。`ui.slots` 按挂载位置收集数组，元素有局部 `id`、`order`、可选 `visible(ctx)` 和 `render(ctx)` 或 `view`。可向 `hero.tabs`、`hero.stats`、`item.detail`、`hud.meters`、`play.actions` 追加内容。视图也可以用 `{ type: 'slot', name: 'original.workshop.footer' }` 开放自己的挂载位置。

`render(ctx)` 返回节点或节点数组，静态内容也可以用 `node`。布局节点 `row`、`column`、`group`、`grid` 用 `children`，`list` 用 `items` 和 `renderItem`。支持 `view`、`slot`、`divider`、`text`、`icon`、`image`、`progress`、`stat`、`item`、`entity`、`button`、`input`、`select` 和 `toggle`。普通视图可读 `queries`、`options`、`definitions`、`props`，本地状态用 `state`、`setState` 或控件的 `bind`。按钮用 `command` 提交操作，或用 `open` 打开视图。界面不得直接改世界。

```js
async function choose(ctx) {
  if (ctx.payload.recipeId != null) return
  const answer = await ctx.ui.modal({ view: 'original.recipePicker', props: {} })
  if (!answer.ok) return ctx.reject('cancel')
  ctx.intent.recipeId = answer.value
}
```

需要回答时，命令或异步动作通过 `ctx.ui.modal` 请求宿主 `app.modal`。弹窗按钮用 `submit` 返回值，或用 `cancel: true` 取消。等待期间禁止重入。命令检查阶段可 `return ctx.reject(reason, { spendTurn: true })` 罚掉一回合。动作阶段取消无法撤销已经发生的状态变化。无头宿主没有实现弹窗时返回取消，Bot 可以直接传入动作参数。仅浏览页面可从步骤中调用 `ctx.ui.open(viewId, props)`。

## 按标签汇总查询（Facet）

`declareUsage` 现在返回声明。旧包在模块顶层调用它的写法需要迁移到 `load()` 返回的 `facets` 数组。每次内容编译独立收集，多个包可以为同一条查询提供不同标签的贡献。

```js
import { definePack, declareUsage, SUM } from '../../engine/api/content.js'

export const craft = definePack({
  id: 'craft',
  load: () => ({
    facetQueries: { quality: SUM },
    facets: [
      declareUsage('inspectable', 'inspect'),
      { name: 'fine', answers: ['quality'], resolve: () => 2 },
      { name: 'worn', answers: ['quality'], resolve: () => -1 }
    ]
  })
})
```

在系统或视图里调用 `ctx.queries.facet.quality(item)`。对象同时带有 `fine`、`worn` 时结果为 1。`quality.explain(item)` 返回 `{ value, parts }`，各项含贡献标签 `source` 和数值 `value`。可用的合并函数有 `SUM`、`PRODUCT`、`MAX`、`MIN`、`FIRST`、`UNION`，也可传自定义函数。`resolve(obj, params, args, query)` 可用 `args.world` 访问当前世界，返回 `undefined` 表示放弃贡献。静态介绍没有世界，依赖世界的函数应处理这种情况。

`usage` 预置为 `UNION`，只返回标签贡献。完整物品操作用 `usageOf(item, { world, char })` 合并物品自身的 `usage`。自定义动词需提供对应的 `on_<动词>` 实现。静态介绍使用已装配的 `content.arcts.meta(kind, 'intro')`。查询名和标签名在同一装配中分别唯一，一个标签可以用 `answers` 同时回答多个问题。

## 单局成就与主页插槽

在 `load()` 返回的 `achievements` 中声明本包的成就。键自动加上包名前缀。每次事件通过 `check` 时累计一次，或通过 `progress(ctx)` 返回单局进度的绝对值。达到 `target`（默认 1）时记录楼层和回合，同局只解锁一次。

```js
achievements: {
  collector: {
    name: '采集者', description: '本局成功采集三次', icon: 'seed',
    event: 'harvest:after', check: ctx => !!ctx.result, target: 3
  }
}
```

`world.achievements` 随世界存读档，开新局清零。首页的 `title.menu` 接受普通的 `ui.slots` 挂载项，例如 `{ id: 'book', render: () => ({ type: 'button', text: '图册', open: 'extra.book' }) }`。主页视图可以使用 `open`、`close`、`options`、`definitions`、`hasSave` 和 `achievements`。主页只展示当前选包的成就定义，可以调用 `resume()` 继续冒险。暂停菜单通过 `pause.menu` 挂载「本局成就」，局内视图的 `achievements` 包含当前世界的进度和解锁记录。完整示例见 [核心包](../content/core/achievements.js)。

## 材质与贴图

在设置里启用「独立示例」的霜纹外观，开局或读档后按 F2 进入调试器的「材质」页。可按资源名和帧名搜索，点击网格或选择具名帧，预览动画并复制引用。浏览器展示原始图集，静态引用列表不执行选择函数。

包的 `load()` 可以返回以下声明。资源与材质使用局部名，引用使用完整 ID。下例假设包名为 `mine`。

```js
return {
  assets: {
    tiles: {
      type: 'atlas', src: new URL('./tiles.png', import.meta.url).href,
      frameWidth: 16, frameHeight: 16,
      frames: { floor: 0, crack: 1, sign: [32, 0, 12, 10] }
    }
  },
  materials: {
    cave: {
      floor: { variants: ['mine.tiles#floor', 'mine.tiles#crack'], weights: [8, 2] },
      wall: ({ frame }) => `core.tiles#${frame}`
    }
  },
  assetPatches: { 'core.items#stone': 'mine.tiles#sign' }
}
```

- 区域 `material` 可写 `'mine.cave'` 或 `world => 'mine.cave'`。新建一层时求值，保存材质 ID。地形 `visual.texture` 优先，其次按 `visual.material` 或默认地形槽取材质，未指定时沿用拼接帧。墙体和墙檐需要保留 `frame` 的拼接关系。水域材质可用 `waterSheet` 指向 32×32 水面图、`waterShore` 按 `frame` 返回岸线帧，`water` 仍可整格覆盖水面。
- 角色、物品、植物、状态和地面堆使用 `display.texture`。支持字符串、加权变体、同步纯函数。地图传入 `{ world, map, x, y, tile, layer, frame, clock, anim, entity, item }`，按对象类型提供相关字段。UI 的 `layer` 为 `'ui'`，没有坐标，开局前也没有世界。例子见 [示例包的外观](../content/examples/demo/frost.js) 与 [物品定义](../content/original/base-items.js)。不要修改世界或调用游戏随机流。
- `assetPatches` 可替换整图或单帧。函数可返回新引用、变体，返回 `null` 保持原图。整图替换默认传递原帧名。调试器的原图预览绕过补丁。
- `image` 为整图。`atlas` 使用从零开始的行优先编号或 `[x,y,width,height]` 矩形。`sprite` 支持 `film` 指向帧表 JSON，或 `animations: { idle: { frames: [0, 1], fps: 3, loop: true } }`，配合帧宽高。地图动态地形用未带帧号的资源 ID 播放 idle。`ninepatch` 用 `border` 和 `scale` 定义边框。
- UI 的 `image`、按钮和布局节点可以用 `texture`，图标可以直接用完整引用。保留 `glyph` 和 `color` 作为缺图时的回退。浏览器按 URL 复用资源，无头运行只读取声明。

## 自定义结局与战绩

`load()` 的返回对象可包含以下声明（假设包 ID 为 `expedition`）。

```js
{
  endings: {
    retire: {
      name: '平安归来', outcome: 'neutral', description: '你结束了冒险。',
      collect: ({ world }) => ({ gold: world.gold }),
      ui: { stats: [{ key: 'gold', label: '带回金币', unit: '枚' }] }
    }
  },
  endingCollectors: {
    summary: ({ world }) => ({ depth: world.depth })
  }
}
```

动作内用 `ctx.result = ctx.endRun('expedition.retire')` 并 `return STOP`，宿主也可调用 `runtime.endRun(id)`。首次成功返回 true，重入或已结束返回 false。`outcome` 取 `win`、`loss`、`neutral`。结算管线依次经过 `ending:check`、`ending:resolve`、`ending:collect`、`ending:finalize` 和 `ending:finish`。提交时胜利先发 `run:win`，所有结果都发 `run:ended`，恢复快照不重播。收集器同步返回 JSON 数据，独立收集器参与所有结局，结果位于 `ending.extras['expedition.summary']`。

省略 UI 使用默认统计。`ui.stats` 读取 `ending.data`，`ui.view` 指向自定义 `ui.views`。视图读取只读的 `props.ending`、`props.record`、`props.history`（是否回看），不依赖正在运行的世界。默认展示包含 `ending.extra` 插槽，自定义视图可显式加入 `{ type: 'slot', name: 'ending.extra' }`。缺包或视图失败时按历史快照回退。完整示例见 [原版逃脱结局](../content/original/escape.js)。

## 楼梯规则和分层存档

`stairs:check` 建立只读 `from` 和 `dir`（下楼 1，上楼 -1）。在 `stairs:resolve` 正序监听器中改写 `ctx.target` 的 `branch`、`depth` 和 `landing`（`entrance`、`exit` 或格号）。用 `stairs:guard` 负序监听器拦截边界或提交结局。`stairs:leave` 仍可取消，`stairs:change` 校验并提交，随后是 `stairs:enter` 和 `stairs:finish`。系统查询 `stairsHint(world, dir)` 可返回 `{ visible, label }`，Web 从后装配的系统起取第一个有效提示。

Web 将主快照和变更的暂停层写入同一 IndexedDB 事务。`world.levels[key]` 缺失代表尚无暂停层，`null` 代表该层在宿主存储中。宿主实现 `app.loadLevel(key)` 时必须 await 楼梯和便捷换层动作。`runtime.toSnapshot({ omitLevels: true })` 仅导出主快照。分层宿主需要另存楼层，导出独立完整存档时需补齐所有延迟加载的层。普通内存宿主仍可直接使用 `runtime.toSnapshot()`。
