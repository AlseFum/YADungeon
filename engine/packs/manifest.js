import { isString } from '../../lib/type.js'
import { getPack } from './registry.js'

/* 类型：
    normalizeManifest(manifest: Manifest): string[]
    resolveManifest(manifest: Manifest, onWarn?: (message: string) => void): Pack[]
    PackRef = string
    Manifest = PackRef[] | null
      manifest 就是按顺序列出的 pack id。
*/

// normalizeManifest(manifest: Manifest): string[]
export function normalizeManifest(manifest) {
  if (manifest == null) return []
  if (!Array.isArray(manifest)) throw new TypeError('manifest must be an array of pack ids')
  return manifest.map((id) => {
    if (!isString(id) || id.trim() === '') throw new TypeError(`invalid pack ref: ${JSON.stringify(id)}`)
    return id
  })
}

// 按 manifest 顺序取 pack；重复 id 只装一次，未知 id 直接报错。
// resolveManifest(manifest: Manifest, onWarn?: (message: string) => void): Pack[]
export function resolveManifest(manifest, onWarn = console.warn) {
  const resolved = []
  const seen = new Set()
  for (const id of normalizeManifest(manifest)) {
    if (seen.has(id)) {
      onWarn?.(`duplicate pack ref: ${id}`)
      continue
    }
    seen.add(id)
    const pack = getPack(id)
    if (!pack) throw new Error(`unknown pack: ${id}`)
    resolved.push(pack)
  }
  // 只约束已选包，不悄悄加入内容。每次优先取原顺序中第一个依赖已满足的包。
  const pending = new Map()
  for (const pack of resolved) {
    for (const id of pack.requires ?? []) {
      if (!seen.has(id)) throw new Error(`${pack.label ?? pack.id} 需要启用 ${getPack(id)?.label ?? id}`)
    }
    for (const id of pack.conflicts ?? []) {
      if (seen.has(id)) throw new Error(`${pack.id} 与 ${id} 不兼容`)
    }
    pending.set(pack.id, [...(pack.requires ?? []), ...(pack.after ?? [])])
  }
  const ordered = []
  while (pending.size) {
    const next = resolved.find(pack => pending.has(pack.id) && !pending.get(pack.id).some(id => pending.has(id)))
    if (!next) {
      const path = []
      let id = pending.keys().next().value
      while (!path.includes(id)) {
        path.push(id)
        id = pending.get(id).find(dep => pending.has(dep))
      }
      throw new Error(`内容包循环依赖：${[...path.slice(path.indexOf(id)), id].join(' → ')}`)
    }
    pending.delete(next.id)
    ordered.push(next)
  }
  return ordered
}
