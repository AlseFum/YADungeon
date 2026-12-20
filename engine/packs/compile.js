import { ArctScope, Category } from '../arct/index.js'
import { isFunction, isObject, isPromise, isString } from '../../lib/type.js'
import { createBus, on } from '../../lib/pipeline.js'
import { stringToFn } from '../../lib/hook.js'
import { installFactories, resolveHooks } from './factories.js'
import { installAchievements } from './achievements.js'
import { installEndings } from './endings.js'
import { compileFacets } from '../facet/compile.js'
import { compileOptions } from './options.js'
import { compileAssets } from './assets.js'
import { compileUI } from './ui.js'
import { resolveManifest } from './manifest.js'
import { CONTENT, mark } from '../world/ref.js'

/* 类型：
    compileContent(manifest: Manifest, options?: CompileOptions): Content
    async compileContentAsync(manifest: Manifest, options?: CompileOptions): Promise<Content>
    contentManifest(content: Content): ContentManifest
    Content = { packs: string[], arcts: ArctScope, ['hooks']: Bus }
      外加 pack 声明的各内容表（loot / regions / …）：applyDecl 按 mergers 合并或交 ArctScope。
    CompileOptions = {
      onWarn?: (message: string) => void,
      mergers?: TableMergers, prelude?: any
    }
      prelude 与 pack 的 decl 同形，packId 记作 'engine'。
    TableMergers = Record<string, (current: any, value: any) => any>
    ContentManifest = string[]
      已编译 pack 的 id，按加载顺序。
    Manifest = PackRef[] | null
      manifest 归一与解析见 ./manifest.js。
*/

// Content 是 manifest 的编译产物。arcts 与 loot/regions 等表同属它，而非各自单独装配。
// hooks 是事件点总线：与 arcts 一样随 content 编译出来、随 runtime 走，不进存档
// （world.runtime 是非枚举隐藏字段，dehydrate 的 {...world} 会跳过它）。
// 这里只造空壳：packs/arcts/hooks 三张表，内容表由 applyDecl 逐个填。
// runtime 组装时把同一张表挂到 runtime.bus，别处一律用它。
const createEmptyContent = () => mark({ packs: [], arcts: new ArctScope(), ['hooks']: createBus() }, CONTENT)

// ---------------------------------------------------------------- 监听器声明

// 一条监听器：函数 | 具名钩子字符串 | { fn | hook, order, name }。
// 字符串走 lib/hook.js，所以 JSON pack 也能装监听器。
const listenerOf = (raw, where) => {
  if (isFunction(raw)) return { fn: raw }
  if (isString(raw)) return { fn: stringToFn(raw, where) }
  if (isObject(raw)) {
    const fn = isString(raw.hook) ? stringToFn(raw.hook, where) : raw.fn
    if (isFunction(fn)) return { fn, order: raw.order, name: raw.name }
  }
  throw new TypeError(`${where}: listener must be a function, a hook string, or { fn }`)
}

// decl.listeners：{ 'point': entry | [entry...] }。同一个点可以被多个 pack 各挂一条。
const installListeners = (bus, decl, packId) => {
  if (!isObject(decl)) throw new TypeError('listeners must be an object of point -> listener(s)')
  for (const [point, raw] of Object.entries(decl)) {
    for (const entry of Array.isArray(raw) ? raw : [raw]) {
      const { fn, order = 0, name = null } = listenerOf(entry, `${point} listener`)
      on(bus, point, fn, { order, name, pack: packId })
    }
  }
}

// ---------------------------------------------------------------- decl -> content

// applyDecl(content: Content, decl: any, mergers: TableMergers, packId?: string | null): Content
const applyDecl = (content, decl, mergers, packId = null) => {
  if (!isObject(decl)) return content
  if (decl.categories) throw new Error('packs cannot declare categories; categories are static')
  for (const [key, value] of Object.entries(decl)) {
    if (key === 'categories') continue
    if (key === 'endings' || key === 'endingCollectors') { installEndings(content, packId, key, value); continue }
    if (key === 'achievements') { installAchievements(content, packId, value); continue }
    // 系统按包顺序追加。条件声明可以没有系统，空项直接跳过。
    if (key === 'systems') {
      for (const system of Array.isArray(value) ? value : [value]) {
        if (!system?.name || !isFunction(system.run) || !isFunction(system.perform)) continue
        content.systems ??= []
        content.systems.push(system)
        installListeners(content.hooks, system.listeners, packId)
      }
      continue
    }
    if (key === 'listeners') { installListeners(content['hooks'], value, packId); continue }
    if (Category.get(key)) {
      for (const [name, spec] of Object.entries(value ?? {})) {
        const resolved = resolveHooks(spec, `${packId}.${key}.${name}`)
        content.arcts.declare(key, resolved.kind ?? name, resolved)
      }
      continue
    }
    content[key] = mergers[key] ? mergers[key](content[key], value) : value
  }
  return content
}

const enginePrelude = { id: 'engine' }

// arct 继承需要按顺序可见；参数补丁和跨包界面引用在所有定义到齐后统一检查。
function compilation(manifest, { onWarn = console.warn, mergers = {}, prelude = null }) {
  const packs = resolveManifest(manifest, onWarn)
  const content = createEmptyContent()
  const declarations = []
  const apply = (owner, decl) => {
    const pack = owner.id
    const { hookFactory, options, optionPatches, ui, facets, facetQueries, assets, materials, assetPatches, ...tables } = decl ?? {}
    installFactories(owner, hookFactory)
    declarations.push({ pack, options, optionPatches, ui, facets, facetQueries, assets, materials, assetPatches })
    applyDecl(content, tables, mergers, pack)
  }
  if (prelude) apply(enginePrelude, prelude)
  return {
    packs,
    load: pack => pack.load({ hasPack: id => packs.some(p => p.id === id), content, arcts: content.arcts, scope: content.arcts }),
    add(pack, decl) {
      apply(pack, decl)
      content.packs.push(pack.id)
    },
    finish() {
      compileAssets(content, declarations, onWarn)
      if (declarations.some(d => d.facets || d.facetQueries)) {
        content.facets = compileFacets(declarations, content.arcts)
      }
      if (declarations.some(d => d.options || d.optionPatches)) content.options = compileOptions(declarations)
      if (declarations.some(d => d.ui || d.options)) {
        const ui = compileUI(declarations, content.options)
        if (declarations.some(d => d.ui)) content.ui = ui
      }
      for (const { id, ui } of Object.values(content.endings ?? {})) {
        if (ui.view && !content.ui?.views[ui.view]) throw new Error(`${id} 引用了不存在的页面 ${ui.view}`)
      }
      return content
    }
  }
}

export function compileContent(manifest, options = {}) {
  const build = compilation(manifest, options)
  for (const pack of build.packs) {
    const decl = build.load(pack)
    if (isPromise(decl)) throw new Error(`pack ${pack.id}: async load() requires compileContentAsync`)
    build.add(pack, decl)
  }
  return build.finish()
}

export async function compileContentAsync(manifest, options = {}) {
  const build = compilation(manifest, options)
  for (const pack of build.packs) build.add(pack, await build.load(pack))
  return build.finish()
}

// Content 的存档身份：已编译 pack 的 id，按加载顺序。
// contentManifest(content: Content): ContentManifest
export function contentManifest(content) {
  return content.packs.slice()
}
