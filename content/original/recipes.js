// original 包的首批炼金配方。每条固定：空瓶 + 种子 → 产物，顺序无关。
// 配方只描述数据；执行和界面查询由 alchemy.js 的 alchemy 系统提供。
export const RECIPES = [
  {
    id: 'brew-potion',
    name: '露心药水',
    inputs: [
      { kind: 'item.seed-dewheart', quantity: 2 },
      { kind: 'item.bottle', quantity: 1 }
    ],
    output: 'item.potion',
    desc: '把两粒露心草之种熬成一瓶治疗药水。'
  },
  {
    id: 'brew-antidote',
    name: '解毒饮',
    inputs: [
      { kind: 'item.seed-dewheart', quantity: 1 },
      { kind: 'item.seed-coldmoss', quantity: 1 },
      { kind: 'item.bottle', quantity: 1 }
    ],
    output: 'item.antidote',
    desc: '露心草打底、冷苔收住毒性，能解掉身上的中毒。'
  },
  {
    id: 'brew-ward',
    name: '护身饮',
    inputs: [
      { kind: 'item.seed-stoneleaf', quantity: 2 },
      { kind: 'item.bottle', quantity: 1 }
    ],
    output: 'item.ward-draught',
    desc: '两片石叶的粉在瓶里沉成一层硬壳，喝下去能挡物理伤害。'
  },
  {
    id: 'brew-fire-dew',
    name: '火露',
    inputs: [
      { kind: 'item.seed-emberbud', quantity: 1 },
      { kind: 'item.seed-stoneleaf', quantity: 1 },
      { kind: 'item.bottle', quantity: 1 }
    ],
    output: 'item.fire-dew',
    desc: '炭芽的火种用石叶压住，装瓶后泼出去才烧。'
  },
  {
    id: 'brew-cold-dew',
    name: '冷露',
    inputs: [
      { kind: 'item.seed-coldmoss', quantity: 2 },
      { kind: 'item.bottle', quantity: 1 }
    ],
    output: 'item.cold-dew',
    desc: '冷苔的寒气凝成露水，能浇灭一小片火。'
  },
  {
    id: 'brew-purge-dew',
    name: '净雾露',
    inputs: [
      { kind: 'item.seed-coldmoss', quantity: 1 },
      { kind: 'item.seed-stoneleaf', quantity: 1 },
      { kind: 'item.bottle', quantity: 1 }
    ],
    output: 'item.purge-dew',
    desc: '冷苔与石叶一起泡开，泼出去能洗掉一片瘴气。'
  }
]
