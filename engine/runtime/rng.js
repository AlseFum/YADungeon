/*
  随机源（游戏无关）。一局的随机性由 ScopedRNG(seed) 承载，初始化即分化 level / boss / general 三域：
  level 与 boss 是 seed 现算的固定域根，general 随游玩推进。
  域用 infer(key) 推断确定子流，子流种子 = mix32(域根, key)；同一 (seed, 域, key) 恒等，
  故楼层生成、boss 行为等可复现且互不干扰，无需逐层保存状态。

  world.rng 是可序列化状态，形如 { seed, general }：seed 固定，只有 general 会变。
  随机根把这个 state 挂在自己身上（root.state），装配方不必再单独传；world 侧访问器在本文件末尾。
  Rng 把进度落回创建时传入的 container（general 用 world.rng），故存档走 structuredClone 即可。
  生成器为 mulberry32（32 位），不使用 BigInt，也不使用 Date.now()/Math.random()。

  deriveSeed(seed, key)                       纯派生种子。
  Rng(seed, container?, key?)                 单条随机流。
  ScopedRNG(seed, state?)                     随机根，分化 level / boss / general。
  Rng 方法：int / intRange / normalIntRange / float / chance / oneOf / pickWeighted / shuffle / infer。

  类型：
    deriveSeed(seed: number, key: string | number): number
    Rng(seed: number, container?: RngState | null, key?: string | null): Rng
    ScopedRNG(seed: number, state?: RngState): ScopedRng
    ScopedRng = { seed: number, state: RngState, level: Rng, boss: Rng, general: Rng }
      state 与 world.rng 是同一个对象；level / boss 是固定域根，general 的进度写回 state。
    RngState = { seed: number, general?: number }
      world.rng 的可序列化状态；seed 固定，general 由 Rng 写回。
    scopedRng(world: World): ScopedRng
    generalRng(world: World): Rng
    levelRng(world: World, key?: string): Rng
    bossRng(world: World, key: string): Rng
*/

import { isString } from '../../lib/type.js'

// ---------------------------------------------------------------- 种子派生

function hashStr(str) {
  let h = 0x811c9dc5
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

// 32 位种子混合（murmur3 收尾），把 (seed, key) 打成互不相关的流种子。
function mix32(a, b) {
  let h = (a ^ b) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  h ^= h >>> 16
  return h >>> 0
}

function keyHash(key) {
  return isString(key) ? hashStr(key) : (Number(key) >>> 0)
}

// 纯派生：同一 (seed, key) 恒等。
// deriveSeed(seed: number, key: string | number): number
export function deriveSeed(seed, key) {
  return mix32(seed >>> 0, keyHash(key))
}

// ---------------------------------------------------------------- 随机流

// 单条随机流：seed 定身份，value 是 32 位当前进度。
// container/key 非空时进度落回 container[key]（general 传 world[W.rng]）。
// Rng(seed: number, container?: RngState | null, key?: string | null): Rng
export function Rng(seed, container = null, key = null) {
  const base = seed >>> 0
  if (container && key != null && container[key] == null) container[key] = base
  let value = (container && key != null ? container[key] : base) >>> 0

  const next = () => {
    value = (value + 0x6d2b79f5) | 0
    let t = value
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t
    if (container) container[key] = value >>> 0
    return (t ^ (t >>> 14)) >>> 0
  }

  // 推断确定子流：不消耗本流。
  const infer = (k) => Rng(mix32(base, keyHash(k)))

  const int = (bound) => {
    if (bound <= 0) throw new Error('bound must be positive')
    const limit = 0x100000000 - (0x100000000 % bound)
    let v
    do { v = next() } while (v >= limit)
    return v % bound
  }

  const intRange = (min, max) => min + int(max - min + 1)

  const float = () => next() / 0x100000000

  const normalIntRange = (min, max) => {
    const v = (float() + float()) * (max - min + 1) / 2
    return min + Math.floor(v)
  }

  const chance = (p) => float() < p

  const oneOf = (array) => array[int(array.length)]

  const pickWeighted = (entries) => {
    let total = 0
    for (const e of entries) total += Math.max(0, e.weight)
    if (total <= 0) return null
    let roll = float() * total
    for (const e of entries) {
      roll -= Math.max(0, e.weight)
      if (roll < 0) return e
    }
    return entries[entries.length - 1]
  }

  const shuffle = (array) => {
    for (let i = 0; i < array.length - 1; i++) {
      const j = intRange(i, array.length - 1)
      if (j !== i) {
        const t = array[i]
        array[i] = array[j]
        array[j] = t
      }
    }
    return array
  }

  return { seed: base, infer, int, intRange, normalIntRange, float, chance, oneOf, pickWeighted, shuffle }
}

// ---------------------------------------------------------------- 作用域与 world 访问

// 一局随机根：初始化即分化三域。
// level / boss 是 seed 现算的固定域根（供 infer）；general 回写自己的进度。
// state 即 world.rng，落成 { seed, general }；根上保留同一个引用，装配方不必再单独传一份。
// ScopedRNG(seed: number, state?: RngState): ScopedRng
export function ScopedRNG(seed, state = {}) {
  const s = seed >>> 0
  state.seed ??= s
  return {
    seed: s,
    state,
    level: Rng(mix32(s, hashStr('level'))),
    boss: Rng(mix32(s, hashStr('boss'))),
    general: Rng(mix32(s, hashStr('general')), state, 'general')
  }
}

// ===== about rng access logic =====
// world 上的随机访问器：根不存，随时用 world.rng 这个纯状态现算。
// general 的进度每次 next() 都写回 state，所以现算的根接着原来的序列走。

// scopedRng(world: World): ScopedRng
export function scopedRng(world) {
  const state = world.rng ??= { seed: 0 }
  return ScopedRNG(state.seed ?? 0, state)
}

export const generalRng = (world) => scopedRng(world).general

export const levelRng = (world, key = `${world.depth}:${world.branch ?? 0}`) =>
  scopedRng(world).level.infer(key)

export const bossRng = (world, key) => scopedRng(world).boss.infer(key)
