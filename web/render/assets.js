import { filmFromJson, frameAt } from './art.js'

const BASE = import.meta.env?.BASE_URL || '/'
const images = new Map()
const films = new Map()

function url(src) {
  return src.startsWith('/assets/') ? BASE + src.slice(1) : src
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`贴图加载失败：${src}`))
    image.src = src
  })
}

async function loadFilm(src) {
  const response = await fetch(src)
  if (!response.ok) throw new Error(`帧表加载失败：${src} (${response.status})`)
  return response.json()
}

// 缓存加载中的请求，失败后允许下次切换时重试。
function cached(cache, src, load) {
  if (!cache.has(src)) {
    const pending = load(src)
    cache.set(src, pending)
    pending.catch(() => {
      if (cache.get(src) === pending) cache.delete(src)
    })
  }
  return cache.get(src)
}

function prune(cache, used) {
  for (const src of cache.keys()) {
    if (!used.has(src)) cache.delete(src)
  }
}

// 只散列格子所在的世界和坐标，绘制次数不会推进游戏随机流。
function variant({ variants, weights }, { world, x, y }) {
  const key = JSON.stringify([world?.rng?.seed, world?.depth, x, y])
  let hash = 2166136261
  for (const char of key) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b)
  const ratio = (hash >>> 0) / 2 ** 32
  if (!weights) return variants[Math.floor(ratio * variants.length)]
  const sizes = variants.map((_, i) => Math.max(0, weights[i] ?? 1))
  let offset = ratio * sizes.reduce((sum, size) => sum + size, 0)
  for (const [i, size] of sizes.entries()) {
    offset -= size
    if (offset < 0) return variants[i]
  }
  return variants[0]
}

function rectangle(asset, name) {
  const { image, film, frames, row = -1 } = asset
  const index = name == null ? 0 : /^\d+$/.test(name) ? Number(name) : frames?.[name]
  if (Array.isArray(index)) {
    const [sx, sy, sw, sh] = index
    return { sx, sy, sw, sh }
  }
  if (!Number.isInteger(index) || index < 0) return null
  const sw = asset.frameWidth ?? film?.cw ?? image.width
  const sh = asset.frameHeight ?? film?.ch ?? image.height
  const cols = Math.floor(image.width / sw)
  if (row >= 0 && index >= cols) return null
  const line = row >= 0 ? Math.min(row, Math.floor(image.height / sh) - 1) : Math.floor(index / cols)
  return { sx: (index % cols) * sw, sy: line * sh, sw, sh }
}

export async function loadAssets({ assets = {}, assetPatches = {}, materials = {} } = {}) {
  const loaded = new Map()
  const errors = []
  const seen = new Set()
  function missing(message) {
    if (!seen.has(message)) {
      seen.add(message)
      errors.push(message)
    }
    return null
  }

  const usedImages = new Set()
  const usedFilms = new Set()
  const tasks = Object.entries(assets).map(async ([id, spec]) => {
    if (!spec?.src) return missing(`资源缺少地址：${id}`)
    try {
      const src = url(spec.src)
      const filmSrc = spec.film && url(spec.film)
      usedImages.add(src)
      if (filmSrc) usedFilms.add(filmSrc)
      const [image, json] = await Promise.all([
        cached(images, src, loadImage),
        filmSrc && cached(films, filmSrc, loadFilm).catch(error => missing(`${id}：${error.message}`))
      ])
      const asset = { ...spec, image, film: null }
      loaded.set(id, asset)
      if (json || spec.animations) {
        const cell = json?.cell ?? [spec.frameWidth ?? image.width, spec.frameHeight ?? image.height]
        const anims = { ...json?.anims, ...spec.animations }
        asset.film = filmFromJson({ cell, anims }, image, spec.row)
      }
    } catch (error) {
      missing(`资源加载失败：${id}：${error.message}`)
    }
  })
  // 在等待前释放旧内容独占的地址，较慢的旧请求完成时不会清理新缓存。
  prune(images, usedImages)
  prune(films, usedFilms)
  await Promise.all(tasks)

  function get(id) {
    return loaded.get(id) ?? missing(`缺少资源：${id}`)
  }

  function choose(value, ctx, label) {
    try {
      if (typeof value !== 'function' && !Array.isArray(value?.variants)) return value
      const visited = new Set()
      while (typeof value === 'function' || Array.isArray(value?.variants)) {
        if (visited.has(value) || visited.size >= 64) return missing(`引用循环或嵌套过深：${label}`)
        visited.add(value)
        value = typeof value === 'function' ? value(ctx) : variant(value, ctx)
      }
      return value
    } catch (error) {
      return missing(`${label} 选择失败：${error?.message ?? error}`)
    }
  }

  function material(materialId, key, ctx = {}) {
    let entry = choose(materialId, ctx, '材质')
    const visited = new Set()
    while (typeof entry === 'string') {
      if (visited.has(entry)) return missing(`材质循环：${entry}`)
      visited.add(entry)
      if (!Object.hasOwn(materials, entry)) return missing(`缺少材质：${entry}`)
      entry = choose(materials[entry], ctx, entry)
    }
    // 材质可以只覆盖部分地形，空槽交给渲染器使用默认贴图。
    return entry && Object.hasOwn(entry, key) ? entry[key] ?? null : null
  }

  // 预先关联数字帧与具名帧，精确引用优先于别名和整图补丁。
  const aliases = new Map()
  for (const [id, spec] of Object.entries(assets)) {
    for (const [name, index] of Object.entries(spec?.frames ?? {})) {
      if (!Number.isInteger(index)) continue
      const numeric = `${id}#${index}`
      const named = `${id}#${name}`
      if (Object.hasOwn(assetPatches, numeric)) aliases.set(named, numeric)
      if (Object.hasOwn(assetPatches, named)) aliases.set(numeric, named)
    }
  }
  const hasPatches = Object.keys(assetPatches).length > 0

  function resolve(value, ctx) {
    let ref = typeof value === 'string' ? value : choose(value, ctx, '资源')
    if (typeof ref !== 'string' || !ref) return null
    if (ctx.raw || !hasPatches) return ref
    const visited = new Set()
    while (true) {
      const [id, name] = ref.split('#')
      const key = Object.hasOwn(assetPatches, ref) ? ref : aliases.get(ref) ?? id
      if (!Object.hasOwn(assetPatches, key)) return ref
      if (visited.has(key)) {
        missing(`资源补丁循环：${key}`)
        return ref
      }
      visited.add(key)
      const next = choose(assetPatches[key], ctx, `补丁 ${key}`)
      if (typeof next !== 'string' || !next) return ref
      // 整图替换沿用原帧，精确补丁则可以指向另一张完整图片。
      ref = key === id && name != null && !next.includes('#') ? `${next}#${name}` : next
    }
  }

  function draw(value, ctx, anim, clock) {
    const ref = resolve(value, ctx)
    if (!ref) return null
    const [id, name] = ref.split('#')
    const asset = get(id)
    if (!asset) return null
    const { image, film } = asset
    const play = name == null && film && (anim != null || (clock != null && film.rects.idle))
    const rect = play ? frameAt(film, anim ?? 'idle', clock ?? 0) : rectangle(asset, name)
    if (rect) {
      const { sx, sy, sw, sh } = rect
      if (sx >= 0 && sy >= 0 && sw > 0 && sh > 0 && sx + sw <= image.width && sy + sh <= image.height) {
        return { image, sx, sy, sw, sh, id }
      }
    }
    return missing(`缺少或越界的帧：${ref}${play ? ` (${anim ?? 'idle'})` : ''}`)
  }

  function frame(ref, ctx = {}) {
    return draw(ref, ctx, null, ctx.clock)
  }

  function animation(ref, anim, clock, ctx = {}) {
    return draw(ref, ctx, anim, clock)
  }

  return { get, frame, animation, material, errors }
}
