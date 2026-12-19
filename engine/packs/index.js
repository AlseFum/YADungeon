/*
  内容包（pack）与 manifest 的加载机制。内容定义本身仍是 arct，pack 只负责“把一批 arct
  组织成有身份的单元”，manifest 则是“按顺序启用哪些 pack”的纯数据描述。

  对外 API（外部只从这里 import）：
    definePack(spec)          内容作者的声明：id / load()。
    Packs / registerPack      静态 pack 登记表（游戏外注册）。
    compileContent(manifest)  解析并编译成 Content：arcts / loot / regions 等共同产物。

  manifest 是纯 JSON 友好的数据，可来自内建默认、脚本或玩家上传：
    ['core']  或  ['core', 'mymod']

  load() 可返回 Promise：同步路径 compileContent 会拒绝，异步路径用 compileContentAsync。

  实现按职责拆分：
    ./define.js     definePack / isPack
    ./registry.js   Packs / registerPack / registerPacks / getPack / hasPack / listPacks
    ./manifest.js   normalizeManifest / resolveManifest
    ./compile.js    compileContent / compileContentAsync / contentManifest
    ./json.js       JSON pack 方言（defineJsonPack / isJsonPackSpec）

  类型：
    definePack(spec: PackSpec): Pack
    isPack(value: any): boolean
    Packs: Map<string, Pack> —— 静态 pack 登记表
    normalizeManifest(manifest: Manifest): string[]
    resolveManifest(manifest: Manifest, onWarn?: (message: string) => void): Pack[]
    compileContent(manifest: Manifest, options?: CompileOptions): Content
    async compileContentAsync(manifest: Manifest, options?: CompileOptions): Promise<Content>
    contentManifest(content: Content): ContentManifest
    defineJsonPack(json: string | object): Pack
    isJsonPackSpec(value: any): boolean
    weight(region: Region, world: World): number
    pickRegion(world: World, regions: Region[] | null | undefined, forced?: string | null): Region | null
    PackRef = string
    Manifest = PackRef[] | null
    ContentManifest = string[]
    Region = { id: string, weight?: number | ((world: World) => number), fallback?: boolean,
               size?: any, steps?: Step[] | ((world: World) => Step[]) }
      区域想加“进入本层”的效果，就写成 steps 里的 fn；没有 apply 钩子。
      「一局走到哪」的只读快照；选区域只看它，不需要 world 已经存在。
    PackSpec / Pack / Content / CompileOptions / ContentManifest
      形状写在各自的拆分文件里（define.js / compile.js）。
*/

import { levelRng } from '../runtime/rng.js'
import { resolveValue } from '../../lib/resolve.js'

export * from './define.js'
export * from './registry.js'
export * from './manifest.js'
export * from './compile.js'
export * from './json.js'

// ---------------------------------------------------------------- 区域选取

// 区域是 pack 声明的内容表（content.regions）。这里只提供选择：
//   pickRegion   加权随机走 levelRng，同一 seed / depth 可复现，只看 world（depth / branch / rng）。
// 选中后的效果都不在这里：区域内容写成 steps 里的 fn，尺寸/steps 由调用方取用。

// weight(region: Region, world: World): number
export function weight(region, world) {
  return Math.max(0, resolveValue(region.weight, [world], 1))
}

// 加权抽一个；候选为空（权重全 <= 0）才交给 fallback，fallback 本身不参与加权。
// 候选非空时每条 weight 都 > 0，pickWeighted 必然给出结果，所以这里不用再兜一层 null。
// 只读、只选：不写 world、不跑区域副作用——那些由调用方决定。
// pickRegion(world: World, regions: Region[] | null | undefined, forced?: string | null): Region | null
export function pickRegion(world, regions, forced = null) {
  const forcedRegion = forced ? regions?.find((region) => region.id === forced) : null
  if (forced && !forcedRegion) {
    console.warn(`[regions] forced region "${forced}" not found; falling back to weighted pick`)
  }
  if (forcedRegion) return forcedRegion
  if (!regions?.length) return null
  const pool = regions
    .filter((region) => !region.fallback)
    .map((region) => ({ region, weight: weight(region, world) }))
    .filter((entry) => entry.weight > 0)
  if (pool.length) return levelRng(world).pickWeighted(pool).region
  return regions.find((region) => region.fallback) ?? null
}
