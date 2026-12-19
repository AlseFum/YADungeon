import { each } from '../../lib/each.js'

/* 类型：
    Packs: Map<string, Pack>
    registerPack(pack: Pack): Pack
    registerPacks(packs: Pack[] | Record<string, Pack>): Map<string, Pack>
    getPack(id: string): Pack | null
    hasPack(id: string): boolean
    listPacks(): Pack[]
*/

// 静态 pack 登记表；不再有 PackRegistry 实例。
export const Packs = new Map()

// registerPack(pack: Pack): Pack
export function registerPack(pack) {
  if (!pack?.id) throw new TypeError('pack must have an id')
  if (Packs.has(pack.id)) console.warn(`pack re-registered: ${pack.id}; overriding`)
  Packs.set(pack.id, pack)
  return pack
}

// registerPacks(packs: Pack[] | Record<string, Pack>): Map<string, Pack>
export function registerPacks(packs) {
  each(packs, (pack) => registerPack(pack))
  return Packs
}

// getPack(id: string): Pack | null
export const getPack = (id) => Packs.get(id) ?? null
// hasPack(id: string): boolean
export const hasPack = (id) => Packs.has(id)
// listPacks(): Pack[]
export const listPacks = () => [...Packs.values()]
