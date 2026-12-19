import test from 'node:test'
import assert from 'node:assert/strict'
import { runBot } from '../pilot.js'

test('engine bot：seed 1-5 都能击败两个 Boss、拿到护符并回到地面', async () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const result = await runBot({ seed, maxSteps: 5000 })
    assert.equal(result.win, true, `seed ${seed} 没通关（${result.reason}，最深 ${result.maxDepth} 层）`)
    assert.equal(result.gameOver, false, `seed ${seed} 死了`)
    assert.equal(result.amulet, true, `seed ${seed} 没拿到护符`)
    assert.equal(result.depth, 1)
    assert.ok(result.steps > 0 && result.steps < 5000)
  }
})
