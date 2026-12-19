import test from 'node:test'
import assert from 'node:assert/strict'

import { T, passable } from '../../terrain.js'
import { neighbours } from '../geom.js'
import { buildMap } from '../build.js'

// 注册内置类型（副作用 import）。这里只加载结构型房间 / 布局 / decorate，
// 不经过 gen/index.js → extern.js（那一层还会拉 methods 和 constant）。
import '../rooms/index.js'
import '../layouts/index.js'
import '../decorates/index.js'

/*
  map 生成机制的回归测试：直接跑 buildMap(ctx, steps)，不经过 createMap。
  map/index.js 的 createMap 目前还拉不通（gen/index → extern → methods → constant.js），
  等那条链通了再补 createMap 的用例。
*/

// 一张最小的地图容器：字段形状与 LevelMap 一致，够生成器用。
function blankMap(width, height) {
  const length = width * height
  return {
    width,
    height,
    grid: new Array(length).fill(T.WALL),
    entities: {},
    heaps: {},
    ground: {},
    plants: {},
    blobs: {},
    specials: [],
    rooms: [],
    visible: new Array(length).fill(false),
    visited: new Array(length).fill(false),
    mapped: new Array(length).fill(false),
    knownTiles: new Array(length).fill(null)
  }
}

// 确定性 rng：生成器只用到 int / intRange / chance / float / oneOf / shuffle / pickWeighted。
function rngOf(seed = 1) {
  let state = seed >>> 0
  const next = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const rng = {
    float: next,
    int: (n) => Math.floor(next() * n),
    intRange: (a, b) => a + Math.floor(next() * (b - a + 1)),
    chance: (p) => next() < p,
    oneOf: (list) => list[Math.floor(next() * list.length)],
    shuffle: (list) => {
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1))
        ;[list[i], list[j]] = [list[j], list[i]]
      }
      return list
    },
    pickWeighted: (entries) => {
      const total = entries.reduce((sum, entry) => sum + (entry.weight ?? 1), 0)
      let roll = next() * total
      for (const entry of entries) {
        roll -= entry.weight ?? 1
        if (roll < 0) return entry
      }
      return entries[entries.length - 1]
    }
  }
  rng.infer = () => rng
  return rng
}

function contextOf(map, rng) {
  return {
    world: null,
    map,
    region: null,
    rng,
    depth: 1,
    branch: 0,
    width: map.width,
    height: map.height,
    vars: { depth: 1, branch: 0, width: map.width, height: map.height },
    stream: () => rng,
    roomSpecs: [],
    rooms: [],
    entrance: null,
    exit: null
  }
}

function reachableFrom(map, start) {
  const seen = new Set([start])
  const queue = [start]
  while (queue.length) {
    for (const next of neighbours(map, queue.pop())) {
      if (seen.has(next) || !passable(map, next)) continue
      seen.add(next)
      queue.push(next)
    }
  }
  return seen
}

test('rooms 布局：房间落位、出入口、走廊连通', () => {
  const map = blankMap(40, 30)
  const ctx = contextOf(map, rngOf(7))

  buildMap(ctx, [
    { room: 'standard', count: 4 },
    { layout: 'rooms', entrance: 0, exit: -1 }
  ])

  assert.equal(ctx.rooms.length, 4, '4 间房都应放下')
  assert.notEqual(ctx.entrance, null, '入口应已落位')
  assert.notEqual(ctx.exit, null, '出口应已落位')
  assert.equal(map.grid[ctx.entrance], T.ENTRANCE)
  assert.equal(map.grid[ctx.exit], T.EXIT)
  assert.ok(map.grid.filter((tile) => tile === T.EMPTY).length > 0, '应挖出地板')

  const seen = reachableFrom(map, ctx.entrance)
  assert.ok(seen.has(ctx.exit), '出口必须从入口可达')
})

test('graph 布局：拓扑边连接后出入口连通', () => {
  const map = blankMap(40, 30)
  const ctx = contextOf(map, rngOf(11))

  buildMap(ctx, [
    { room: 'standard', count: 5 },
    { layout: 'graph', method: 'loop', entrance: 0, exit: -1 }
  ])

  assert.equal(ctx.rooms.length, 5)
  assert.ok(map.grid[ctx.entrance] === T.ENTRANCE)
  assert.ok(map.grid[ctx.exit] === T.EXIT)

  const seen = reachableFrom(map, ctx.entrance)
  assert.ok(seen.has(ctx.exit), '出口必须从入口可达')
})

test('cave 房型 + patch decorate：铺地生效且不破连通', () => {
  const map = blankMap(50, 34)
  const ctx = contextOf(map, rngOf(3))

  buildMap(ctx, [
    { room: 'cave', count: 1, size: 'large' },
    { room: 'standard', count: 2 },
    { layout: 'rooms', entrance: 0, exit: -1 },
    { decorate: 'patch', tile: 'GRASS', seeds: 1, size: 4, rooms: 'all' }
  ])

  assert.equal(ctx.rooms.length, 3)
  assert.ok(map.grid.filter((tile) => tile === T.GRASS).length > 0, '应有 GRASS 铺地')

  const seen = reachableFrom(map, ctx.entrance)
  assert.ok(seen.has(ctx.exit), '铺地后出口仍必须可达')
})
