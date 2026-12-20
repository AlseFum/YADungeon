# 内容包的具名 Hook 工厂

## 先试一份 JSON

在标题页选择「设置 → 内容包 → 导入 JSON 内容包」，选取 [点石成金](../content/examples/wait-gold.json)。核对源码后批准，勾选此包、确认保存，开新局后按空格等待一回合，金币增加 2。导入只登记包，不会自动勾选。

**只导入你信任的代码。** JS 工厂在宿主环境执行，可能在预览、装配或读档时运行，不是沙箱。严格模式、空的工厂 `this` 和危险关键词预检都不能保证隔离，错误脚本可能阻塞页面或损坏存档。预检也扫描注释和字符串。不要为了加载脚本降低站点 CSP；不允许动态编译的宿主仍可使用纯数据包。

## JS 提供能力，JSON 引用

JS 包的 `load()` 返回表可包含以下声明（不是放在 `definePack` 的元数据里）：

```js
return {
  hookFactory: {
    'kit.message': ({ args }) => (item, world) => {
      world.runtime.log(args.join(' '))
      return true
    },
    'kit.reward': {
      rules: { amount: { short: 'a' } },
      handler: ({ values }) => ({ world }) => { world.gold += values.amount }
    }
  }
}
```

另一个包可以只提供数据。用 `requires` 指明提供工厂的包，并在清单里同时启用它：

```json
{
  "id": "postcard",
  "requires": ["core", "kit"],
  "item": {
    "item.card": {
      "display": { "name": "明信片" },
      "usage": ["use"],
      "on_use": "kit.message 你好，地牢！"
    }
  },
  "listeners": { "wait:rest": "kit.reward --amount 2" }
}
```

- 沿用 `lib/hook.js` 的全局注册表。名字按原文登记，不自动添加前缀，建议使用 `包名.函数名`。同一个包对象重复装配只注册一次，不同包不能抢占已由内容包登记的名称。停用不注销已注册工厂；移除或替换后重启宿主。不要让工厂捕获某一局的世界。
- 先按依赖逐包执行 `load()`，再注册返回表的工厂，之后处理该表的监听器和原型。不要在同一次 `load()` 内提前手动调用 `arcts.declare()` 引用尚未返回的工厂。
- 原型顶层的 `on_*`、`mount`、`unmount`、`chooseAction`、`performAction`、`may_act`、`may_active`、`canUse` 和 `peek` 支持字符串。原有函数及 `null` 保持原样；`usage`、`desc`、纹理、名称等不作函数解析。监听器继续支持字符串或 `{ "hook": "…", "order": 0 }`。
- 工厂收到 `{ args, values, raw }`，同步返回适合该槽位的**新函数**。位置参数是字符串；`--amount 2`、`-a 2`、`amount=2` 可解析为数值。不要写 `--amount=2`。`rules` 可用 `true`、短开关字符串，或 `{ short, repeat, split }`。不支持嵌套 DSL。

## 受信任的外部 JS

JSON 包在 `hookFactory` 下按名称声明 `{ "handler": "工厂函数表达式", "rules": {}, "signature": "…" }`，后两项可省略。`signatureSource` 是包顶层的公钥标识，不是下载地址，不从包里读取信任根。

宿主使用 `engine/api/index.js` 的 `await installJsonPack(json, { trustedKeys, approve })`，成功返回已经登记的包。纯数据也可以用同步 `registerPack(defineJsonPack(json))`。脚本导入在装配之外进行，不改变同步的 `assemble()`。

1. 先检查所有工厂名称、参数规则和源码危险关键词；审批前不执行工厂。
2. `trustedKeys` 是宿主提供的 `Map<string, CryptoKey>`，默认空。已知来源使用 Web Crypto 验证 Ed25519，任一已提供签名验证失败则拒绝；只有全部通过才跳过确认。
3. 来源未知或缺签时，整包调用一次 `approve({ id, signatureSource, digest, hookFactory })`。只有严格返回 `true` 或解析为 `true` 才批准。没有批准回调默认拒绝。JS 包需要 Web Crypto（浏览器使用 HTTPS 或 localhost）。
4. 网页以完整包的 SHA-256 摘要记录本机批准，变更后不沿用。取消勾选并保存，再移除本地包可清除记录；存档不授予执行权。

### 签名格式

请用导出的 `factoryMessage(spec, name)` 取得待签字节，不要签 `handler` 的字符串哈希。消息是紧凑 JSON 数组 `["yadungeon.hookFactory.v1", name, unsignedSpec]` 的 UTF-8 字节。只移除每个工厂的 `signature`，包括 `signatureSource`、工厂名称、规则及其他包数据在内的其余内容全部保留。对象键递归按 UTF-16 排序，数组保序；授权摘要还包含各签名值。签名为标准带填充 Base64。

```js
import { factoryMessage } from './engine/api/index.js'

// 在发布端执行，privateKey 为发布者自己的 Ed25519 CryptoKey。
spec.signatureSource = 'example-author'
for (const name of Object.keys(spec.hookFactory)) {
  const bytes = await crypto.subtle.sign('Ed25519', privateKey, factoryMessage(spec, name))
  spec.hookFactory[name].signature = Buffer.from(bytes).toString('base64')
}
```

私钥仅留在发布端。签名说明来源和内容一致，不能证明代码安全。
