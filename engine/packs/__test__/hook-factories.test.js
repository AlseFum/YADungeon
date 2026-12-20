import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble, installJsonPack } from '../../api/index.js'
import { defineJsonPack, definePack, Packs, registerPack } from '../index.js'

test('JS 包提供具名工厂，纯 JSON 包在类别校验前解析行为，普通字符串不变', t => {
  const lib = definePack({ id: 'hf-library', load: () => ({
    hookFactory: {
      hfValue: ({ args }) => () => args[0],
      hfOption: { rules: { amount: { short: 'a' } }, handler: ({ values }) => () => values.amount }
    }
  }) })
  const data = defineJsonPack({
    id: 'hf-data', requires: [lib.id],
    char: { 'mob.hf': { maxHp: 1, chooseAction: 'hfValue wait', performAction: 'hfValue done' } },
    plant: { 'plant.hf': { on_activate: 'hfOption -a 7', desc: 'hfValue literal' } },
    heap: { 'heap.hf': { peek: 'hfValue 12' } }
  })
  for (const pack of [lib, data]) {
    registerPack(pack)
    t.after(() => Packs.delete(pack.id))
  }
  const manifest = ['core', lib.id, data.id]
  for (let i = 0; i < 2; i++) {
    const { arcts } = assemble({ manifest }).content
    assert.equal(arcts['mob.hf'].chooseAction(), 'wait')
    assert.equal(arcts['mob.hf'].performAction(), 'done')
    assert.equal(arcts['plant.hf'].on_activate(), 7)
    assert.equal(arcts['plant.hf'].desc, 'hfValue literal')
    assert.equal(arcts['heap.hf'].peek(), '12')
  }
})

test('JSON 源码不能同步装载；未授权或非严格 true 都不能安装', async t => {
  const id = 'hf-denied'
  t.after(() => Packs.delete(id))
  const json = JSON.stringify({ id, hookFactory: { hfDenied: { handler: '() => () => true' } } })
  assert.throws(() => defineJsonPack(json))
  for (const approve of [undefined, () => false, async () => 'yes']) {
    await assert.rejects(installJsonPack(json, { approve }))
    assert.equal(Packs.has(id), false)
  }
})

test('授权后的 JSON 包可在同包监听和道具使用中引用工厂，重新装配读档后仍生效', async t => {
  const id = 'hf-approved'
  t.after(() => Packs.delete(id))
  const spec = {
    id, requires: ['core'],
    hookFactory: {
      hfWait: { handler: '({ args }) => ({ world }) => { world.gold += Number(args[0]) }' },
      hfUse: { rules: { amount: {} }, handler: '({ values }) => (item, world) => { world.gold += values.amount; return true }' }
    },
    listeners: { 'wait:rest': 'hfWait 2' },
    item: { 'item.hf': { usage: ['use'], consumable: false, on_use: 'hfUse --amount 4' } }
  }
  let request
  const pack = await installJsonPack(JSON.stringify(spec), { approve: async info => { request = info; return true } })
  assert.equal(request.id, id)
  assert.ok(request.digest)
  assert.equal(request.hookFactory.hfUse.handler, spec.hookFactory.hfUse.handler)
  assert.equal(Packs.get(id), pack)
  const manifest = ['core', id]
  const rt = assemble({ manifest }).newRun({ hero: true, seed: 1 })
  const { result: { id: itemId } } = await rt.command({ type: 'give', kind: 'item.hf' })
  rt.world.gold = 0
  await rt.command({ type: 'wait' })
  assert.equal(rt.world.gold, 2)
  const resumed = assemble({ manifest }).resumeRun(rt.toSnapshot())
  await resumed.command({ type: 'use', itemId, usage: 'use' })
  assert.equal(resumed.world.gold, 6)
})

test('导入前检查规则、固定数据副本；审批中改动输入不会替换已审查的源码', async t => {
  const id = 'hf-snapshot'
  t.after(() => Packs.delete(id))
  const entry = { handler: '() => () => 12', rules: { a: 'x', b: 'x' } }
  const input = { id, hookFactory: { hfSnapshot: entry }, plant: { mint: { on_activate: 'hfSnapshot' } } }
  await assert.rejects(installJsonPack(input, { approve: assert.fail }), /rules/)
  delete entry.rules
  await installJsonPack(input, { approve: ({ hookFactory }) => {
    assert.ok(Object.isFrozen(hookFactory.hfSnapshot))
    entry.handler = '() => () => 99'
    return true
  } })
  const rt = assemble({ manifest: ['core', id] })
  assert.equal(rt.content.arcts.mint.on_activate(), 12)
})

test('签名包导入后使用原有 hook 引用；篡改普通字段也拒绝，且不回退确认', async t => {
  const { factoryMessage } = await import('../../api/index.js')
  const { publicKey, privateKey } = await crypto.subtle.generateKey('Ed25519', false, ['sign', 'verify'])
  const name = 'hfVerified'
  const id = 'hf-signed'
  t.after(() => Packs.delete(id))
  const spec = { id, signatureSource: 'author', hookFactory: { [name]: { handler: '() => () => 9' } },
    plant: { mint: { on_activate: name } } }
  const sig = await crypto.subtle.sign('Ed25519', privateKey, factoryMessage(spec, name))
  spec.hookFactory[name].signature = Buffer.from(sig).toString('base64')
  const options = { trustedKeys: new Map([['author', publicKey]]), approve: assert.fail }
  await assert.rejects(installJsonPack({ ...spec, label: 'changed' }, options), /签名验证失败/)
  await installJsonPack(spec, options)
  assert.equal(assemble({ manifest: ['core', id] }).content.arcts.mint.on_activate(), 9)
})

test('不同包不能覆盖已注册的同名工厂', t => {
  const ids = ['hf-owner', 'hf-other']
  for (const id of ids) {
    registerPack(definePack({ id, load: () => ({ hookFactory: { hfConflict: () => () => id } }) }))
    t.after(() => Packs.delete(id))
  }
  assert.throws(() => assemble({ manifest: ['core', ...ids] }), /hfConflict/)
})
