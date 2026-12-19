/*
  视野与射线。

  canSee   在 ray 之上按地形遮视属性 los 判断可见，带半径；已被内容层 AI/物品使用。
  observe  刷新英雄视野与探索记忆（visited/mapped/knownTiles），尚未接入新回合流程。

  ray 属纯几何，已下沉 engine/world/map/index.js；视野层的初始数组在 createMap 里建好（全未知）。

  视野半径：sightOf 读英雄自身 / 英雄 arct / 名下 Status 上的 sight 字段，
  取最小值（致盲之类只需给 status 写 sight，引擎不认具体状态名）。

  类型：
    DEFAULT_SIGHT: number
    knowledgeAt(map: LevelMap, pos: Pos): 'visible' | 'explored' | 'mapped' | 'unknown'
    canSee(map: LevelMap, from: Pos, to: Pos, radius?: number): boolean
    sightOf(world: World, char?: Char | null): number
    observe(world: World): void
*/

import { tilePropsAt } from './terrain.js'
import { ray, xOf, yOf } from './index.js'
import { $statuses } from '../ref.js'

// 没有内容声明时的默认视野半径。
// DEFAULT_SIGHT: number
export const DEFAULT_SIGHT = 8

// 视野知识：当前可见 / 已探索 / 仅由地图获知 / 完全未知。渲染层据此上雾。
// knowledgeAt(map: LevelMap, pos: Pos): 'visible' | 'explored' | 'mapped' | 'unknown'
export function knowledgeAt(map, pos) {
  if (map.visible[pos]) return 'visible'
  if (map.visited[pos]) return 'explored'
  if (map.mapped[pos]) return 'mapped'
  return 'unknown'
}

// canSee(map: LevelMap, from: Pos, to: Pos, radius?: number): boolean
export function canSee(map, from, to, radius = DEFAULT_SIGHT) {
  if (!Number.isInteger(to) || to < 0 || to >= map.grid.length) return false
  const dx = xOf(map, from) - xOf(map, to)
  const dy = yOf(map, from) - yOf(map, to)
  if (dx * dx + dy * dy > radius * radius) return false
  return ray(map, from, to).slice(0, -1).every((p) => !tilePropsAt(map, p).los)
}

// 视野半径：角色自身 > 角色 arct > 默认；名下 Status 只允许收窄（取最小值）。
// 致盲/夜视这类效果由内容写成 status 的 sight 字段，引擎不认识具体状态名。
// sightOf(world: World, char?: Char | null): number
export function sightOf(world, char) {
  let sight = char?.sight ?? DEFAULT_SIGHT
  for (const status of $statuses(world, char)) {
    const value = status.sight
    if (Number.isFinite(value)) sight = Math.min(sight, value)
  }
  return Math.max(0, sight)
}

// observe(world: World): void
export function observe(world) {
  const hero = world.entities[world.heroId]
  const map = world.curLevel
  const sight = sightOf(world, hero)
  map.visible = map.grid.map((_, p) => canSee(map, hero.pos, p, sight))
  map.visible.forEach((v, p) => {
    if (v) {
      map.visited[p] = true
      map.knownTiles[p] = map.grid[p]
    }
  })
}
