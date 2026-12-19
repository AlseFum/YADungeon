import { createFacets, PRODUCT, SUM, FIRST, UNION } from '../facet.js'

/*
  lib/facet 展示脚本（不是测试）。

  公开入口：
    facets = createFacets({ traitsOf })      一个独立注册表，可同时存在多个
    facets.defineFacet({ name, answers, resolve })
    facets.defineQuery(name, combine)
    query.explain(obj, args)                 值和逐条来源
    facets.audit()                           dangling / empty
    facets.paramsOf(obj, name)               标签上挂的参数

  每个小节都新建一个注册表，互不影响；一节只讲一件事。
  直接运行：

    node test/facet-showcase.js             全部
    node test/facet-showcase.js 4           只跑第四节
    node test/facet-showcase.js --step      每节停一下，回车继续
*/

// ---------------------------------------------------------------- 输出

const fmt = (value) => {
  if (value === undefined) return 'undefined'
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return JSON.stringify(value)
}

const show = (label, value) => {
  console.log(`  ${label} = ${fmt(value)}`)
  return `  ${label} = ${fmt(value)}`
}

const attempt = (label, fn) => {
  try {
    fn()
    show(label, '没抛错')
  } catch (error) {
    show(label, error.message)
  }
}

const steps = []
const step = (title, body) => steps.push({ title, body })

// ---------------------------------------------------------------- 1

step('一、一个 facet，一条查询', () => {
  const facets = createFacets()
  const flammable = facets.defineFacet({
    name: 'flammable',
    answers: ['fireVulnerability'],
    resolve: () => 1.5
  })
  const fireVulnerabilityOf = facets.defineQuery('fireVulnerability', PRODUCT)

  show('没有标签', fireVulnerabilityOf({}))
  show('有 flammable', fireVulnerabilityOf({ traits: ['flammable'] }))
  show('facet 的名字', flammable.name)
  show('空对象的参与数', fireVulnerabilityOf.facets({}).length)

  console.log('  PRODUCT 的中性值是 1：没人贡献 = 1，乘了 1.5 = 1.5，两者分得清。')
})

// ---------------------------------------------------------------- 2

step('二、加第二个贡献者，不动任何旧代码', () => {
  const facets = createFacets()
  facets.defineFacet({ name: 'flammable', answers: ['fireVulnerability'], resolve: () => 1.5 })
  const fireVulnerabilityOf = facets.defineQuery('fireVulnerability', PRODUCT)
  show('先只有易燃', fireVulnerabilityOf({ traits: ['flammable'] }))

  // 之后才加进来的：火焰伤害的代码一行没改，flammable 的定义一行没改。
  facets.defineFacet({ name: 'wet', answers: ['fireVulnerability'], resolve: () => 0.5 })
  show('再加一个湿', fireVulnerabilityOf({ traits: ['flammable', 'wet'] }))

  console.log('  这就是「加一个维度不动调用点」。反过来说：只有一个贡献者时，这套是纯开销。')
})

// ---------------------------------------------------------------- 3

step('三、参数挂在实例上，不在 facet 上', () => {
  const facets = createFacets()
  facets.defineFacet({ name: 'flammable', answers: ['fireVulnerability'], resolve: () => 1.5 })
  facets.defineFacet({
    name: 'wet',
    answers: ['fireVulnerability'],
    resolve: (obj, params) => (params?.soggy ? 0.25 : 0.5)
  })
  const fireVulnerabilityOf = facets.defineQuery('fireVulnerability', PRODUCT)

  const dry = { traits: ['flammable', 'wet'] }
  const soggy = { traits: ['flammable', { name: 'wet', soggy: true }] }
  show('干燥', fireVulnerabilityOf(dry))
  show('湿透', fireVulnerabilityOf(soggy))
  show('paramsOf(wet)', facets.paramsOf(soggy, 'wet'))

  console.log('  同一个 wet，值由实例自己带。这是 traits 里要允许对象形态的唯一理由。')
})

// ---------------------------------------------------------------- 4

step('四、弃权：有标签不等于一定贡献', () => {
  const facets = createFacets()
  facets.defineFacet({ name: 'flammable', answers: ['fireVulnerability'], resolve: () => 1.5 })
  facets.defineFacet({
    name: 'burning',
    answers: ['fireVulnerability'],
    resolve: (obj) => (obj.onFire ? 2 : undefined)
  })
  const fireVulnerabilityOf = facets.defineQuery('fireVulnerability', PRODUCT)

  const calm = { traits: ['flammable', 'burning'] }
  const burning = { traits: ['flammable', 'burning'], onFire: true }
  show('没着火', fireVulnerabilityOf(calm))
  show('着火了', fireVulnerabilityOf(burning))
  show('没着火时的 parts', fireVulnerabilityOf.explain(calm).parts.length)
  show('着火了时的 parts', fireVulnerabilityOf.explain(burning).parts.length)

  console.log('  标签是「参与资格」，resolve 决定「这次算不算」。返回 undefined 就是弃权。')
})

// ---------------------------------------------------------------- 5

step('五、explain：这个值是从哪来的', () => {
  const facets = createFacets()
  facets.defineFacet({ name: 'flammable', answers: ['fireVulnerability'], resolve: () => 1.5 })
  facets.defineFacet({ name: 'wet', answers: ['fireVulnerability'], resolve: () => 0.5 })
  facets.defineFacet({ name: 'oily', answers: ['fireVulnerability'], resolve: () => 4 })
  const fireVulnerabilityOf = facets.defineQuery('fireVulnerability', PRODUCT)

  const entity = { traits: ['flammable', 'wet', 'oily'] }
  const { value, parts } = fireVulnerabilityOf.explain(entity)
  show('合并结果', value)
  for (const part of parts) show(`← ${part.source}`, part.value)

  console.log('  traitValue 只会给你某一层的一个数；explain 给你「谁和谁一起决定了它」。')
})

// ---------------------------------------------------------------- 6

step('六、args：这一次的上下文，不是实体的状态', () => {
  const facets = createFacets()
  facets.defineFacet({ name: 'flammable', answers: ['fireVulnerability'], resolve: () => 1.5 })
  facets.defineFacet({
    name: 'fireproof',
    answers: ['fireVulnerability'],
    resolve: (obj, params, args) => (args?.type === 'fire' ? 0.5 : undefined)
  })
  const fireVulnerabilityOf = facets.defineQuery('fireVulnerability', PRODUCT)

  const armor = { traits: ['flammable', 'fireproof'] }
  show('挨火焰', fireVulnerabilityOf(armor, { type: 'fire' }))
  show('挨物理', fireVulnerabilityOf(armor, { type: 'physical' }))

  console.log('  params 挂在实体上（变得慢），args 每次传（变得快）。')
  console.log('  所以「参与集」可以缓存，「结果」不能 —— 结果依赖 args。')
})

// ---------------------------------------------------------------- 7

step('七、集合查询：usage 是一串动词，不是关键词', () => {
  const facets = createFacets()
  facets.defineFacet({ name: 'use', answers: ['usage'], resolve: () => 'use' })
  facets.defineFacet({ name: 'throwable', answers: ['usage'], resolve: () => 'throw' })
  facets.defineFacet({
    name: 'drinkable',
    answers: ['usage'],
    resolve: (obj, params) => (params?.temperature === 'hot' ? 'sip' : 'drink')
  })
  const usageOf = facets.defineQuery('usage', UNION)

  show('投掷物', usageOf({ traits: ['throwable'] }))
  show('热汤', usageOf({ traits: [{ name: 'drinkable', temperature: 'hot' }] }))
  show('三样都行', usageOf({ traits: ['drinkable', 'throwable', 'use'] }))

  console.log('  现在 item.usage 是手写数组；这里它是从 traits 推出来的，参数还能变出 sip。')
  console.log('  注意顺序是 facet 声明顺序，不是实例 traits 的顺序。')
})

// ---------------------------------------------------------------- 8

step('八、换 combine，不换贡献者', () => {
  const facets = createFacets()
  facets.defineFacet({ name: 'sharp', answers: ['armor'], resolve: () => 2 })
  facets.defineFacet({ name: 'blessed', answers: ['armor'], resolve: () => 5 })
  facets.defineFacet({ name: 'cursed', answers: ['armor'], resolve: () => -1 })

  const armorSum = facets.defineQuery('armor', SUM)
  const entity = { traits: ['sharp', 'blessed', 'cursed'] }
  show('SUM', armorSum(entity))

  const armorFirst = facets.defineQuery('armor', FIRST)
  show('FIRST', armorFirst(entity))
  show('旧闭包仍是 SUM', armorSum(entity))
  show('贡献者没丢', facets.facetsFor(entity, 'armor').length)

  console.log('  「怎么合」和「谁参与」完全解耦：换 combine 不碰 facet，加 facet 不碰查询。')
  console.log('  但 FIRST 的先后是声明顺序，traitValue 是原型链深度 —— 不能直接一对一替换。')
  console.log('  PRODUCT 是浮点连乘，0.1 那种会漂；要精确结算就得自己按整数千分比来。')
})

// ---------------------------------------------------------------- 9

step('九、一个 facet 回答两条 query，值可以不同', () => {
  const facets = createFacets()
  facets.defineFacet({
    name: 'flammable',
    answers: ['fireVulnerability', 'damageType'],
    resolve: (obj, params, args, query) => (query === 'damageType' ? 'fire' : 1.5)
  })
  const fireVulnerabilityOf = facets.defineQuery('fireVulnerability', PRODUCT)
  const damageTypeOf = facets.defineQuery('damageType', FIRST)

  const potion = { traits: ['flammable'] }
  show('fireVulnerability', fireVulnerabilityOf(potion))
  show('damageType', damageTypeOf(potion))
  show('damageType 的参与数', facets.facetsFor(potion, 'damageType').length)

  console.log('  第四个参数是 query 名，不是查询函数：facet 拿不到别的查询，绕不成环。')
  console.log('  一个数一个字符串由同一个 facet 给出 —— 值的长相跟着 query 走。')
})

// ---------------------------------------------------------------- 10

step('十、audit：谁写了没人问，谁问了没人答', () => {
  const facets = createFacets()
  facets.defineFacet({ name: 'ghost', answers: ['nobodyAsks'], resolve: () => 1 })
  facets.defineFacet({ name: 'flammable', answers: ['fireVulnerability'], resolve: () => 1.5 })
  facets.defineQuery('fireVulnerability', PRODUCT)
  facets.defineQuery('nobodyAnswers', PRODUCT)

  const { dangling, empty } = facets.audit()
  show('dangling', dangling)
  show('empty', empty)
  show('queries', facets.queries())
  show('facets', facets.facets())

  console.log('  answers 里把 query 名拼错，不会静默失效 —— 这里是唯一能发现它的地方。')
})

// ---------------------------------------------------------------- 11

step('十一、错误：名字是身份，坏了要当场炸', () => {
  const facets = createFacets()
  facets.defineFacet({ name: 'dup', answers: ['q'], resolve: () => 1 })

  attempt('重名 facet', () => facets.defineFacet({ name: 'dup', answers: ['q'], resolve: () => 2 }))
  attempt('resolve 不是函数', () => facets.defineFacet({ name: 'bad', answers: ['q'], resolve: 42 }))
  attempt('answers 不是数组', () => facets.defineFacet({ name: 'bad', answers: 'q', resolve: () => 1 }))
  attempt('answers 里有空名', () => facets.defineFacet({ name: 'bad', answers: [''], resolve: () => 1 }))
  attempt('空 query 名', () => facets.defineQuery('', PRODUCT))

  console.log('  全在声明期抛，不会拖到某次火焰伤害才算出一个 NaN。')
})

// ---------------------------------------------------------------- 12

step('十二、接引擎：traitsOf 是唯一的那一处', () => {
  // 和 engine/arct/trait.js 的 collectInherited 同一个走法：实例自有 + original + 原型链。
  const engineTraitsOf = (entity) => {
    const out = []
    for (let node = entity; node; node = Object.getPrototypeOf(node)) {
      if (Object.hasOwn(node, 'traits')) out.push(...node.traits)
    }
    return out
  }

  const facets = createFacets({ traitsOf: engineTraitsOf })
  facets.defineFacet({ name: 'flammable', answers: ['fireVulnerability'], resolve: () => 1.5 })
  facets.defineFacet({ name: 'blessed', answers: ['fireVulnerability'], resolve: () => 0.5 })
  const fireVulnerabilityOf = facets.defineQuery('fireVulnerability', PRODUCT)

  // category -> arct -> instance，三层各挂一个标签；实例自己那份是可变的。
  const category = { traits: ['flammable'] }
  const arct = Object.create(category)
  Object.defineProperty(arct, 'kind', { value: 'item.potion', enumerable: true })
  const instance = Object.create(arct)
  instance.traits = ['blessed']

  show('实例看到的标签', engineTraitsOf(instance))
  show('实例', fireVulnerabilityOf(instance))
  show('只有 arct 层', fireVulnerabilityOf(arct))
  show('只有 category 层', fireVulnerabilityOf(category))

  console.log('  lib/facet.js 不 import 引擎，这个 traitsOf 就是全部接线处。')
  console.log('  注意：arct 那一层声明后不可变，实例那一层每次读 —— 缓存就按这条线切。')
})

// ---------------------------------------------------------------- 运行

const argv = process.argv.slice(2)
const wanted = argv.find((arg) => /^\d+$/.test(arg))
const stepping = argv.includes('--step')
const queue = wanted ? [steps[Number(wanted) - 1]].filter(Boolean) : steps

if (queue.length === 0) {
  console.log(`没有第 ${wanted} 节，一共 ${steps.length} 节。`)
  process.exit(1)
}

const pause = stepping && process.stdin.isTTY
if (stepping && !pause) console.log('（stdin 不是 TTY，--step 忽略，直接跑完）\n')

for (const [index, entry] of queue.entries()) {
  console.log(`\n${entry.title}`)
  entry.body()
  if (pause && index < queue.length - 1) {
    const { createInterface } = await import('node:readline/promises')
    const rl = createInterface({ input: process.stdin, output: process.stdout })
    await rl.question('\n  Enter 继续…')
    rl.close()
  }
}

if (!wanted) console.log(`\n  想逐节看：node test/facet-showcase.js <1-${steps.length}> 或加 --step`)