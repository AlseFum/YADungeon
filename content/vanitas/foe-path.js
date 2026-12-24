import { T, canSee, idx, neighbours, passable, tilePropsAt, walkable, xOf, yOf } from '../../engine/api/content.js'

export const distance = (map, a, b) => Math.max(Math.abs(xOf(map, a) - xOf(map, b)), Math.abs(yOf(map, a) - yOf(map, b)))

// 不能占用换层的落点，建图期间 map.entrance / exit 可能还没有写回。
export const free = (world, p) => {
  const m = world.curLevel
  return p !== m.entrance && p !== m.exit && m.grid[p] !== T.ENTRANCE && m.grid[p] !== T.EXIT && walkable(world, p)
}

// 引擎射线看得到墙本身；不许站在闭门上施法，也不许从两堵墙合拢的斜角出手。
export const visible = (map, a, b, radius) => {
  if (tilePropsAt(map, a).los || tilePropsAt(map, b).los || !canSee(map, a, b, radius) || !canSee(map, b, a, radius)) return false
  const x = xOf(map, a), y = yOf(map, a)
  const dx = xOf(map, b) - x, dy = yOf(map, b) - y
  const n = distance(map, a, b)
  let lastX = x, lastY = y
  for (let i = 1; i <= n; i++) {
    const nx = Math.round(x + dx * i / n), ny = Math.round(y + dy * i / n)
    if (lastX !== nx && lastY !== ny && tilePropsAt(map, idx(map, nx, lastY)).los && tilePropsAt(map, idx(map, lastX, ny)).los) return false
    lastX = nx
    lastY = ny
  }
  return true
}

// 邻格移动仍交给 move 触发门、机关和特效。斜行不穿墙角，关闭的门只能正面推开。
export const steps = (world, from) => {
  const m = world.curLevel
  return neighbours(m, from, true).filter(to => {
    if (!free(world, to)) return false
    const dx = xOf(m, to) - xOf(m, from)
    if (!dx || yOf(m, to) === yOf(m, from)) return true
    if (tilePropsAt(m, to).los) return false
    return [from + dx, to - dx].every(p => passable(m, p) && !tilePropsAt(m, p).los)
  })
}

// move(英雄所在格) 会因终点被占用而失败；找能近战的邻位，只返回第一步。
export const chase = (world, from, goal) => {
  const m = world.curLevel
  const queue = [from], first = new Map([[from, null]])
  for (let i = 0; i < queue.length; i++) {
    const pos = queue[i]
    if (distance(m, pos, goal) <= 1 && visible(m, pos, goal, 2)) return first.get(pos)
    for (const next of steps(world, pos)) {
      if (first.has(next)) continue
      first.set(next, first.get(pos) ?? next)
      queue.push(next)
    }
  }
  return null
}
