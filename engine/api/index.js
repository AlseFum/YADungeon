import { ROOMS, LAYOUTS, DECORATES } from '../world/map/gen/registry.js'
import { compileContent } from '../packs/index.js'
import { resolveManifest } from '../packs/manifest.js'
import { Packs, registerPacks } from '../packs/registry.js'
import { core } from '../../content/core.js'
import { demo } from '../../content/examples/demo/index.js'
import { tides } from '../../content/examples/tides/index.js'
import { original } from '../../content/original/index.js'
import { vanitas } from '../../content/vanitas/index.js'
import { createRuntime } from '../runtime/runtime.js'
import { systemListeners } from '../systems/index.js'
import { DAMAGE_LISTENERS } from '../runtime/damage.js'
import { createWorld } from '../world/world.js'
import { resolveOptions } from '../packs/options.js'
import { createGenerationTrace } from '../world/map/gen/trace.js'
import { T, TILE_NAME, TILE_PROPS, TILE_VISUAL } from '../world/map/terrain.js'

export { achievementRows } from '../packs/achievements.js'
export { COMMAND, REASON } from './command.js'
export { KIND, vfxTake } from './ports.js'
export { SAVE_VERSION } from './save.js'
export * as query from './query.js'

export { resolveOptions, optionState } from '../packs/options.js'
export { listPacks, registerPack } from '../packs/registry.js'
export { defineJsonPack, installJsonPack } from '../packs/json.js'
export { factoryMessage } from '../packs/signature.js'
export { resolveManifest } from '../packs/manifest.js'

const CORE_PACKS = [core, original, vanitas, demo, tides]
export const DEFAULT_MANIFEST = Object.freeze(['core', 'original'])

// 内建 pack 注册进静态表；之后 compileContent 按 manifest 的 id 取。
registerPacks(CORE_PACKS)

// assemble 只做两件事：编译内容、造 runtime。runtime 本身就是一局的门面，
// 生命周期（newRun / resume / save / command）与玩家端口（log）都挂在它上面。
export function assemble({
  app = null,
  manifest = DEFAULT_MANIFEST,
  onWarn = console.warn
} = {}) {
  const build = packs => ({
    packs,
    content: compileContent(packs.map(pack => pack.id), {
      onWarn,
      prelude: { listeners: { ...DAMAGE_LISTENERS, ...systemListeners } }
    })
  })
  // 保留当前选择。顺序变化、同 id 换包都重编；存档不携带选包信息。
  const refresh = (runtime, selection = runtime.content.packs) => {
    const packs = resolveManifest(selection, onWarn)
    if (packs.length === runtime.packs.length && packs.every((pack, i) => pack === runtime.packs[i])) return null
    return build(packs)
  }
  return createRuntime({ app, ...build(resolveManifest(manifest, onWarn)), refresh })
}

// 预览执行同步装配。房间的 fill 闭包捕获各自的 arcts，预览结束后恢复在玩的一局。
function withPreview(manifest, inspect) {
  const saved = [ROOMS, LAYOUTS, DECORATES, Packs].map(table => [table, new Map(table)])
  const terrainCount = TILE_PROPS.length
  try {
    return inspect(assemble({ manifest }))
  } finally {
    for (const [table, copy] of saved) {
      table.clear()
      for (const [key, value] of copy) table.set(key, value)
    }
    for (let code = terrainCount; code < TILE_PROPS.length; code++) {
      delete T[TILE_NAME[code]]
      delete TILE_NAME[code]
      delete TILE_VISUAL[code]
    }
    TILE_PROPS.length = terrainCount
  }
}

export function previewContent(manifest) {
  return withPreview(manifest, ({ content }) => {
    const { packs, options = {}, ui, achievements, assets, assetPatches, materials } = content
    return { manifest: packs, options, ui, achievements, assets, assetPatches, materials }
  })
}

// 在临时世界里走真实建图路径，不挂载角色、触发开局事件或访问当前冒险。
export function traceGeneration({ manifest, seed = 0, depth = 1, options } = {}) {
  return withPreview(manifest, runtime => {
    const trace = createGenerationTrace()
    const values = resolveOptions(runtime.content.options ?? {}, options)
    const { world } = createWorld([], { runtime, seed, depth, options: values, trace })
    const { width, height } = world.curLevel
    return { frames: trace.frames, regionId: trace.regionId, width, height }
  })
}
