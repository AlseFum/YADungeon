import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble, COMMAND, KIND, query, REASON } from '../index.js'

test('命令接口区分未开局、未知命令和正常回合', async () => {
  const game = assemble()
  assert.deepEqual(await game.command({ type: COMMAND.WAIT }), {
    status: 'rejected', reason: REASON.GAME_ENDED
  })
  game.newRun({ hero: true, seed: 3 })
  assert.equal((await game.command({ type: 'missing' })).reason, REASON.UNKNOWN_COMMAND)
  const result = await game.command({ type: COMMAND.WAIT })
  assert.equal(result.status, 'completed')
  assert.equal(result.turn.cost, 1)
})

test('地图和背包查询返回当前世界的引用，不修改存档', () => {
  const game = assemble().newRun({ hero: true, seed: 3 })
  const { world } = game
  const before = game.toSnapshot()
  const hero = query.heroOf(world)
  assert.equal(query.cellAt(world, hero.pos).entity, hero)
  assert.equal(query.cellAt(world, -1), null)
  const [item] = query.inventoryOf(world)
  assert.ok(item)
  assert.equal(query.itemOf(world, item.id), item)
  assert.equal(game.toSnapshot(), before)
})

test('旧格式和未知版本在替换当前世界之前被拒绝', () => {
  const game = assemble().newRun({ hero: true, seed: 3 })
  const world = game.world
  const snapshot = JSON.parse(game.toSnapshot())
  for (const saveVersion of [undefined, 1, 999]) {
    assert.throws(() => game.resumeRun({ ...snapshot, saveVersion }), /存档版本/)
    assert.equal(game.world, world)
  }
})

test('存档原文和已解析快照都可以恢复并继续同一局', async () => {
  const game = assemble().newRun({ hero: true, seed: 3 })
  const raw = game.toSnapshot()
  const a = assemble().resumeRun(raw)
  const b = assemble().resumeRun(JSON.parse(raw))
  assert.equal(a.toSnapshot(), b.toSnapshot())
  assert.deepEqual(query.inventoryOf(a.world).map(item => item.id), query.inventoryOf(game.world).map(item => item.id))
  const wait = { type: COMMAND.WAIT }
  assert.deepEqual(await a.command(wait), await b.command(wait))
  assert.equal(a.world.now, game.world.now + 1)
  assert.equal(a.toSnapshot(), b.toSnapshot())
})

test('宿主收到选格请求，回答后同一条命令完成', async () => {
  const requests = []
  const game = assemble({ app: {
    async select(request) {
      requests.push(request)
      return { ok: true, value: request.from + 1 }
    }
  } }).newRun({ hero: true, seed: 3 })
  const hero = query.heroOf(game.world)
  const staff = query.inventoryOf(game.world).find((item) => item.kind === 'item.stun-staff')
  const charges = staff.charges
  const result = await game.command({ type: COMMAND.USE, itemId: staff.id, usage: 'use' })
  assert.equal(requests.length, 1)
  assert.equal(requests[0].kind, KIND.CELL)
  assert.equal(requests[0].from, hero.pos)
  assert.equal(result.status, 'completed')
  assert.equal(staff.charges, charges - 1)
})
