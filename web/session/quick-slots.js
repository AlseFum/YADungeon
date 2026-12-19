// 快捷栏状态：六个固定操作位，只存物品 id。动作执行在 lifecycle.js。
import { quickSlotsKey, readJson, writeJson, remove } from './storage.js'
import { SLOT_COUNT, game, heroOf, itemOf } from './state.js'
import { usageOf } from '../../engine/api/query.js'

// 物品 id 是引擎发的数字（换层、装备都不变），这里不做类型转换，原样存。
function slotId(value) {
  return typeof value === 'string' || typeof value === 'number' ? value : null
}

export function loadQuickSlots(saveId = game.activeSaveId) {
  const list = saveId == null ? [] : readJson(quickSlotsKey(saveId), [])
  for (let index = 0; index < SLOT_COUNT; index += 1) {
    game.quickSlots[index] = slotId(list?.[index])
  }
}

function writeQuickSlots() {
  if (game.activeSaveId != null) writeJson(quickSlotsKey(game.activeSaveId), [...game.quickSlots])
}

export function resetQuickSlots() {
  game.quickSlots.fill(null)
  writeQuickSlots()
}

// 删除一个存档时，连它保存的快捷栏一起清掉；只有当前槽还在显示时才动内存里的条。
export function forgetQuickSlots(saveId) {
  if (saveId != null) remove(quickSlotsKey(saveId))
  if (saveId == null || game.activeSaveId === saveId) game.quickSlots.fill(null)
}

// 世界换了之后调用：指着已经不在世界里的物品，这一格就空出来。
// 空位保留位置、后面的不前移，免得玩家的手指记忆错位。
export function pruneQuickSlots() {
  const items = game.world?.items ?? {}
  let changed = false
  for (let index = 0; index < SLOT_COUNT; index += 1) {
    const id = game.quickSlots[index]
    if (id && !items[id]) {
      game.quickSlots[index] = null
      changed = true
    }
  }
  if (changed) writeQuickSlots()
}

// bindQuickSlot(index, itemId): boolean —— 同一物品只占一个位，绑到新位就自动摘掉旧位
export function bindQuickSlot(index, itemId) {
  if (!Number.isInteger(index) || index < 0 || index >= SLOT_COUNT) return false
  const id = slotId(itemId)
  if (id != null && !itemOf(id)) return false
  for (let other = 0; other < SLOT_COUNT; other += 1) {
    if (other !== index && game.quickSlots[other] === id) game.quickSlots[other] = null
  }
  game.quickSlots[index] = id
  writeQuickSlots()
  return true
}

// defaultActionOf(item): string|null —— 物品声明的默认动作；没声明就取第一个可用动词
export function defaultActionOf(item) {
  if (!item) return null
  const usages = usageOf(item, { world: game.world, char: heroOf() })
  // 声明的动作这一回合用不了（比如动词来了又没了）就退回第一个，别让槽位哑掉。
  if (item.action && usages.includes(item.action)) return item.action
  return usages[0] ?? null
}

// openQuickPicker(index): boolean —— 把背包面板切成「挑一件放进第 index 位」
// 选物品这件事本来就该在背包里做：那里有图标、数量、装备栏，不用再画一套。
export function openQuickPicker(index) {
  if (game.select || game.modal || game.view || game.end) return false
  if (!Number.isInteger(index) || index < 0 || index >= SLOT_COUNT) return false
  game.picker = index
  game.panel = 'bag'
  return true
}
