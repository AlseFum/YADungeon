// 通用公式求值与数值参数归一化：零引擎依赖，不认任何游戏词汇。
//
//   evaluate('(depth+1)*2', { depth: 3 }) -> 8
//   num(3, ctx) / num([2,4], ctx) / num({min,max}, ctx) / num('depth*2', ctx) / num(ctx => …, ctx)
//
// ctx 只需提供 vars（公式变量表）与 rng（带 intRange(min,max) 的随机流）；
// 缺省随机流取 ctx.rng，因此调用方不必显式传第 4 参。
import { isFunction, isNumber, isObject, isString } from './type.js'

const FUNCS = { floor: Math.floor, ceil: Math.ceil, round: Math.round, abs: Math.abs, min: Math.min, max: Math.max, sqrt: Math.sqrt, pow: Math.pow }

// 求值一个纯算术公式字符串。支持 + - * / % **、括号、一元正负、FUNCS 里的函数。
// 变量只能来自 vars；未知标识符 / 未知函数 / 多余内容都直接抛错（声明式数据写错要早响）。
export function evaluate(expr, vars = {}) {
  const tokens = expr.match(/\d+\.?\d*|[A-Za-z_]\w*|\*\*|[-+*/%(),]/g) ?? []
  let i = 0
  const peek = () => tokens[i]
  const next = () => tokens[i++]
  function primary() {
    const token = next()
    if (token == null) throw Error(`公式意外结束：${expr}`)
    if (/^\d/.test(token)) return Number(token)
    if (token === '(') { const value = additive(); if (next() !== ')') throw Error(`公式缺少 )：${expr}`); return value }
    if (token === '-') return -primary()
    if (token === '+') return primary()
    if (/^[A-Za-z_]/.test(token)) {
      if (peek() === '(') {
        next()
        const args = []
        if (peek() !== ')') { args.push(additive()); while (peek() === ',') { next(); args.push(additive()) } }
        if (next() !== ')') throw Error(`公式缺少 )：${expr}`)
        const fn = FUNCS[token]
        if (!fn) throw Error(`公式未知函数：${token}`)
        return fn(...args)
      }
      if (!(token in vars)) throw Error(`公式未知标识符：${token}`)
      return vars[token]
    }
    throw Error(`公式无法解析：${token}`)
  }
  function power() { const base = primary(); return peek() === '**' ? (next(), base ** power()) : base }
  function multiplicative() {
    let value = power()
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = next(), right = power()
      value = op === '*' ? value * right : op === '/' ? value / right : value % right
    }
    return value
  }
  function additive() {
    let value = multiplicative()
    while (peek() === '+' || peek() === '-') {
      const op = next(), right = multiplicative()
      value = op === '+' ? value + right : value - right
    }
    return value
  }
  const result = additive()
  if (i !== tokens.length) throw Error(`公式有多余内容：${expr}`)
  return result
}

// 数值参数：number | [min,max] | {min,max} | 公式字符串 | (ctx)=>number。
// ctx 提供公式变量（ctx.vars）与默认随机流（ctx.rng）；rng 可单独覆盖。
export function num(spec, ctx, fallback = 0, rng = ctx.rng) {
  if (spec == null) return fallback
  if (isNumber(spec)) return spec
  if (isFunction(spec)) return spec(ctx)
  if (Array.isArray(spec)) return rng.intRange(spec[0], spec[1])
  if (isString(spec)) return evaluate(spec, ctx.vars)
  if (isObject(spec)) return rng.intRange(spec.min ?? spec.max ?? 0, spec.max ?? spec.min ?? 0)
  throw Error(`无法解析数值：${JSON.stringify(spec)}`)
}
