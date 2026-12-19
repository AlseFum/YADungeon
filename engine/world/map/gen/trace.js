// 调试帧只保存值，不保留内容包的闭包、原型或世界引用。参数函数仅展示名字。
const describe = (value, depth = 0) => {
  if (typeof value === 'function') return value.name || '函数'
  if (!value || typeof value !== 'object') return String(value)
  if (depth >= 3) return '…'
  if (Array.isArray(value)) return `[${value.map(v => describe(v, depth + 1)).join(', ')}]`
  return Object.entries(value).map(([key, v]) => `${key}=${describe(v, depth + 1)}`).join(' · ')
}

const objectsOf = ({ map, world }) => {
  const objects = []
  const seen = new Set()
  const add = (pos, obj, category) => {
    if (!obj || !Number.isInteger(pos) || pos < 0 || pos >= map.grid.length) return
    objects.push({ pos, kind: obj.kind ?? category, category })
  }
  for (const [key, category] of [['heaps', 'heap'], ['plants', 'plant'], ['ground', 'item'], ['entities', 'char']]) {
    for (const [pos, ref] of Object.entries(map[key])) {
      const obj = typeof ref === 'object' ? ref : world.entities[ref] ?? world.items[ref]
      if (!obj || seen.has(obj)) continue
      seen.add(obj)
      add(Number(pos), obj, key === 'entities' ? obj.category ?? category : category)
    }
  }
  for (const [pos, cell] of Object.entries(map.blobs)) {
    for (const id of Object.keys(cell)) add(Number(pos), world.entities[id], 'blob')
  }
  return objects
}

const roomOf = ({ x, y, w, h, type, index }, i) => ({ x, y, w, h, type, index: index ?? i })
const labels = { rooms: '房间清单', paint: '绘制房间', markers: '出入口', link: '连接走廊' }

export function createGenerationTrace() {
  const frames = []
  const placements = []
  return {
    frames,
    regionId: null,
    placement(spec, room, type) {
      const label = spec.type === type ? type : `${spec.type} → ${type}`
      placements.push(`${label} ${room ? `${room.w}×${room.h}` : '未落位'}`)
    },
    record(ctx, stage, step, rooms = ctx.rooms, room) {
      const { map, entrance, exit } = ctx
      const { name, layout, decorate, fn, ...args } = step
      const operation = name || decorate || fn?.name || fn?.run?.name || '自定义步骤'
      const frame = {
        stage, name: labels[stage] ?? (stage === 'layout' ? layout : operation),
        grid: Array.from(map.grid), rooms: rooms.map(roomOf), objects: objectsOf(ctx),
        entrance, exit, params: describe(args)
      }
      if (stage === 'layout') {
        // 实际尺寸只能在落位后得知。回填清单，同时保留布局前的原始栅格。
        const list = frames.at(-1)
        list.rooms = rooms.map(roomOf)
        const lines = placements.length ? placements : rooms.map(r => `${r.type} ${r.w}×${r.h}`)
        list.params = lines.map((line, i) => `${i + 1}. ${line}`).join('\n')
      }
      if (stage === 'markers') frame.params = `入口=${entrance ?? '无'} · 出口=${exit ?? '无'}`
      if (stage === 'paint') frame.params = `${rooms.length} 间房`
      if (stage === 'fill') {
        frame.name = `${room.index + 1}. ${room.type} · ${operation}`
        frame.params = [`(${room.x}, ${room.y}) ${room.w}×${room.h}`, frame.params].filter(Boolean).join(' · ')
      }
      frames.push(frame)
    }
  }
}
