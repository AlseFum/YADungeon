// 连走：把一条路径摊成一串 move 命令，每步之间留一点间隔好让画面跟上。
// 放在 session 层是因为它有跨回合的内部状态（定时器 + 队列），切屏、失焦、
// 开面板、选择目标都得能把它掐掉，不该只活在某个组件的字段里。
import { COMMAND, findPath, xOf, yOf, passable } from './engine.js'
import { act, game, heroOf } from './game.js'

// 用全局定时器而不是 window.setTimeout：这一层不碰 DOM，Node 里也能跑。
const STEP_DELAY = 105
let timer = 0
let queue = []

function level() {
  return game.world?.curLevel ?? null
}

// stopWalk(): void —— 停掉连走并清空队列
export function stopWalk() {
  clearTimeout(timer)
  timer = 0
  queue = []
}

// walkTo(target): void —— 沿已探索的格子走到 target，走不动就算了
export function walkTo(target) {
  const map = level()
  const start = heroOf()?.pos
  if (!map || start == null || target == null || start === target) return
  if (!map.visited?.[target]) return
  const path = findPath(map, start, target, (pos) => pos === target || (!!map.visited[pos] && passable(map, pos)))
  if (!path || !path.length) return
  queue = path
  step()
}

// step(): void —— 走队列里的下一格；上一格没走成就不排下一格
function step() {
  if (!queue.length || game.busy || game.end || game.select) return
  const map = level()
  const next = queue.shift()
  const current = heroOf()?.pos
  if (!map || current == null) return
  const dx = xOf(map, next) - xOf(map, current)
  const dy = yOf(map, next) - yOf(map, current)
  if (Math.abs(dx) > 1 || Math.abs(dy) > 1) return
  act({ type: COMMAND.MOVE, dx, dy }).then((result) => {
    if (result?.status === 'completed' && !game.end && !game.select && queue.length) {
      timer = setTimeout(step, STEP_DELAY)
    } else if (result?.status !== 'completed') {
      queue = []
    }
  })
}