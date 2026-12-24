// 图集顺序与重绘脚本共享。客户端只加载帧名，不打包像素画的源稿。
export const icons = [
  'coin', 'bone', 'lymph', 'salt', 'iron', 'wax', 'glass', 'ash', 'stone', 'tube', 'bottle', 'case', 'book',
  'photo', 'letter', 'shoe', 'watch', 'sign', 'ticket', 'apple', 'bread', 'fig', 'jerky', 'feast', 'fruit',
  'salve', 'tonic', 'quiet', 'oil', 'wine', 'candle', 'rust', 'boneSword', 'glassKnife', 'hollow', 'bell',
  'bloodBlade', 'silver', 'yesterday', 'coat', 'mail', 'lamp', 'ring', 'signet', 'meat', 'blood', 'flask', 'relic',
  'moth', 'leech', 'worm', 'shell', 'shadow', 'seed', 'magpie', 'feather',
  ...Array.from({ length: 22 }, (_, i) => `token${i}`)
]
