import { installJsonPack, listPacks } from '../../engine/api/index.js'
import { KEYS, readJson, writeJson } from './storage.js'

// 授权只随本机导入记录保存。游戏存档、包内声明和选包清单都不能代替授权。
const records = () => {
  const rows = readJson(KEYS.localPacks)
  return Array.isArray(rows) ? rows.filter(row => typeof row?.id === 'string') : []
}

const failed = new Map()
export const localPacks = () => records().map(({ id, digest }) => ({
  id, digest: typeof digest === 'string' ? digest : null, error: failed.get(id)
}))

export async function importLocalPack(json, approve) {
  const { id } = JSON.parse(json) ?? {}
  if (records().some(row => row.id === id) || listPacks().some(pack => pack.id === id)) {
    throw new Error(`已存在同名内容包：${id}。请先移除旧包。`)
  }
  let digest = null
  const pack = await installJsonPack(json, {
    async approve(request) {
      if ((await approve?.(request)) !== true) return false
      digest = request.digest
      return true
    }
  })
  const saved = writeJson(KEYS.localPacks, [...records(), { id: pack.id, json, digest }])
  return { id: pack.id, saved }
}

export async function restoreLocalPacks() {
  for (const { id, json, digest } of records()) {
    try {
      if (typeof json !== 'string' || JSON.parse(json)?.id !== id) throw new Error('本地内容包记录不匹配')
      await installJsonPack(json, {
        approve: request => request.id === id && typeof digest === 'string' && digest.length > 0 && digest === request.digest
      })
    } catch (err) {
      // 不自动弹窗或重新批准内容已变更的脚本，也不影响其他包和内置游戏启动。
      failed.set(id, err.message || String(err))
    }
  }
}

export function removeLocalPack(id) {
  if (!writeJson(KEYS.localPacks, records().filter(row => row.id !== id))) {
    throw new Error('移除失败，请检查浏览器存储权限。')
  }
}
