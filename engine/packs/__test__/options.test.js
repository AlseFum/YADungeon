import test from 'node:test'
import assert from 'node:assert/strict'
import { compileOptions, optionState, resolveOptions } from '../options.js'

const flag = { type: 'boolean', default: false }
const level = { type: 'integer', min: 1, max: 9, default: 5 }
const choices = [{ id: 'a', label: '甲', description: '第一项' }, { id: 'b' }]
const single = { type: 'choice', choices, default: 'a' }
const multi = { type: 'multiple', choices, default: ['b'] }

function compile(options, ...patches) {
  return compileOptions([{ pack: 'core', options }, ...patches.map((patch, i) => ({
    pack: `mod${i}`, optionPatches: [{ target: 'core.x', ...patch }]
  }))])
}

test('空包和无声明兼容旧内容，参数使用包内局部键，保留界面元数据', () => {
  assert.deepEqual(compileOptions([{ pack: 'empty' }]), {})
  assert.deepEqual(resolveOptions(), {})
  const ui = { slot: 'setup', component: 'slider', view: 'custom' }
  const defs = compileOptions([
    { pack: 'core', options: { x: { ...level, label: '级别', description: '初始级别', ui } } },
    { pack: 'mod', options: { x: flag } }
  ])
  assert.deepEqual(Object.keys(defs), ['core.x', 'mod.x'])
  const def = defs['core.x']
  assert.equal(def.id, 'core.x')
  assert.equal(def.label, '级别')
  assert.equal(def.description, '初始级别')
  assert.equal(def.edit, 'newRun')
  assert.deepEqual(def.ui, ui)
  assert.deepEqual(def.sources, ['core'])
  assert.equal(Object.hasOwn(def, 'lock'), false)
  assert.deepEqual(resolveOptions(defs), { 'core.x': 5, 'mod.x': false })
})

test('先收集声明再按包顺序应用补丁，收紧区间并记录来源，不污染原声明', () => {
  const defs = compileOptions([
    { pack: 'first', optionPatches: [
      { target: 'core.x', addChoices: [{ id: 'c' }], removeChoices: ['b'], default: 'c' },
      { target: 'core.n', min: 3, max: 7 }
    ] },
    { pack: 'core', options: { x: single, n: level } },
    { pack: 'last', optionPatches: [
      { target: 'core.x', addChoices: [{ id: 'd' }], default: 'd' },
      { target: 'core.n', min: 2, max: 6 }
    ] }
  ])
  const def = defs['core.x']
  assert.deepEqual(def.sources, ['core', 'first', 'last'])
  assert.deepEqual(def.choices.map(choice => choice.id), ['a', 'c', 'd'])
  assert.deepEqual(def.choices[0], choices[0])
  assert.deepEqual(resolveOptions(defs), { 'core.x': 'd', 'core.n': 5 })
  assert.throws(() => resolveOptions(defs, { 'core.x': 'b' }), /core.x.*不可选择/)
  assert.throws(() => resolveOptions(defs, { 'core.n': 2 }), /最小值 3/)
  assert.throws(() => resolveOptions(defs, { 'core.n': 7 }), /最大值 6/)
  assert.deepEqual(compile({ x: single })['core.x'].choices.map(choice => choice.id), ['a', 'b'])
})

test('错误声明、冲突补丁、失效默认值和锁定值在编译时暴露', () => {
  assert.throws(() => compile({ 'core.x': flag }), /局部/)
  assert.throws(() => compileOptions([0, 1].map(() => ({ pack: 'core', options: { x: flag } }))), /重复声明.*core.x/)
  assert.throws(() => compile({ x: { type: 'other' } }), /类型/)
  assert.throws(() => compile({ x: { ...flag, edit: 'other' } }), /edit/)
  assert.throws(() => compile({ x: { ...flag, enabled: 'yes' } }), /enabled/)
  assert.throws(() => compile({}, { lock: false }), /mod0.*未知参数 core.x/)
  assert.throws(() => compile({ x: level }, { min: 10 }), /范围冲突/)
  assert.throws(() => compile({ x: level }, { min: 6 }), /core.x.*默认值/)
  assert.throws(() => compile({ x: level }, { lock: 0 }), /core.x.*锁定值/)
  assert.throws(() => compile({ x: single }, { addChoices: [{ id: 'a' }] }), /重复/)
  assert.throws(() => compile({ x: single }, { removeChoices: ['b'] }, { addChoices: [{ id: 'b' }] }), /禁止/)
  assert.throws(() => compile({ x: single }, { removeChoices: ['a'] }), /默认值/)
  assert.throws(() => compile({ x: flag }, { lock: false }, { lock: true }), /core.x.*锁定值冲突/)
})

test('依赖支持前向引用，拒绝未知 id、自环和跨包循环', () => {
  assert.throws(() => compile({ x: { ...flag, dependsOn: ['y'] } }), /core.x.*未知参数 y/)
  assert.throws(() => compile({ x: { ...flag, dependsOn: ['core.x'] } }), /循环依赖/)
  assert.throws(() => compileOptions([
    { pack: 'a', options: { x: { ...flag, dependsOn: ['b.y'] } } },
    { pack: 'b', options: { y: { ...flag, dependsOn: ['a.x'] } } }
  ]), /循环依赖.*a.x.*b.y.*a.x/)
})

test('六类值严格校验，不做隐式转换，多选结果不与输入或默认值共享数组', () => {
  const defs = compile({
    bool: flag, int: level, num: { type: 'number', default: 0.5, min: 0, max: 1 },
    str: { type: 'string', default: '' }, one: single, many: { ...multi, min: 1, max: 2 }
  })
  const values = { 'core.bool': true, 'core.int': 1, 'core.num': 0.1, 'core.str': '甲', 'core.one': 'b', 'core.many': ['a', 'b'] }
  const resolved = resolveOptions(defs, values)
  assert.deepEqual(resolved, values)
  resolved['core.many'].pop()
  resolveOptions(defs)['core.many'].pop()
  assert.deepEqual(values['core.many'], ['a', 'b'])
  assert.deepEqual(resolveOptions(defs)['core.many'], ['b'])
  for (const [id, invalid] of Object.entries({
    bool: [1, 'false'], int: [1.5, 0, '1'], num: [Infinity, NaN, -0.1], str: [null, 1],
    one: ['c', ['a']], many: ['b', ['c'], ['a', 'a'], []]
  })) {
    for (const value of invalid) assert.throws(() => resolveOptions(defs, { [`core.${id}`]: value }), new RegExp(`core.${id}`))
  }
  assert.throws(() => resolveOptions(defs, { toString: 1 }), /未知参数/)
  assert.throws(() => resolveOptions(defs, {}, { mode: 'other' }), /模式/)
})

test('false 锁和只读预设不能被玩家覆盖，开局可直接提交完整草稿', () => {
  const defs = compile({
    x: { ...flag, default: true, edit: 'runtime' }, fixed: { ...level, edit: 'locked' },
    y: { ...level, edit: 'preset' }
  }, { lock: false, reason: '本模式关闭' })
  const def = defs['core.x']
  assert.equal(def.lock, false)
  assert.equal(def.reason, '本模式关闭')
  assert.deepEqual(optionState(def, {}), { visible: true, enabled: false })
  const preset = { 'core.y': 7 }
  const draft = resolveOptions(defs, { 'core.x': true, 'core.y': 9, 'core.fixed': 1 }, { mode: 'draft', preset })
  assert.deepEqual(draft, { 'core.x': false, 'core.fixed': 5, 'core.y': 7 })
  assert.deepEqual(resolveOptions(defs, draft, { preset }), draft)
  assert.throws(() => resolveOptions(defs, { 'core.x': true }), /锁定.*本模式关闭/)
  assert.throws(() => resolveOptions(defs, { 'core.fixed': 7 }), /锁定/)
  assert.throws(() => resolveOptions(defs, { 'core.y': 7 }), /预设/)
  assert.throws(() => resolveOptions(defs, { 'core.x': false }, { mode: 'runtime', current: draft }), /锁定/)
})

test('草稿按依赖修复失效、隐藏和禁用值，开局用完整候选表判定条件', () => {
  const defs = compile({
    x: { ...level, dependsOn: ['core.y'], enabled: ({ options }) => options['core.y'] },
    y: { ...flag, dependsOn: ['core.z'], visible: ({ options }) => options['core.z'] === 'b' },
    z: single
  })
  const values = { 'core.x': 8, 'core.y': true, 'core.z': 'b' }
  assert.deepEqual(resolveOptions(defs, values), values)
  const defaults = resolveOptions(defs)
  assert.deepEqual(optionState(defs['core.y'], defaults), { visible: false, enabled: false })
  assert.deepEqual(optionState(defs['core.x'], defaults), { visible: true, enabled: false })
  assert.throws(() => resolveOptions(defs, { 'core.x': 8 }), /core.x.*禁用/)
  assert.throws(() => resolveOptions(defs, { 'core.y': true }), /core.y.*禁用/)
  const draft = resolveOptions(defs, { ...values, 'core.z': 'removed', 'old.x': true }, { mode: 'draft' })
  assert.deepEqual(draft, defaults)
})

test('条件未列出依赖时，草稿仍会重新检查受上游回退影响的参数', () => {
  const defs = compile({
    x: { ...level, enabled: ({ options }) => options['core.y'] },
    y: { ...flag, enabled: false }
  })
  const draft = resolveOptions(defs, { 'core.x': 9, 'core.y': true }, { mode: 'draft' })
  assert.deepEqual(draft, { 'core.x': 5, 'core.y': false })
  assert.deepEqual(resolveOptions(defs, draft), draft)
})

test('读档保留旧键并补新默认值，非法存档值和违反锁定的旧值明确报错', () => {
  const defs = compile({ x: flag, y: { ...level, edit: 'preset' }, z: multi }, { lock: false })
  const saved = { 'old.x': 'legacy', 'core.y': 6 }
  const resolved = resolveOptions(defs, saved, { mode: 'resume' })
  assert.deepEqual(resolved, { ...saved, 'core.x': false, 'core.z': ['b'] })
  assert.deepEqual(resolveOptions(undefined, saved, { mode: 'resume' }), saved)
  assert.throws(() => resolveOptions(defs, { 'core.y': 10 }, { mode: 'resume' }), /core.y.*存档值.*9/)
  assert.throws(() => resolveOptions(defs, { 'core.x': true }, { mode: 'resume' }), /core.x.*锁定/)
})

test('局内只允许 runtime 补丁，混入只读、禁用或未知参数整批失败，保留旧存档键', () => {
  const defs = compile({
    x: { ...level, edit: 'runtime', dependsOn: ['core.y'], enabled: ({ options }) => options['core.y'] },
    y: { ...flag, edit: 'runtime' }, z: level
  })
  const current = Object.freeze({ 'core.x': 5, 'core.y': false, 'core.z': 3, 'old.x': 7 })
  const options = { mode: 'runtime', current }
  assert.throws(() => resolveOptions(defs, { 'core.x': 8 }, options), /禁用/)
  assert.throws(() => resolveOptions(defs, { 'core.y': true, 'core.z': 3 }, options), /局内/)
  assert.throws(() => resolveOptions(defs, { 'core.y': true, 'old.x': 7 }, options), /未知参数/)
  assert.deepEqual(resolveOptions(defs, { 'core.x': 8, 'core.y': true }, options), { ...current, 'core.x': 8, 'core.y': true })
})
