import { isBoolean, isFunction, isNonEmptyString, isObject, isString } from '../../lib/type.js'

const types = ['boolean', 'integer', 'number', 'string', 'choice', 'multiple']
const edits = ['newRun', 'runtime', 'preset', 'locked']
const modes = ['newRun', 'runtime', 'resume', 'draft']
const hasChoices = def => def.type === 'choice' || def.type === 'multiple'
const copyValue = value => Array.isArray(value) ? [...value] : value
const sameValue = (a, b) => a === b || (Array.isArray(a) && Array.isArray(b) &&
  a.length === b.length && a.every((value, i) => value === b[i]))

// ---- 声明和补丁共用的约束 ----

// valueError(def, value): 合法时返回 null，草稿可据此回退，不吞掉条件函数的异常。
const valueError = (def, value) => {
  const allowed = id => def.choices.some(choice => choice.id === id)
  let size = value
  switch (def.type) {
    case 'boolean': return isBoolean(value) ? null : '应为布尔值'
    case 'integer':
      if (!Number.isInteger(value)) return '应为整数'
      break
    case 'number':
      if (!Number.isFinite(value)) return '应为有限数值'
      break
    case 'string':
      if (!isString(value)) return '应为字符串'
      size = value.length
      break
    case 'choice': return allowed(value) ? null : `不可选择 ${value}`
    case 'multiple':
      if (!Array.isArray(value)) return '应为多选数组'
      if (new Set(value).size !== value.length) return '多选项重复'
      for (const id of value) if (!allowed(id)) return `不可选择 ${id}`
      size = value.length
      break
  }
  if (size < def.min) return `不能小于最小值 ${def.min}`
  if (size > def.max) return `不能大于最大值 ${def.max}`
  return null
}

const checkValue = (def, value, field = '') => {
  const error = valueError(def, value)
  if (error) throw new Error(`参数 ${def.id} ${field}${error}`)
}

// 各包的范围取交集，较宽的补丁不会放松已有约束。
const restrictRange = (def, spec, where) => {
  for (const key of ['min', 'max']) {
    if (!Object.hasOwn(spec, key)) continue
    const value = spec[key]
    if (def.type === 'boolean' || def.type === 'choice') throw new Error(`${where} 不支持 ${key}`)
    if (!Number.isFinite(value) || (def.type !== 'number' && !Number.isInteger(value)) ||
        ((def.type === 'multiple' || def.type === 'string') && value < 0)) {
      throw new Error(`${where} 的 ${key} 范围无效`)
    }
    def[key] = key === 'min' ? Math.max(def.min ?? value, value) : Math.min(def.max ?? value, value)
  }
  if (def.min > def.max) throw new Error(`${where} 范围冲突，最小值大于最大值`)
}

const addChoices = (def, choices, where, removed) => {
  if (!hasChoices(def) || !Array.isArray(choices)) throw new Error(`${where} 选项 choices 无效`)
  for (const choice of choices) {
    if (!isObject(choice) || !isNonEmptyString(choice.id)) throw new Error(`${where} 缺少选项 id`)
    if (removed?.has(choice.id)) throw new Error(`${where} 选项 ${choice.id} 已被禁止`)
    if (def.choices.some(item => item.id === choice.id)) throw new Error(`${where} 选项 ${choice.id} 重复`)
    def.choices.push({ label: choice.id, description: '', ...choice })
  }
}

function declare(pack, key, spec) {
  const id = `${pack}.${key}`
  if (!isNonEmptyString(key) || key.includes('.')) throw new Error(`${id} 应使用局部参数名`)
  if (!isObject(spec) || !types.includes(spec.type)) throw new Error(`${id} 参数类型无效`)
  const { type, edit = 'newRun', label = key, description = '', ui = {}, dependsOn = [] } = spec
  if (!edits.includes(edit)) throw new Error(`${id} 编辑方式 edit 无效`)
  if (!isObject(ui)) throw new Error(`${id} 的 ui 应为对象`)
  if (!Array.isArray(dependsOn) || !dependsOn.every(isNonEmptyString)) throw new Error(`${id} 的 dependsOn 应为参数 id 数组`)
  for (const name of ['visible', 'enabled']) {
    if (name in spec && !isBoolean(spec[name]) && !isFunction(spec[name])) throw new Error(`${id} 的 ${name} 应为函数或布尔值`)
  }
  const def = {
    id, type, label, description, default: copyValue(spec.default), choices: [], edit,
    ui: { ...ui }, dependsOn: [...dependsOn], visible: spec.visible, enabled: spec.enabled,
    sources: [pack], reason: spec.reason
  }
  if (Object.hasOwn(spec, 'lock')) def.lock = copyValue(spec.lock)
  else if (edit === 'locked') def.lock = copyValue(def.default)
  if (Object.hasOwn(spec, 'choices')) addChoices(def, spec.choices, id)
  restrictRange(def, spec, id)
  return def
}

const applyPatch = (def, patch, pack, removed) => {
  const where = `${pack} 对 ${def.id} 的补丁`
  if ('addChoices' in patch) addChoices(def, patch.addChoices, where, removed)
  if ('removeChoices' in patch) {
    if (!hasChoices(def) || !Array.isArray(patch.removeChoices)) throw new Error(`${where} 的 removeChoices 无效`)
    for (const id of patch.removeChoices) {
      if (!removed.has(id) && !def.choices.some(choice => choice.id === id)) throw new Error(`${where} 未知选项 ${id}`)
      removed.add(id)
    }
    def.choices = def.choices.filter(choice => !removed.has(choice.id))
  }
  restrictRange(def, patch, where)
  if ('default' in patch) def.default = copyValue(patch.default)
  if ('lock' in patch) {
    if (Object.hasOwn(def, 'lock') && !sameValue(def.lock, patch.lock)) {
      throw new Error(`${where} 与 ${def.sources.join('、')} 的锁定值冲突`)
    }
    def.lock = copyValue(patch.lock)
  }
  if ('reason' in patch && ('lock' in patch || !Object.hasOwn(def, 'lock'))) def.reason = patch.reason
  def.sources.push(pack)
}

// 只在处理依赖时使用拓扑顺序，定义表仍按包和声明顺序展示。
function dependencyOrder(defs) {
  const done = new Set()
  const path = new Set()
  const ordered = []
  const visit = def => {
    if (done.has(def.id)) return
    if (path.has(def.id)) throw new Error(`参数循环依赖：${[...path, def.id].join(' → ')}`)
    path.add(def.id)
    for (const id of def.dependsOn) {
      if (!Object.hasOwn(defs, id)) throw new Error(`${def.id} 依赖未知参数 ${id}`)
      visit(defs[id])
    }
    path.delete(def.id)
    done.add(def.id)
    ordered.push(def)
  }
  for (const def of Object.values(defs)) visit(def)
  return ordered
}

// compileOptions(declarations): { [完整 id]: 参数定义 }。所有声明就位后，再按包顺序应用补丁。
export function compileOptions(declarations = []) {
  const defs = {}
  const removed = new Map()
  if (!Array.isArray(declarations)) throw new TypeError('参数声明应为按包排列的数组')
  for (const declaration of declarations) {
    if (!isNonEmptyString(declaration?.pack)) throw new TypeError('参数声明缺少来源包 id')
    const { pack, options = {} } = declaration
    if (!isObject(options)) throw new Error(`${pack} 的参数声明 options 无效`)
    for (const [key, spec] of Object.entries(options)) {
      const def = declare(pack, key, spec)
      if (Object.hasOwn(defs, def.id)) throw new Error(`重复声明参数 ${def.id}`)
      defs[def.id] = def
    }
  }
  for (const { pack, optionPatches = [] } of declarations) {
    if (!Array.isArray(optionPatches)) throw new Error(`${pack} 的 optionPatches 应为数组`)
    for (const patch of optionPatches) {
      const id = patch?.target
      if (!isNonEmptyString(id) || !Object.hasOwn(defs, id)) throw new Error(`${pack} 补丁指向未知参数 ${id}`)
      if (!removed.has(id)) removed.set(id, new Set())
      applyPatch(defs[id], patch, pack, removed.get(id))
    }
  }
  for (const def of dependencyOrder(defs)) {
    checkValue(def, def.default, '默认值')
    if (Object.hasOwn(def, 'lock')) checkValue(def, def.lock, '锁定值')
  }
  return defs
}

// ---- 生效值 ----

const condition = (rule, options) => isFunction(rule) ? Boolean(rule({ options })) : rule ?? true

// optionState(def, values): 当前玩家能否看到、编辑此参数。局内另需检查 edit === 'runtime'。
export function optionState(def, values) {
  const visible = condition(def.visible, values)
  const enabled = visible && !Object.hasOwn(def, 'lock') && def.edit !== 'locked' && def.edit !== 'preset' &&
    condition(def.enabled, values)
  return { visible, enabled }
}

// resolveOptions(defs, values, { mode, current, preset }): 完整生效值。values 是玩家输入，读档时是存档值。
export function resolveOptions(defs = {}, values = {}, { mode = 'newRun', current = {}, preset = {} } = {}) {
  if (!modes.includes(mode)) throw new Error(`未知参数解析模式 ${mode}`)
  if (!isObject(values) || !isObject(current) || !isObject(preset)) throw new Error('参数值应为对象')
  const draft = mode === 'draft'
  const runtime = mode === 'runtime'
  const resume = mode === 'resume'
  if (!draft && !resume) {
    for (const id of [...Object.keys(values), ...Object.keys(preset)]) {
      if (!Object.hasOwn(defs, id)) throw new Error(`未知参数 ${id}`)
    }
  }

  // 先构造完整候选表，条件可读取后声明的参数。旧存档中已卸载包的字段跟着当前值继续保存。
  const result = resume ? { ...current, ...values } : runtime ? { ...current } : {}
  const base = {}
  for (const def of Object.values(defs)) {
    const { id } = def
    const locked = Object.hasOwn(def, 'lock')
    let initial = Object.hasOwn(preset, id) ? preset[id] : def.default
    if ((runtime || resume) && Object.hasOwn(current, id)) initial = current[id]
    if (locked) initial = def.lock
    if (draft && valueError(def, initial)) initial = def.default
    base[id] = initial
    const supplied = Object.hasOwn(values, id)
    let value = supplied ? values[id] : initial
    if (locked && supplied && (runtime || !sameValue(value, def.lock))) {
      if (!draft) throw new Error(`参数 ${id} 已锁定${def.reason ? `：${def.reason}` : ''}`)
      value = def.lock
    }
    if (runtime && supplied && def.edit !== 'runtime') throw new Error(`参数 ${id} 不允许在局内修改`)
    if (draft) {
      if (valueError(def, value)) value = initial
    } else checkValue(def, value, resume ? '存档值' : '')
    result[id] = copyValue(value)
  }

  // 读档恢复合法旧值；禁用只限制玩家修改。草稿先修复上游，再判断下游是否仍可编辑。
  if (resume) return result
  const ordered = draft ? dependencyOrder(defs) : Object.values(defs)
  // 条件函数还可能读取未写在 dependsOn 中的参数。每项至多回退一次，直到没有新禁用项。
  let repaired
  do {
    repaired = false
    for (const def of ordered) {
      const { id } = def
      if (!Object.hasOwn(values, id) || (!runtime && sameValue(result[id], base[id]))) continue
      if (optionState(def, result).enabled) continue
      if (!draft) throw new Error(`参数 ${id} ${def.edit === 'preset' ? '只能由预设指定' : '已禁用，不能修改'}`)
      result[id] = copyValue(base[id])
      repaired = true
    }
  } while (repaired)
  return result
}
