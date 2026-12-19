// 图标图集 256×128，矩形与项目图标生成器保持一致。
export const ICONS = {
  enter: [0, 0, 16, 16],
  gold: [17, 0, 17, 16],
  journal: [136, 0, 17, 15],
  prefs: [102, 0, 14, 14],
  exit: [0, 16, 15, 11],
  stats: [128, 16, 16, 13],
  seed: [176, 16, 15, 10],
  shuffle: [240, 32, 15, 12],
  chevron: [240, 16, 13, 10],
  target: [0, 32, 16, 16],
  info: [16, 32, 14, 14],
  warning: [32, 32, 14, 14],
  unchecked: [48, 32, 12, 12],
  checked: [64, 32, 12, 12],
  close: [80, 32, 11, 11],
  backpack: [0, 48, 16, 16],
  wait: [16, 48, 16, 16],
  magnify: [32, 48, 14, 14],
  buffs: [64, 48, 16, 15],
  stairs: [0, 64, 15, 16],
  skull: [0, 80, 8, 8],
  alert: [16, 80, 8, 8],
  depth: [32, 80, 6, 7],
  coin: [168, 80, 7, 7],
  energy: [168, 88, 8, 7]
}

// 地形图集帧（Shattered 的 sewers 布局）。
export const FRAME = {
  FLOOR: 0,
  FLOOR_DECO: 1,
  FLOOR_ALT_1: 6,
  FLOOR_ALT_2: 12,
  ENTRANCE: 16,
  EXIT: 17,
  WATER_EDGE: 32, // 透明岸线，北、东、南、西分别占 1、2、4、8
  FLAT_DOOR: 56,
  FLAT_DOOR_OPEN: 57,
  // 踩过的草沿用绿草底纹，渲染时叠加倒伏的草叶。
  GRASS: 2,
  WORN_GRASS: 2,
  RUBBLE: 70,
  RAISED_WALL: 80,
  RAISED_WALL_DOOR: 88,
  RAISED_WALL_ALT: 96,
  RAISED_DOOR: 112,
  RAISED_DOOR_OPEN: 113,
  RAISED_DOOR_SIDEWAYS: 116,
  WALL_INTERNAL: 144,
  WALL_OVERHANG: 192,
  DOOR_SIDEWAYS_OVERHANG: 208,
  DOOR_SIDEWAYS_OVERHANG_CLOSED: 212,
  DOOR_OVERHANG: 224,
  DOOR_OVERHANG_OPEN: 225,
  DOOR_SIDEWAYS: 227
}

export function filmFromJson(json, img, row = -1) {
  if (!json || !img) return null
  const [cw, ch] = json.cell || [img.width, img.height]
  const cols = Math.floor(img.width / cw)
  const rows = Math.floor(img.height / ch)
  const offset = row >= 0 ? Math.max(0, Math.min(rows - 1, row)) * cols : 0
  const maxFrame = row >= 0 ? cols - 1 : cols * rows - 1
  const rects = {}
  for (const [name, anim] of Object.entries(json.anims || {})) {
    if (anim.of) continue
    rects[name] = (anim.frames || [0]).map((id) => {
      const f = offset + Math.max(0, Math.min(maxFrame, id))
      return { sx: (f % cols) * cw, sy: Math.floor(f / cols) * ch, sw: cw, sh: ch }
    })
  }
  for (const [name, anim] of Object.entries(json.anims || {})) {
    if (anim.of && rects[anim.of]) rects[name] = rects[anim.of]
  }
  return { cw, ch, rects, anims: json.anims || {} }
}

export function frameAt(film, anim, t, fps) {
  if (!film) return null
  const list = film.rects[anim] || film.rects.idle
  if (!list?.length) return null
  const meta = film.anims[anim] || film.anims.idle || {}
  const rate = fps || meta.fps || 6
  const loop = meta.loop !== false
  let i = Math.floor((t / 1000) * rate)
  i = loop ? i % list.length : Math.min(i, list.length - 1)
  return list[i]
}
