// 敌人物件贴图由 public/assets/sprites/foe-*.png + 同名帧表提供；由 scripts/art/actors.py 生成。
const names = [
  'gnoll', 'crab', 'swarm', 'skeleton', 'dm100', 'guard', 'necromancer', 'thief', 'bat', 'spinner',
  'dm200', 'ghoul', 'warlock', 'monk', 'golem', 'succubus', 'eye', 'scorpio', 'piranha',
  'goo', 'tengu', 'shopkeeper',
  'fire-elemental', 'frost-elemental', 'shock-elemental', 'chaos-elemental',
  'shaman-red', 'shaman-blue', 'shaman-purple'
]

export const foeAssets = Object.fromEntries(names.map(name => [name, {
  type: 'sprite', src: `/assets/sprites/foe-${name}.png`, film: `/assets/sprites/foe-${name}.json`
}]))
