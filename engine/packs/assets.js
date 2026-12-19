import { isFunction, isNonEmptyString, isObject } from '../../lib/type.js'

const localName = /^[^.#\s]+$/
const fullName = /^[^.#\s]+(?:\.[^.#\s]+)+$/
const assetRef = /^[^.#\s]+(?:\.[^.#\s]+)+(?:#[^#\s]+)?$/
const natural = n => Number.isSafeInteger(n) && n >= 0
const positive = n => natural(n) && n > 0

function check(ok, message) {
  if (!ok) throw new TypeError(message)
}

export function checkMaterialId(id, where) {
  check(typeof id === 'string' && fullName.test(id), `${where}.material 应使用完整材质 ID`)
}

function checkAsset(spec, id) {
  check(isObject(spec) && ['image', 'atlas', 'sprite', 'ninepatch'].includes(spec.type), `${id}: 无效资源类型 type`)
  check(isNonEmptyString(spec.src), `${id}: src 应为非空字符串`)
  if (spec.film !== undefined) check(isNonEmptyString(spec.film), `${id}: film 应为 URL`)
  if (spec.frameWidth !== undefined || spec.frameHeight !== undefined) {
    check(positive(spec.frameWidth) && positive(spec.frameHeight), `${id}: frameWidth/frameHeight 应为正整数`)
  }
  if (spec.row !== undefined) check(natural(spec.row), `${id}: row 应为非负整数`)
  if (spec.scale !== undefined) check(Number.isFinite(spec.scale) && spec.scale > 0, `${id}: scale 应为正数`)
  if (spec.animations !== undefined) check(isObject(spec.animations), `${id}: animations 应为对象`)
  if (spec.border !== undefined) {
    const b = spec.border
    check(natural(b) || (Array.isArray(b) && b.length === 4 && b.every(natural)) ||
      (isObject(b) && ['left', 'top', 'right', 'bottom'].every(k => natural(b[k]))), `${id}: 无效 border`)
  }
  if (spec.frames !== undefined) {
    check(isObject(spec.frames), `${id}: frames 应为对象`)
    for (const [name, frame] of Object.entries(spec.frames)) {
      const rect = Array.isArray(frame) && frame.length === 4 && natural(frame[0]) && natural(frame[1]) &&
        positive(frame[2]) && positive(frame[3])
      check(/^[^#\s]+$/.test(name) && (natural(frame) || rect), `${id}: 无效 frames.${name}`)
    }
  }
}

// 编译期只走静态链，不执行包内函数。精确帧优先，整图替换沿用输入帧。
function resolveStatic(ref, patches) {
  const seen = new Set()
  while (true) {
    const [id, frame] = ref.split('#')
    const key = Object.hasOwn(patches, ref) ? ref : id
    if (!Object.hasOwn(patches, key)) return ref
    if (seen.has(ref)) throw new Error(`assetPatches 循环：${[...seen, ref].join(' → ')}`)
    seen.add(ref)
    const next = patches[key]
    if (isFunction(next)) return null
    ref = key === id && frame && !next.includes('#') ? `${next}#${frame}` : next
  }
}

// 跨包引用在所有表收齐后检查。缺图只警告，保留声明供宿主回退。
export function compileAssets(content, declarations, onWarn) {
  const assets = {}, materials = {}, assetPatches = {}
  for (const { pack, ...decl } of declarations) {
    for (const [table, out] of Object.entries({ assets, materials, assetPatches })) {
      if (decl[table] === undefined) continue
      check(isObject(decl[table]), `${pack}.${table} 应为对象`)
      for (const [key, value] of Object.entries(decl[table])) {
        if (table === 'assetPatches') {
          check(assetRef.test(key) && (isFunction(value) || (typeof value === 'string' && assetRef.test(value))),
            `${pack}.assetPatches.${key} 应使用完整资源引用`)
          check(!Object.hasOwn(out, key), `assetPatches 补丁冲突：${key} (${pack})`)
          out[key] = value
          continue
        }
        const id = `${pack}.${key}`
        check(localName.test(key) && fullName.test(id), `${id} 应使用局部${table}名`)
        check(!Object.hasOwn(out, id), `${table} 重复声明：${id}`)
        if (table === 'assets') checkAsset(value, id)
        out[id] = table === 'assets' ? { ...value, pack } : value
      }
      content[table] = out
    }
  }

  const warned = new Set()
  const visiting = new Set()
  function inspect(ref, where) {
    if (isFunction(ref)) return
    if (isObject(ref)) {
      const { variants, weights } = ref
      check(Array.isArray(variants) && variants.length, `${where}: variants 应为非空数组`)
      if (weights !== undefined) {
        check(Array.isArray(weights) && weights.length === variants.length &&
          weights.every(n => Number.isFinite(n) && n >= 0) && weights.some(n => n > 0), `${where}: 无效 weights`)
      }
      check(!visiting.has(ref), `${where}: variants 循环`)
      visiting.add(ref)
      for (const variant of variants) inspect(variant, where)
      visiting.delete(ref)
      return
    }
    check(typeof ref === 'string' && assetRef.test(ref), `${where} 应使用完整资源引用`)
    const target = resolveStatic(ref, assetPatches)
    if (!target || warned.has(target)) return
    const [id, frame] = target.split('#')
    const spec = assets[id]
    if (!spec || (frame && !/^\d+$/.test(frame) && !Object.hasOwn(spec.frames ?? {}, frame))) {
      warned.add(target)
      onWarn?.(`${where}: 缺少资源或帧 ${target}`)
    }
  }
  for (const key of Object.keys(assetPatches)) inspect(key, 'assetPatches')
  for (const [id, material] of Object.entries(materials)) {
    if (isFunction(material)) continue
    check(isObject(material), `${id}: 材质应为对象或函数`)
    for (const [key, ref] of Object.entries(material)) inspect(ref, `${id}.${key}`)
  }
  for (const [kind, arct] of content.arcts) {
    if (arct.display?.texture != null) inspect(arct.display.texture, `${kind}.display.texture`)
  }
  if (Array.isArray(content.regions)) for (const region of content.regions) {
    const id = region?.material
    if (id == null || isFunction(id)) continue
    checkMaterialId(id, region.id)
    if (!Object.hasOwn(materials, id)) onWarn?.(`${region.id}: 缺少材质 ${id}`)
  }
}
