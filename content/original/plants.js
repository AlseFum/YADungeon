// original 包的植物：露心草、炭芽、冷苔、石叶，以及向阳草、悲苔、致盲草、
// 风暴藤、魔皇草、迅蓟。踩踏触发（plant 类别的一次性契约）；采集由 alchemy.js 的 harvest 处理。
import { vfxEmit } from '../../engine/api/content.js'
import { burnTerrain, clearStatus, extinguishFire, ignite, raiseStatus } from './actions.js'

const bloom = (plant, world, char, effect, color, amount) => {
  const text = [effect, amount > 0 ? `+${amount}` : ''].filter(Boolean).join(' ')
  vfxEmit(world, amount == null ? 'plant' : 'heal', {
    targetId: char?.id, cell: plant.pos, amount, text, color, plant: plant.kind
  })
}

export const SEED_OF_PLANT = {
  'plant.dewheart': 'item.seed-dewheart',
  'plant.emberbud': 'item.seed-emberbud',
  'plant.coldmoss': 'item.seed-coldmoss',
  'plant.stoneleaf': 'item.seed-stoneleaf',
  'plant.sungrass': 'item.seed-sungrass',
  'plant.sorrowmoss': 'item.seed-sorrowmoss',
  'plant.blindweed': 'item.seed-blindweed',
  'plant.stormvine': 'item.seed-stormvine',
  'plant.mageroyal': 'item.seed-mageroyal',
  'plant.swiftthistle': 'item.seed-swiftthistle'
}

export const PLANT_OF_SEED = {
  'item.seed-dewheart': 'plant.dewheart',
  'item.seed-emberbud': 'plant.emberbud',
  'item.seed-coldmoss': 'plant.coldmoss',
  'item.seed-stoneleaf': 'plant.stoneleaf',
  'item.seed-sungrass': 'plant.sungrass',
  'item.seed-sorrowmoss': 'plant.sorrowmoss',
  'item.seed-blindweed': 'plant.blindweed',
  'item.seed-stormvine': 'plant.stormvine',
  'item.seed-mageroyal': 'plant.mageroyal',
  'item.seed-swiftthistle': 'plant.swiftthistle'
}

export const PLANTS = {
  'plant.dewheart': {
    display: { texture: 'original.plants#dewheart', name: '露心草', glyph: '"', unicode: '❀', color: '#7ed4a8' },
    desc: '叶心含着一小汪清水，踩碎时能润一润伤口。',
    on_activate(plant, world, { char }) {
      if (!char) return false
      const before = char.hp
      char.hp = Math.min(char.maxHp ?? char.hp, char.hp + 4)
      bloom(plant, world, char, '', '#87f5a8', char.hp - before)
      world.runtime?.log?.(`露心草的水汽润过伤口，hp=${char.hp}/${char.maxHp}`)
      return true
    }
  },

  'plant.emberbud': {
    display: { texture: 'original.plants#emberbud', name: '炭芽', glyph: '"', unicode: '✹', color: '#e08a4a' },
    desc: '芽苞里裹着一撮暗红的火种，碰破就会烧起来。',
    on_activate(plant, world, { char } = {}) {
      ignite(world, plant.pos)
      burnTerrain(world, plant.pos)
      bloom(plant, world, char, '引燃', '#ff974d')
      world.runtime?.log?.('炭芽炸开，火苗窜了起来。')
      return true
    }
  },

  'plant.coldmoss': {
    display: { texture: 'original.plants#coldmoss', name: '冷苔', glyph: '"', unicode: '❄', color: '#9fd8ef' },
    desc: '摸上去冰凉的苔藓，能把附近的热气吸走。',
    on_activate(plant, world, { char } = {}) {
      const cleared = extinguishFire(world, plant.pos, 3)
      bloom(plant, world, char, cleared ? '灭火' : '寒气', '#94eaff')
      world.runtime?.log?.(cleared ? `冷苔散出寒气，熄掉了 ${cleared} 格火。` : '冷苔散出一阵寒气。')
      return true
    }
  },

  'plant.stoneleaf': {
    display: { texture: 'original.plants#stoneleaf', name: '石叶', glyph: '"', unicode: '❖', color: '#b8b8a8' },
    desc: '叶片硬得像石片，捏碎后会在皮肤上留下一层薄壳。',
    on_activate(plant, world, { char }) {
      if (!char) return false
      raiseStatus(world, char, 'status.ward', { ttl: 8, ward: 2 })
      bloom(plant, world, char, '护身', '#ffda80')
      world.runtime?.log?.('石叶的粉末覆在身上，像多了一层薄壳。')
      return true
    }
  },

  'plant.sungrass': {
    display: { texture: 'original.plants#sungrass', name: '向阳草', glyph: '"', unicode: '☀', color: '#e8d86a' },
    desc: '叶片朝着光舒展，踩碎时会散出暖意，回一点生命和饱食。',
    on_activate(plant, world, { char }) {
      if (!char) return false
      const before = char.hp
      char.hp = Math.min(char.maxHp ?? char.hp, char.hp + 5)
      if (char.id === world.heroId) world.satiety = Math.min(300, (world.satiety ?? 240) + 20)
      bloom(plant, world, char, '', '#87f5a8', char.hp - before)
      world.runtime?.log?.(`向阳草的暖意漫开，hp=${char.hp}/${char.maxHp}`)
      return true
    }
  },

  'plant.sorrowmoss': {
    display: { texture: 'original.plants#sorrowmoss', name: '悲苔', glyph: '"', unicode: '♣', color: '#7a9a5a' },
    desc: '颜色发暗的苔藓，踩碎后毒粉会沾在皮肤上。',
    on_activate(plant, world, { char }) {
      if (!char) return false
      raiseStatus(world, char, 'status.poison', { ttl: 3 })
      bloom(plant, world, char, '中毒', '#a4e956')
      world.runtime?.log?.('悲苔的毒粉沾了上来，伤口开始发麻。')
      return true
    }
  },

  'plant.blindweed': {
    display: { texture: 'original.plants#blindweed', name: '致盲草', glyph: '"', unicode: '✾', color: '#c8c8d8' },
    desc: '揉碎会冒出呛人的白汁，糊住眼睛后什么都看不清。',
    on_activate(plant, world, { char }) {
      if (!char) return false
      raiseStatus(world, char, 'status.blind', { ttl: 10 })
      bloom(plant, world, char, '致盲', '#ded8ff')
      world.runtime?.log?.('致盲草的汁液糊住眼睛，眼前只剩一团白雾。')
      return true
    }
  },

  'plant.stormvine': {
    display: { texture: 'original.plants#stormvine', name: '风暴藤', glyph: '"', unicode: '⚡', color: '#b8a6e8' },
    desc: '藤蔓里攒着静电，碰一下会电得人手脚不听使唤。',
    on_activate(plant, world, { char }) {
      if (!char) return false
      raiseStatus(world, char, 'status.stun', { layers: 2 })
      bloom(plant, world, char, '战栗', '#c69aff')
      world.runtime?.log?.('风暴藤窜出一串电火花，手脚一阵发颤。')
      return true
    }
  },

  'plant.mageroyal': {
    display: { texture: 'original.plants#mageroyal', name: '魔皇草', glyph: '"', unicode: '✿', color: '#d88ad8' },
    desc: '带着清爽香气的紫花，踩碎后能驱散身上常见的负面状态。',
    on_activate(plant, world, { char }) {
      if (!char) return false
      const kinds = ['status.poison', 'status.slow', 'status.stun', 'status.blind', 'status.terror']
      const cleared = kinds.filter((kind) => clearStatus(world, char, kind))
      bloom(plant, world, char, cleared.length ? '净化' : '', '#ff9ee8')
      world.runtime?.log?.(cleared.length
        ? `魔皇草清掉了 ${cleared.length} 种负面状态。`
        : '魔皇草散发着清爽的香气。')
      return true
    }
  },

  'plant.swiftthistle': {
    display: { texture: 'original.plants#swiftthistle', name: '迅蓟', glyph: '"', unicode: '⚘', color: '#9ad0a0' },
    desc: '嚼起来辛辣提神。本作没有加速效果：踩碎后能解除迟缓，并回复少量生命与饱食。',
    on_activate(plant, world, { char }) {
      if (!char) return false
      const cleared = clearStatus(world, char, 'status.slow')
      const before = char.hp
      char.hp = Math.min(char.maxHp ?? char.hp, char.hp + 2)
      if (char.id === world.heroId) world.satiety = Math.min(300, (world.satiety ?? 240) + 10)
      bloom(plant, world, char, cleared ? '解除迟缓' : '', '#87f5a8', char.hp - before)
      world.runtime?.log?.(`迅蓟的辛香冲散了迟缓，精神一振，hp=${char.hp}/${char.maxHp}`)
      return true
    }
  }
}
