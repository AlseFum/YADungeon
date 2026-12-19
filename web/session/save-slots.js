// 冒险存档槽：固定几个并行存档，一次只运行其中一个。
export const SAVE_SLOT_COUNT = 4
export const SAVE_SLOT_IDS = Object.freeze(
  Array.from({ length: SAVE_SLOT_COUNT }, (_, index) => index + 1)
)

export const normalizeSaveSlot = value => {
  if (typeof value !== 'number' && typeof value !== 'string') return null
  if (typeof value === 'string' && !value.trim()) return null
  const id = Number(value)
  return SAVE_SLOT_IDS.includes(id) ? id : null
}
