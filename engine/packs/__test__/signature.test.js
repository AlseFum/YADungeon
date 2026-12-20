import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { authorizeFactories, factoryMessage } from '../signature.js'

const handler = 'function ({ args }) { return () => args[0] }'
const sample = () => ({
  id: 'sample', signatureSource: 'author',
  hookFactory: { a: { handler }, b: { handler } },
  item: { rose: { value: 1, signature: '留在消息里' } }
})

async function signed() {
  const { publicKey, privateKey } = await crypto.subtle.generateKey('Ed25519', false, ['sign', 'verify'])
  const spec = sample()
  for (const name of Object.keys(spec.hookFactory)) {
    const bytes = await crypto.subtle.sign('Ed25519', privateKey, factoryMessage(spec, name))
    spec.hookFactory[name].signature = Buffer.from(bytes).toString('base64')
  }
  return { spec, trustedKeys: new Map([['author', publicKey]]) }
}

test('签名消息绑定名称，排序对象键，保留数组顺序、中文和业务字段中的 signature', () => {
  const spec = {
    id: '包',
    hookFactory: { a: { signature: 'ignored', handler: '() => 1' } },
    data: { signature: 'yes', 2: [true, null], 10: 0 }
  }
  assert.equal(new TextDecoder().decode(factoryMessage(spec, 'a')),
    '["yadungeon.hookFactory.v1","a",{"data":{"10":0,"2":[true,null],"signature":"yes"},"hookFactory":{"a":{"handler":"() => 1"}},"id":"包"}]')
  assert.throws(() => factoryMessage(spec, 'unknown'), /未知工厂/)
})

test('所有工厂验签成功时不询问；重新排列键不改变验签结果', async () => {
  const { spec, trustedKeys } = await signed()
  const { a, b } = spec.hookFactory
  await authorizeFactories({ ...spec, hookFactory: { b, a } }, { trustedKeys, approve: assert.fail })
  await authorizeFactories({ id: spec.id }, { approve: assert.fail })
})

test('已知来源下篡改包、同名规则、其他工厂或签名都不能退回手工授权', async () => {
  const { spec, trustedKeys } = await signed()
  for (const change of [
    row => { row.id = 'other' },
    row => { row.item.rose.value++ },
    row => { row.hookFactory.b.handler = '() => 0' },
    row => { row.hookFactory.a.rules = { flag: true } },
    row => { row.hookFactory.a.signature = row.hookFactory.b.signature },
    row => { row.hookFactory.b.signature = 'invalid' },
    row => { delete row.hookFactory.a.signature; row.hookFactory.b.signature = '' }
  ]) {
    const copy = structuredClone(spec)
    change(copy)
    await assert.rejects(authorizeFactories(copy, { trustedKeys, approve: assert.fail }), /签名验证失败/)
  }
})

test('未知来源、无来源和混合签名均整包确认，只接受明确 true', async () => {
  const { spec, trustedKeys } = await signed()
  const unsigned = sample()
  delete unsigned.signatureSource
  const mixed = structuredClone(spec)
  delete mixed.hookFactory.a.signature
  for (const row of [unsigned, mixed, { ...spec, signatureSource: 'other' }]) {
    let calls = 0
    await authorizeFactories(row, { trustedKeys, approve: async request => {
      calls++
      assert.equal(request.id, row.id)
      assert.equal(request.signatureSource, row.signatureSource)
      assert.equal(request.hookFactory, row.hookFactory)
      assert.match(request.digest, /^[a-f0-9]{64}$/)
      return true
    } })
    assert.equal(calls, 1)
    await assert.rejects(authorizeFactories(row, { trustedKeys }), /未授权/)
    await assert.rejects(authorizeFactories(row, { trustedKeys, approve: async () => 1 }), /未授权/)
  }
})

test('人工确认摘要覆盖所有字段和签名，不受属性插入顺序影响', async () => {
  const digests = []
  const approve = ({ digest }) => { digests.push(digest); return true }
  const hookFactory = { x: { handler: '() => 0' } }
  await authorizeFactories({ id: 'demo', hookFactory }, { approve })
  await authorizeFactories({ hookFactory, id: 'demo' }, { approve })
  await authorizeFactories({ hookFactory, id: 'demo', extra: 1 }, { approve })
  await authorizeFactories({ hookFactory: { x: { ...hookFactory.x, signature: 'abc' } }, id: 'demo' }, { approve })
  assert.equal(digests[0], createHash('sha256').update(JSON.stringify({ hookFactory, id: 'demo' })).digest('hex'))
  assert.equal(digests[0], digests[1])
  assert.equal(new Set(digests).size, 3)
})

test('危险关键词一律在任何验签与授权前被拦截', async () => {
  const { spec, trustedKeys } = await signed()
  spec.hookFactory.a.signature = 'invalid'
  for (const keyword of ['requestAnimationFrame', 'fetch', 'window', 'localStorage', 'import', 'Function', 'setTimeout']) {
    spec.hookFactory.b.handler = `() => ${keyword}`
    await assert.rejects(authorizeFactories(spec, { trustedKeys, approve: assert.fail }), /sample\.hookFactory\.b：危险关键词/)
    await assert.rejects(authorizeFactories(spec, { approve: assert.fail }), /危险关键词/)
  }
})
