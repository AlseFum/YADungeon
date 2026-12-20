// 点击移动与到达后的单次交互。每次移动都走正常命令管线。
import { COMMAND, T, cellAt, findPath, neighbours, xOf, yOf, passable } from './engine.js'
import { act, game, heroOf } from './game.js'
import { viewContext } from './content-ui.js'
import { settings } from './settings.js'

const STEP_DELAY = 105
let timer = 0
let revision = 0

export function stopWalk() {
  clearTimeout(timer)
  revision++
}

export function stairsHintFor(dir) {
  for (const group of Object.values(viewContext().queries ?? {}).reverse()) {
    const hint = group.stairsHint?.(dir)
    if (hint) return hint
  }
  return { visible: true, label: dir > 0 ? '下一层' : '上一层' }
}

function safe(map) {
  return settings.autoInteract && !map.visible.some((visible, pos) => {
    if (!visible || !map.entities[pos]) return false
    const { entity } = cellAt(game.world, pos)
    return entity?.category === 'char' && entity.id !== game.world.heroId && entity.hp > 0 && entity.hostile !== false
  })
}

function interaction(map, target) {
  if (!safe(map)) return null
  const tile = map.visible[target] ? map.grid[target] : map.knownTiles[target]
  if (tile === T.ALCHEMY && viewContext().queries?.alchemy) return 'workshop'
  const { ground, heap } = cellAt(game.world, target)
  if (map.visible[target] && (ground || heap?.items?.length)) return 'pickup'
  if (target === map.exit || target === map.entrance) return 'stairs'
  return null
}

function interact(map, target, action) {
  if (interaction(map, target) !== action) return
  const pos = heroOf().pos
  if (action === 'workshop') {
    const ctx = viewContext()
    if (neighbours(map, pos, true).includes(target) && ctx.queries.alchemy.nearAlchemy()) ctx.open('original.workshop')
  } else if (pos === target) {
    if (action === 'pickup') return act({ type: COMMAND.PICKUP })
    if (action === 'stairs' && stairsHintFor(target === map.exit ? 1 : -1).visible) return act({ type: COMMAND.STAIRS })
  }
}

export function walkTo(target) {
  stopWalk()
  const token = revision
  const map = game.world?.curLevel
  const start = heroOf()?.pos
  if (!map || start == null || target == null) return
  const adjacent = neighbours(map, start).includes(target)
  if (!adjacent && target !== start && !map.visited[target]) return
  const action = interaction(map, target)
  const path = adjacent ? [target] : findPath(map, start, target,
    pos => pos === target || (map.visited[pos] && passable(map, pos)))
  if (!path) return
  // 炼金台不可通行，走到路径上最后一个相邻格即可。
  if (action === 'workshop') path.pop()

  function active() {
    return token === revision && game.screen === 'game' && game.world?.curLevel === map &&
      !game.busy && !game.end && !game.select && !game.modal && !game.panel && !game.view && (!action || safe(map))
  }
  async function step() {
    if (!active()) return
    if (!path.length) return action && interact(map, target, action)
    const next = path.shift()
    const current = heroOf()?.pos
    if (current == null || !neighbours(map, current, true).includes(next)) return
    const dx = xOf(map, next) - xOf(map, current)
    const dy = yOf(map, next) - yOf(map, current)
    const result = await act({ type: COMMAND.MOVE, dx, dy })
    if (result?.status !== 'completed' || !active() || heroOf()?.pos !== next) return
    if (path.length) timer = setTimeout(step, STEP_DELAY)
    else if (action) return interact(map, target, action)
  }
  return step()
}
