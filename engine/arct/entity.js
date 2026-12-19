import { isNonEmptyString, isObject } from '../../lib/type.js'
import { $unmount, ENTITY, mark, mountArct } from '../world/ref.js'
import { normalizeTraits, traitsOf } from './trait.js'

/*
  entity 是 arct 家族的根类别：实例的 __proto__ 指向 arct，arct 的 __proto__ 指向类别。
  因此实例读不到的字段会落到 arct，再落到类别链；钩子只写在 arct 里，类别不接管生命周期。

  Category 的五个成员：
    create(arct, fields)                建实例
    norm(spec)                          声明期校验 / 归一化
    mount(arct, instance, runtime)      把实例挂到运行时；返回 Actor 或 null
    meta(arct, require, ...args)        按 require 描述（intro / hooks / ……）
    display                             类别默认展示对象（arct 没写 display 时兜底）
*/

// 实例的原型指向 arct —— 实例读不到的字段就从这里落到 arct，再落到 category。
// 实例的持久身份只有自有的 kind；读档时按 kind 找回 arct 再挂一次（见 attachInstances）。

// createInstance(arct: any, fields?: any): any
export function createInstance(arct, fields = {}) {
  // traits 是实例自己的新增标签；继承部分由 traitsOf / hasTrait 沿 arct 链解析。
  const traits = normalizeTraits(Object.hasOwn(fields, 'traits') ? fields.traits : null, `${arct.kind}: traits`) ?? []
  const instance = { ...fields, traits, kind: arct.kind }
  Object.setPrototypeOf(instance, arct)
  return instance
}

export const entityCategory = {
  category: 'entity',
  base: null,
  create: createInstance,
  norm(spec) {
    const kind = spec?.kind
    if (!isNonEmptyString(kind)) throw new TypeError(`invalid entity kind: ${kind}`)
    if (spec.display != null && !isObject(spec.display)) {
      throw new TypeError(`${kind}: display must be an object`)
    }
    return spec
  },
  // 静态实体默认无需调度。
  mount() { return null },
  meta(arct, require, ...args) {
    if (require === 'hooks') {
      return {
        category: 'entity',
        kind: arct.kind,
        hooks: Object.keys(arct).filter((name) => name.startsWith('on_'))
      }
    }
    if (require !== 'intro') return null
    return { category: 'entity', kind: arct.kind, display: arct.display ?? null, traits: [...traitsOf(arct)] }
  },
  display: { glyph: '?', unicode: '?', color: '#cccccc' }
}

// ===== about entity instance =====
export function spawnEntity(world, arct, fields = {}) {
  const traits = normalizeTraits(Object.hasOwn(fields, 'traits') ? fields.traits : null, `${arct.kind}: traits`) ?? []
  const entity = { ...fields, traits, id: world.nextId(), kind: arct.kind }
  Object.setPrototypeOf(entity, arct)
  mark(entity, ENTITY)
  world.entities ??= {}
  world.entities[entity.id] = entity
  return entity
}

// 已持有 arct 的调用方也走同一个挂载入口。
export function mountEntity(world, arct, instance) {
  return mountArct(arct, instance, world.runtime)
}

export function removeEntity(world, entity) {
  $unmount(entity, world.runtime)
  delete world.entities[entity.id]
  const pos = entity.pos
  const raw = Number.isInteger(pos) ? world.curLevel?.entities?.[pos] : null
  if (raw === entity || raw === entity.id) delete world.curLevel.entities[pos]
}
