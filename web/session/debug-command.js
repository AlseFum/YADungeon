// 调试台命令行：把一行文本解析成 runtime.command 的 { type, payload }。
// 语法：命令名 位置参数... --选项 值...
//   spawn mob.rat 123        spawn mob.rat --pos 123
//   give potion 2            teleport 12 7
//   terrain ALCHEMY 12 7     set entity 8 --fields '{"hp":3}'
// 位置参数按 POSITIONAL 的顺序映射；选项和裸 key=value 走 lib/argparse。
// 未知命令不猜位置参数，只接受 --key value（或 JSON 表单）。

import { parseOptions, tokenize } from '../../lib/argparse.js'

// 字段类型：int 转整数，json 当对象解析，其余按字符串。
const FIELDS = {
  kind: 'string',
  pos: 'int',
  id: 'int',
  x: 'int',
  y: 'int',
  dx: 'int',
  dy: 'int',
  to: 'int',
  itemId: 'int',
  targetId: 'int',
  targetCell: 'int',
  heapId: 'int',
  actorId: 'int',
  quantity: 'int',
  amount: 'int',
  dir: 'int',
  n: 'int',
  slot: 'string',
  tile: 'string',
  op: 'string',
  what: 'string',
  name: 'string',
  damageType: 'string',
  usage: 'string',
  hook: 'string',
  fields: 'json',
  action: 'json'
}

// 常用选项的单字短名；其余单字名（x / y / n / id）argparse 自己就能认。
const SHORT = { kind: 'k', pos: 'p', quantity: 'n', amount: 'a', dir: 'd', tile: 't', what: 'w' }

const RULES = Object.fromEntries(Object.keys(FIELDS).map((name) => [name, SHORT[name] ? { short: SHORT[name] } : {}]))

// 位置参数名，按顺序取；命令后多出来的裸词会报错，避免悄悄丢掉。
export const POSITIONAL = {
  move: ['dx', 'dy'],
  attack: ['id'],
  talk: ['id'],
  use: ['itemId'],
  pickup: ['pos'],
  drop: ['itemId'],
  spawn: ['kind', 'pos'],
  place: ['kind', 'pos'],
  give: ['kind', 'quantity'],
  buff: ['kind', 'targetId'],
  hurt: ['targetId', 'amount', 'damageType'],
  heal: ['targetId', 'amount'],
  teleport: ['x', 'y'],
  remove: ['id'],
  set: ['what', 'id'],
  terrain: ['tile', 'x', 'y'],
  clear: ['what'],
  reveal: ['what'],
  clearstatus: ['targetId'],
  gold: ['amount'],
  travel: ['dir'],
  equip: ['itemId'],
  unequip: ['slot'],
  open: ['heapId', 'pos'],
  name: ['name'],
  tick: ['n'],
  act: ['hook', 'targetId'],
  doaction: []
}

// 运行时的默认值，解析阶段就补上，面板拿到的 payload 是完整的。
const DEFAULTS = {
  terrain: { op: 'set' },
  reveal: { what: 'map' },
  clear: { what: 'mobs' },
  travel: { dir: 1 },
  set: { what: 'entity' }
}

// --name=value 拆成两个 token：argparse 本身只认 --name value 和裸 name=value。
const splitAssign = (tokens) => tokens.flatMap((token) => {
  if (!token.startsWith('--')) return [token]
  const eq = token.indexOf('=')
  return eq < 3 ? [token] : [token.slice(0, eq), token.slice(eq + 1)]
})

const convert = (name, raw) => {
  const kind = FIELDS[name]
  if (kind === 'int') {
    const value = Number(raw)
    if (!Number.isInteger(value)) throw new Error(`${name} 需要整数`)
    return value
  }
  if (kind === 'json') {
    let value = raw
    if (typeof raw === 'string') {
      try { value = JSON.parse(raw) } catch { throw new Error(`${name} 需要 JSON 对象`) }
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${name} 需要 JSON 对象`)
    return value
  }
  return String(raw)
}

// parseDebugCommand(text): { type, payload } | 抛中文错误
export function parseDebugCommand(text, cell = null) {
  function argument(name, raw) {
    if (FIELDS[name] === 'int' && ['$cell', '$x', '$y'].includes(raw)) {
      if (!cell) throw Error('请先在当前楼层选择地图格子')
      return raw === '$cell' ? cell.pos : cell[raw.slice(1)]
    }
    return convert(name, raw)
  }
  const line = String(text ?? '').trim()
  if (!line) throw new Error('命令为空')
  const tokens = tokenize(line)
  const type = tokens.shift()
  const names = POSITIONAL[type]
  const { values, args } = parseOptions(splitAssign(tokens), RULES)
  if (!names && args.length) {
    throw new Error(`未知命令或位置参数不适用于 ${type}；试试 --key value`)
  }
  if (names && args.length > names.length) {
    throw new Error(`多余的参数：${args.slice(names.length).join(' ')}`)
  }
  const payload = { ...DEFAULTS[type] }
  const given = new Set()
  for (let i = 0; i < args.length; i++) {
    const name = names[i]
    if (name == null) break
    payload[name] = argument(name, args[i])
    given.add(name)
  }
  for (const [name, value] of Object.entries(values)) {
    if (given.has(name)) throw new Error(`参数重复：${name}`)
    payload[name] = argument(name, value)
    given.add(name)
  }
  return { type, payload }
}

export function commandSignature(name) {
  if (!Object.hasOwn(POSITIONAL, name)) return ''
  return [name, ...POSITIONAL[name].map(key => {
    const type = FIELDS[key] === 'int' ? '整数' : '文本'
    const value = DEFAULTS[name]?.[key]
    return `${key}(${type})${value == null ? '' : `=${value}`}`
  })].join(' ')
}
