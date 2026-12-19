import { Category, declareCategory } from '../category.js'
import { entityCategory } from '../entity.js'
import { itemCategory } from '../item.js'
import { ArctScope } from '../scope.js'
import { $mount } from '../../world/ref.js'

/*
  engine/arct 展示脚本（不是测试）。

  公开入口都在 ArctScope：
    scope.declare(categoryName, kind, spec)
    scope.create(kind, fields, ...)
    $mount(scope, kind, instance, runtime)
    scope.meta(kind, require, ...)

  只加载 entity / item，不碰 char / blob，因此不依赖 engine 外层的
  constant.js / action / map。直接运行：

    node test/engine-arct-showcase.js
*/

// ================================================================ 1. Category

declareCategory(entityCategory)
declareCategory(itemCategory)

// 新类别：没写的 create / norm / mount / meta 沿 base 继承。
const projectileCategory = declareCategory({
  category: 'projectile',
  base: entityCategory,
  mount(arct, instance, runtime) {
    return runtime.scheduler.addEntity(instance, (actor) => actor.spend(1))
  },
  meta(arct, require, ...args) {
    const inherited = entityCategory.meta(arct, require, ...args)
    if (!inherited) return null
    const meta = { ...inherited, category: 'projectile' }
    if (require === 'intro') meta.speed = arct.speed ?? 1
    return meta
  },
  display: { ...entityCategory.display, glyph: '→' }
})

console.log('一、Category')
console.log('  已注册类别      =', [...Category.keys()])
console.log('  projectile.base =', projectileCategory.base.category)
console.log('  projectile 原型 =', Object.getPrototypeOf(projectileCategory).category)
console.log('  继承 create     =', projectileCategory.create === entityCategory.create)

// ================================================================ 2. declare

const scope = new ArctScope()

const arrow = scope.declare('projectile', 'projectile.arrow', {
  speed: 2,
  display: { name: '箭', glyph: '→', color: '#dddddd' },
  on_hit() {
    return 'hit'
  }
})

// original 只是引用，不拷贝字段；这里的 on_hit 自己显式调 arrow 的钩子。
const fast = scope.declare('projectile', 'projectile.fast', {
  original: 'projectile.arrow',
  speed: 5,
  display: { name: '疾箭' },
  on_hit(arct) {
    return `${arrow.on_hit(arct)}+fast`
  }
})

console.log('\n二、scope.declare')
console.log('  已声明 arct     =', [...scope.keys()])
console.log('  取回同一个      =', arrow === scope.get('projectile.arrow'))
console.log('  arct 原型       =', Object.getPrototypeOf(fast).category)
console.log('  arct.norm       =', fast.norm)
console.log('  fast.original   =', fast.original === arrow)
console.log('  fast.display    =', fast.display)
console.log('  fast.on_hit     =', fast.on_hit(fast))

// ================================================================ 3. create

const inst1 = scope.create('projectile.fast', { pos: 3 })
const inst2 = scope.create('projectile.fast', { pos: 4 })

console.log('\n三、scope.create')
console.log('  实例 1          =', { kind: inst1.kind, pos: inst1.pos, speed: inst1.speed })
console.log('  实例 2          =', { kind: inst2.kind, pos: inst2.pos, speed: inst2.speed })
console.log('  实例原型是 arct =', Object.getPrototypeOf(inst1) === fast)

// ================================================================ 4. mount

const scheduled = []
const runtime = {
  world: {},
  scheduler: {
    addEntity(entity, act) {
      scheduled.push({ kind: entity.kind, act })
      return { id: entity.kind }
    }
  }
}
const actor = $mount(scope, 'projectile.fast', inst1, runtime)

console.log('\n四、$mount')
console.log('  actor           =', actor)
console.log('  scheduler       =', scheduled.map((entry) => entry.kind))

// ================================================================ 5. meta

console.log('\n五、scope.meta')
console.log('  intro           =', JSON.stringify(scope.meta('projectile.fast', 'intro')))
console.log('  hooks           =', JSON.stringify(scope.meta('projectile.fast', 'hooks')))

// ================================================================ 6. arct 自己的 create

scope.declare('projectile', 'projectile.special', {
  create(arct, fields) {
    const instance = entityCategory.create(arct, fields)
    instance.special = true
    return instance
  }
})
const special = scope.create('projectile.special', { pos: 5 })

console.log('\n六、arct 自己的方法')
console.log('  special         =', { kind: special.kind, pos: special.pos, special: special.special })

// ================================================================ 7. item

const coin = scope.declare('item', 'item.coin', {
  value: 3,
  tags: ['currency'],
  on_use() {}
})
const coins = scope.create('item.coin', { quantity: 2 })

console.log('\n七、item 类别')
console.log('  实例            =', { kind: coins.kind, quantity: coins.quantity, value: coins.value })
console.log('  intro           =', JSON.stringify(scope.meta('item.coin', 'intro')))
console.log('  hooks           =', JSON.stringify(scope.meta('item.coin', 'hooks')))
