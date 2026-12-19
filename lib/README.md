# lib

零依赖机制层：这里只放与游戏无关、可独立测试的小机制，不 import `engine/`、`content/`、`web/`。
游戏词汇（角色、伤害、物品、地牢）属于 `engine/` 和 `content/`，不要写进 `lib/`。

每个模块旁边有对应测试：`lib/__test__/`；`facet-showcase.js` 是示例，不会作为测试执行。

## 模块

| 文件 | 职责与契约 |
|---|---|
| `pool.js` | 分类权重池。`plan(pool, state, options)` 查看候选，`draw(pool, state, rng, options)` 返回 `{ kind, state }`。条目权重为 `weight` 或 `weight(ctx)`，每次抽中扣 `reduce`，也可通过 `options.weightAt(entry, drew, ctx)` 自定义。类别 `reset` 为正时按次数重置，显式指定 `reset: 0` 的类别耗尽时可返回 `fallback`。 |
| `pipeline.js` | 事件总线与管线：`createBus`、`on`、`emit`、`run`、`runAsync`、`STOP`、`GOTO`。数据只走 `ctx`，返回值只认控制信号；`on` 的 `order` 决定同一事件点内的顺序；同步路径遇到异步监听器直接抛错，需用 `runAsync`。 |
| `facet.js` | 多贡献者汇总：`createFacets({ traitsOf })` 生成独立的 facet / query 注册表；`defineFacet` 声明「带某个 trait 的对象回答哪些 query」，`defineQuery(name, combine)` 声明合并方式（`SUM`、`PRODUCT`、`MAX`、`MIN`、`FIRST`、`UNION`），`audit()` 报告悬空 / 空查询。 |
| `hook.js` | 具名钩子的函数 ↔ 字符串往返：`register` 登记工厂，`stringToFn` / `fnToString` 做引用转换，`dumpFields` / `loadFields` / `dumpTable` / `loadTable` 负责带钩子实例的存档字段。依赖 `argparse.js`。 |
| `argparse.js` | 命令行 / 参数文本内核：`tokenize` 处理引号与反斜杠，`parseOptions` 解析长选项、短选项、开关、`key=value` 与位置参数。 |
| `expr.js` | 声明式数值：`evaluate(expr, vars)` 求纯算术公式；`num(value, ctx)` 处理数字、区间、`{min,max}`、公式字符串和函数，随机取 `ctx.rng`。只认算术，不认游戏常量。 |
| `each.js` | 统一遍历数组、Map、Set、普通对象或单值；回调 `(value, key)`，返回 `false` 时提前停止，返回原集合。 |
| `guard.js` | 开发期字段写入守卫：`createGuard(strict)` / `guardFields` 用 Proxy 拦截未声明的字段赋值；生产构建不包装。 |
| `hidden.js` | `define_hidden(target, name, value, { writable })`：挂不枚举字段，不进序列化和对象枚举。 |
| `resolve.js` | `resolveValue(value, args, fallback)`：字段既可以写成值，也可以写成 `(...args) => 值`；结果为空时回退 `fallback`。 |
| `type.js` | 基础类型谓词：`isString`、`isNonEmptyString`、`isFunction`、`isObject`（非空、非数组）、`isBoolean`、`isNumber`、`isPromise`。 |

## 约定

- 只做机制，不做规则：判断、组合、解析、执行顺序；不读内容表，不碰 `world`。
- 依赖只能指向 `lib/` 内部，避免循环。
- 声明写错时直接抛错（通常是 `TypeError` / `Error`），不要悄悄吞掉；只有明确约定的地方才回退。
- 新模块：一个文件一个主题，测试放 `lib/__test__/<name>.test.js`，在 README 的表格里补一行。
- 归档或废弃的代码不要留在这里；需要时从 git 历史里找。
