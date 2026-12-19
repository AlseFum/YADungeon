# Constant fields

Every constant in the old `constant.js` was just a string key. This file replaces it.

## Serialized world fields

| Key | Meaning |
| --- | --- |
| `entities` | entity table |
| `items` | item table |
| `levels` | suspended floors |
| `curLevel` | current floor |
| `nextIdSeq` | id allocator |
| `now` | clock (mirror of `scheduler.now`, written through each tick) |
| `rng` | rng state |
| `gold` | run gold |
| `depth` | current depth |
| `branch` | current branch |
| `identification` | identified kinds |
| `loot` | loot exhaustion |
| `challenges` | run modifiers |
| `stats` | run stats |
| `gameOver` | lost |
| `win` | won |
| `amulet` | amulet taken |
| `sealed` | boss seal |
| `bossRewards` | boss kills |
| `heroId` | hero entity id |
| `hungerRate` | hunger rate |
| `name` | save name |
| `savedAt` | save time |

## Runtime world fields (non-enumerable)

| Key | Meaning |
| --- | --- |
| `system` | scheduler |
| `nextId` | id allocator fn |
| `pendingIntent` | current intent |
| `runtime` | owning runtime |
| `vfx` | vfx queue |
| `scopedRng` | cached rng root |
| `manifest` | content manifest |

## Bus

| Key | Meaning |
| --- | --- |
| `bus` | game-facing bus |
| `hooks` | compiled content hooks |

## Entity scheduling

| Key | Meaning |
| --- | --- |
| `due` | next action time |
| `actPriority` | same-tick priority |
| `order` | registration order |

## Char

| Key | Meaning |
| --- | --- |
| `belongings` | backpack + equipment slots |

## Other

| Key | Meaning |
| --- | --- |
| `bagCapacity` | bag size |
| `runId` | run id |
| `identities` | possibly a typo for identification |

## Hook signatures

All hooks receive the instance first and `world` second.

### char

- `purposeAction(char, world) -> intent | null` (required)
- `doAction(char, action, world) -> bool | Promise` (required)
- `may_active(char, world, {}) -> { active, certain }`
- `on_bump(char, world, { actor })`
- `on_hurt(char, world, { amount, source })`
- `on_death(char, world, { source })`
- `on_vanish(char, world, {}) -> false` keeps the char
- `attackable: false` rejects it as an attack target

### item

- `on_use` / `on_<usage>(item, world, { char, targetId, targetCell, usage })`
- `canUse(item, world, { char, usage }) -> string | undefined` 先于命令提交，返回提示语即拒绝且不消耗回合
- `projectile: { color }` 投掷/发射物的弹道颜色，`throwEffect` 发 `shot` 事件时读它（缺省用 `display.color`）
- `on_equip(item, world, { char })`
- `on_unequip(item, world, { char }) -> false` keeps it equipped
- `on_<react>(item, world, args)`
- `tryStack(item, world, args)`
- `on_create` / `on_destroy(item, world, args)`

### heap

- `on_create(heap, world)`
- `on_drop(heap, world, { item, ...args }) -> false` rejects
- `peek(heap, world) -> itemId`
- `on_pickup(heap, world, { actor, item, take })`
- `on_open(heap, world, { actor, transform })`
- `on_event(what, heap, world, { ...args, dispatchItems, transform })`
- `on_exhaust(heap, world)`
- `locked: bool | (heap, world, { actor }) -> bool`

### blob

- `on_evolve(blob, world, { cur, next })`
- `on_cell(blob, world, { cell, value })`

### plant

- `on_activate(plant, world, { char, ... })` (required)
- `on_plant(plant, world, {})`
- `on_wither(plant, world, args)`

### status

- `on_tick(status, world, { char, actor })` (required)
- `on_attach(status, world, { char })`
- `on_detach(status, world, { char })`
- `on_adjudicate(status, world, { char, action, runtime }) -> false | action` (optional)
  在裁决阶段拦截 / 替换宿主的动作：`false` 吞掉这次行动（回合照常消耗），返回对象则替换动作。

### entity

Any `on_*` hook is optional.

## Pack aliases

- `purpose` -> `purposeAction`
- `action` -> `doAction`
- `tryStack`
- `peek`
- any `on_*` may be a named hook string

## arct 挂载生命周期

- `mount(arct, instance, runtime) -> Actor | null` 在实例接入运行时时调用。声明时优先使用自身函数，其次沿用同类别 `original` 的策略，最后使用类别默认函数。显式写 `mount: null` 可跳过挂载。
- 自定义挂载可以调用 `arct.defaultMount(arct, instance, runtime)` 复用声明时保存的类别默认函数。返回 `null` 时也会保留挂载记录，重复调用 `$mount` 不会再次执行钩子。
- `unmount(arct, instance, runtime)` 在移除实例、离开楼层或替换世界时释放额外资源。引擎随后移除实例 ID 对应的调度项。挂载失败时也会尝试清理，钩子应能处理只完成了部分初始化的情况。
