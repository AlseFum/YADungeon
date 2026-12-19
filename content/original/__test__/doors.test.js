import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble } from '../../../engine/api/index.js'
import { T, passable, neighbours } from '../../../engine/api/query.js'

test('原版门只出现在房间与直通道之间，两侧有墙且不连放', () => {
  const rt = assemble()
  for (const seed of [1, 3, 11]) {
    for (let depth = 1; depth <= 10; depth++) {
      const map = rt.newRun({ seed, depth, hero: true }).world.curLevel
      const { width, grid, rooms } = map
      const inRoom = pos => rooms.some(({ x, y, w, h }) =>
        pos % width >= x && pos % width < x + w && pos >= y * width && pos < (y + h) * width)
      const reachable = new Set([map.entrance])
      for (const pos of reachable) {
        for (const next of neighbours(map, pos, false)) if (passable(map, next)) reachable.add(next)
      }
      const label = `seed ${seed} 第 ${depth} 层`
      assert.ok(reachable.has(map.exit), label)
      grid.forEach((tile, pos) => {
        if (tile !== T.EMPTY || inRoom(pos)) return
        const open = neighbours(map, pos, false).filter(next => passable(map, next))
        if (open.length !== 2 || open[0] + open[1] !== 2 * pos || !open.some(inRoom)) return
        const side = Math.abs(open[0] - pos) === 1 ? width : 1
        if (grid[pos - side] === T.WALL && grid[pos + side] === T.WALL) {
          assert.ok(open.some(next => grid[next] === T.DOOR), `${label} 漏门 ${pos}`)
        }
      })
      grid.forEach((tile, pos) => {
        if (tile !== T.DOOR) return
        const open = neighbours(map, pos, false).filter(next => passable(map, next))
        assert.equal(open.length, 2, label)
        assert.equal(open[0] + open[1], 2 * pos, label)
        assert.ok(!inRoom(pos) && open.some(inRoom), label)
        assert.ok(open.every(next => grid[next] !== T.DOOR), label)
        const side = Math.abs(open[0] - pos) === 1 ? width : 1
        assert.equal(grid[pos - side], T.WALL, label)
        assert.equal(grid[pos + side], T.WALL, label)
      })
    }
  }
})
