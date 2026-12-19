// 通用命令行 / DSL 解析内核。
//   tokenize(text)                引号与反斜杠转义的词法切分
//   parseOptions(tokens, rules)   按「选项规格」解析：长选项 --name、短选项 -x、成串短开关 -abc、
//                                 key=value 赋值与位置参数。
// 规格条目（名字 → 条目）：
//   true                 开关，不吃 token
//   'h'                  开关 + 短名 -h
//   { short?, repeat?, split? }  取值选项，最多吃 1 个 token；能数字化就数字化
// repeat 累积成数组；split 把值再按分隔符切成数组。无 prefix / assign 参数：'--'/'-' 固定，
// key=value 始终允许。

export function tokenize(text) {
  const tokens = []
  let value = '', quote = null, active = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch === '\\' && quote !== "'") {
      if (++i === text.length) throw Error('末尾反斜杠缺少转义字符')
      value += text[i]; active = true
    } else if (quote) {
      if (ch === quote) quote = null
      else value += ch
    } else if (ch === '"' || ch === "'") { quote = ch; active = true }
    else if (/\s/.test(ch)) { if (active) tokens.push(value); value = ''; active = false }
    else { value += ch; active = true }
  }
  if (quote) throw Error('引号没有闭合')
  if (active) tokens.push(value)
  return tokens
}

const NUMBER = /^-?\d+(?:\.\d+)?$/
const toValue = text => (NUMBER.test(text) ? Number(text) : text)
const isFlag = rule => rule === true || typeof rule === 'string'
// 选项 token：--x、-x、-abc；单独 '-' 与 -1 这类负数不算。
const isOption = token => token === undefined ? false
  : token.startsWith('--') ? token.length > 2
  : token.startsWith('-') && token.length > 1 && !/^-\d/.test(token)

function resolveShort(char, rules) {
  for (const [name, rule] of Object.entries(rules)) {
    if (typeof rule === 'string' && rule === char) return { name, rule }
    if (rule && typeof rule === 'object' && rule.short === char) return { name, rule }
    if (name === char) return { name, rule }
  }
  return null
}

export function parseOptions(tokens, rules = {}) {
  const values = {}, args = []
  const assign = (name, raw) => {
    const rule = rules[name]
    let value = rule && typeof rule === 'object' && rule.split ? raw.split(rule.split).map(toValue) : toValue(raw)
    if (rule && typeof rule === 'object' && rule.repeat) (values[name] ??= []).push(value)
    else values[name] = value
  }
  const takeValue = (token, name, next) => {
    if (next === undefined || isOption(next)) throw Error(`${token} 缺少参数`)
    assign(name, next)
  }
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    if (token === '--') { args.push(...tokens.slice(i + 1)); break }
    if (token.startsWith('--')) {
      const name = token.slice(2)
      const rule = rules[name]
      if (rule === undefined) throw Error(`未知选项 ${token}`)
      if (isFlag(rule)) values[name] = true
      else { takeValue(token, name, tokens[i + 1]); i++ }
    } else if (isOption(token)) {
      const chars = token.slice(1)
      if (chars.length === 1) {
        const found = resolveShort(chars, rules)
        if (!found) throw Error(`未知选项 ${token}`)
        if (isFlag(found.rule)) values[found.name] = true
        else { takeValue(token, found.name, tokens[i + 1]); i++ }
      } else {
        for (const char of chars) {
          const found = resolveShort(char, rules)
          if (!found) throw Error(`未知选项 -${char}`)
          if (!isFlag(found.rule)) throw Error(`-${char} 需要取值，不能与其他短选项连写`)
          values[found.name] = true
        }
      }
    } else if (/^\w+=/.test(token)) {
      const eq = token.indexOf('=')
      values[token.slice(0, eq)] = toValue(token.slice(eq + 1))
    } else args.push(token)
  }
  return { values, args }
}
