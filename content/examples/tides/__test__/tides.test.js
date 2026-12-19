import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble, traceGeneration, query } from '../../../../engine/api/index.js'

const manifest = ['core', 'tides']

test('潮汐庭院逐步生成，回放末帧与正式地图一致，水闸有门框且各庭连通', () => {
  const rt = assemble({ manifest })
  for (let seed = 0; seed < 24; seed++) {
    const depth = seed % 5 + 1
    const { frames, width, height } = traceGeneration({ manifest, seed, depth })
    const stages = frames.filter(frame => frame.stage === 'decorate')
    assert.equal(new Set(stages.map(frame => frame.name)).size, stages.length)
    const linked = frames.find(frame => frame.stage === 'link')
    const connected = new Set([linked.entrance])
    const level = { ...linked, width, height }
    for (const pos of connected) {
      for (const p of query.neighbours(level, pos, false)) if (query.passable(level, p)) connected.add(p)
    }
    for (const room of linked.rooms) {
      assert.ok(connected.has((room.y + (room.h >> 1)) * width + room.x + (room.w >> 1)), '主廊应连接所有庭院')
    }
    assert.ok(connected.has(linked.exit), '主廊阶段就应打通上下楼梯')
    const ford = frames.findIndex(frame => frame.name.includes('汀步'))
    assert.ok(frames[ford].grid.some((v, p) => v === query.T.RUBBLE && frames[ford - 1].grid[p] === query.T.WATER))
    for (const [i, frame] of frames.entries()) {
      if (i) assert.ok(frame.grid.some((tile, pos) => tile !== frames[i - 1].grid[pos]), `${seed} ${frame.name}`)
    }
    const map = rt.newRun({ seed, depth, hero: true }).world.curLevel
    assert.deepEqual(frames.at(-1).grid, Array.from(map.grid))
    assert.equal(map.rooms.length, 12)
    const reached = new Set([map.entrance])
    for (const pos of reached) {
      for (const next of query.neighbours(map, pos, false)) if (query.passable(map, next)) reached.add(next)
    }
    assert.ok(reached.has(map.exit))
    assert.equal(map.grid.filter(tile => tile === query.T.DOOR).length, 15)
    map.grid.forEach((tile, pos) => {
      if (query.passable(map, pos)) assert.ok(reached.has(pos))
      if (tile === query.T.DOOR) {
        const open = query.neighbours(map, pos, false).filter(p => query.passable(map, p))
        assert.equal(open.length, 2)
        assert.equal(open[0] + open[1], 2 * pos)
      }
    })
  }
})
