<script setup>
import PixelPanel from '../components/PixelPanel.vue'
import { game, tracked } from '../session/game.js'
import { passable } from '../session/engine.js'

defineEmits(['close'])
const floor = tracked(() => {
  const map = game.world?.curLevel
  if (!map) return null
  let explored = 0
  let total = 0
  for (let pos = 0; pos < map.grid.length; pos++) {
    if (!passable(map, pos)) continue
    total++
    if (map.visited[pos]) explored++
  }
  return {
    depth: game.world.depth,
    percent: total ? Math.floor(explored * 100 / total) : 0,
    found: map.visited[map.exit]
  }
})
</script>

<template>
  <PixelPanel title="楼层信息" icon="stairs" tone="floor" @close="$emit('close')">
    <dl v-if="floor">
      <dt>当前楼层</dt><dd>第 {{ floor.depth }} 层<template v-if="Number.isFinite(game.maxDepth)"> / 共 {{ game.maxDepth }} 层</template></dd>
      <dt>探索进度</dt><dd>{{ floor.percent }}%</dd>
      <dt>本层出口</dt><dd>{{ floor.found ? '已发现' : '未发现' }}</dd>
    </dl>
  </PixelPanel>
</template>

<style scoped>
dl { display: grid; grid-template-columns: auto 1fr; gap: 10px 16px; margin: 0; }
dt { color: var(--ink-dim); }
dd { margin: 0; text-align: right; color: var(--gold-hi); }
</style>
