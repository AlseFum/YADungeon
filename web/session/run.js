// 一局的动作执行与结束结算：act / checkEnd / finish。
import { REASON } from '../../engine/api/index.js'
import { getRuntime, game, pushLog, reasonText, toast } from './state.js'
import { saveNow, recordRun } from './save.js'
import { runRecord } from './ending.js'
import { pruneQuickSlots } from './quick-slots.js'

export async function act(input) {
  const runtime = getRuntime()
  if (!runtime?.world || game.busy || game.end || game.select || game.modal) return null
  if (checkEnd()) return null
  game.busy = true
  try {
    const result = await runtime.command(input)
    // 引擎可能要一个目标格：先把面板收起来，别挡住地图。
    if (game.select) game.panel = null
    if (result?.status === 'rejected' && result.reason !== REASON.CANCEL) toast(reasonText(result.reason), 'bad')
    game.rev += 1
    game.busy = false
    // 用掉的东西这一局就没了，顺手把指向它的槽位空出来。
    pruneQuickSlots()
    if (!checkEnd() && (result?.status === 'completed' || result?.turn)) saveNow()
    return result
  } catch (error) {
    console.error(error)
    game.busy = false
    toast('引擎出错了，详情见控制台', 'bad')
    return null
  }
}

export function checkEnd() {
  const world = game.world
  if (game.end) return true
  if (!world?.ending && !world?.gameOver && !world?.win) return false
  const entry = runRecord(getRuntime())
  game.end = entry
  game.view = null
  game.panel = null
  game.select = null
  game.picker = null
  game.busy = false
  recordRun(entry)
  pushLog(entry.ending?.name ?? (entry.won ? '你走出了地牢，晨光刺得睁不开眼。' : '视野暗了下去。地牢又多了一具骸骨。'))
  return true
}
