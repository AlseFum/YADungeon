// 独立示例包：只需要 core，自带外观、地图、职业、药箱和深层测试工具。
// 不读取也不补丁 original；两个包同时启用时各走各的规则和资源。
import { definePack } from '../../../engine/api/content.js'
import { frostAssets, frostPatches } from './frost.js'
import {
  kitOptions, kitSlots, kitSystem, kitViews, potion, startKit
} from './kit.js'
import {
  endings, startTools, toolItems, toolListeners, toolViews
} from './toolbox.js'

// 只用引擎内置房间；出口避开密室，入口仍在首间普通房。
const exitRoom = ({ rooms, entrance, width }) => {
  const x = entrance % width
  const y = Math.floor(entrance / width)
  let best = 0
  let farthest = -1
  for (const room of rooms) {
    if (room.index === 0 || room.type === 'secret') continue
    const distance = Math.abs(room.x + Math.floor(room.w / 2) - x)
      + Math.abs(room.y + Math.floor(room.h / 2) - y)
    if (distance > farthest) {
      best = room.index
      farthest = distance
    }
  }
  return best
}

const region = {
  id: 'demo-dungeon', material: 'core.sewers', weight: 1,
  size: { width: 37, height: 25 },
  steps: (world) => {
    const steps = [
      { room: 'standard', count: 3 },
      { room: 'cave', count: 1 },
      { room: 'secret', count: 1 },
    ]
    if ((world.depth ?? 1) >= 2) steps.push({ room: 'cave', count: 1, size: 'large' })
    steps.push({ layout: 'rooms', entrance: 0, exit: exitRoom, order: 'mst' })
    return steps
  }
}

export const demo = definePack({
  id: 'demo', label: '独立示例', requires: ['core'],
  description: '只依赖核心的示例包：霜纹外观、随身药箱、深层罗盘与四种结局测试，可直达第 10000 层。',
  load({ arcts }) {
    arcts.declare('item', 'item.demo-potion', potion)
    for (const [kind, spec] of Object.entries(toolItems)) arcts.declare('item', kind, spec)
    return {
      assets: frostAssets,
      assetPatches: frostPatches,
      config: { maxDepth: 10000 },
      regions: [region],
      systems: [kitSystem],
      endings,
      options: kitOptions,
      ui: {
        views: { ...kitViews, ...toolViews },
        slots: kitSlots
      },
      listeners: {
        'run:beforeStart': [{
          order: 30,
          fn(ctx) {
            startTools(ctx)
            startKit(ctx)
          }
        }],
        ...toolListeners
      }
    }
  }
})
