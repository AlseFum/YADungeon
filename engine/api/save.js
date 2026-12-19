import { dumpWorld, loadWorld } from '../world/world.js'

// 仅接受当前格式。版本属于快照，不写进运行中的 world。
export const SAVE_VERSION = 2

export function parseSnapshot(snapshot) {
  const data = typeof snapshot === 'string' ? JSON.parse(snapshot) : snapshot
  if (!data?.curLevel || !data.entities || !data.items) throw new Error('无法识别这份存档')
  if (data.saveVersion !== SAVE_VERSION) throw new Error('存档版本不受支持，请开始新的冒险')
  const { saveVersion, ...world } = data
  return world
}

// 分层宿主单独保存暂停层，读档前须把同一事务的 levels 拼回去。默认仍导出完整存档。
export const toSnapshot = (runtime, { omitLevels = false } = {}) => {
  if (!runtime.world) return null
  const data = dumpWorld(runtime.world, runtime.systems.fields)
  data.saveVersion = SAVE_VERSION
  if (omitLevels) delete data.levels
  return JSON.stringify(data)
}

// resumeRun(runtime, snapshot): World
export const resumeRun = (runtime, snapshot) => loadWorld(parseSnapshot(snapshot), runtime).world
