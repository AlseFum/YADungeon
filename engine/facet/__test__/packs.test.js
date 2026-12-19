import test from 'node:test'
import assert from 'node:assert/strict'
import { assemble, previewContent } from '../../api/index.js'
import { definePack, declareUsage, usageOf, SUM } from '../../api/content.js'
import { Packs, compileContentAsync } from '../../packs/index.js'

function register(t, id, decl) {
  Packs.set(id, definePack({ id, load: () => decl }))
  t.after(() => Packs.delete(id))
}

test('多包贡献按声明顺序合并，运行期查询绑定当前世界，切包不污染其他会话', t => {
  register(t, 'score', {
    facetQueries: { score: SUM },
    facets: [{ name: 'rich', answers: ['score'], resolve: (_, __, { world }) => world.gold }]
  })
  register(t, 'bonus', {
    facets: [{ name: 'bonus', answers: ['score'], resolve: (_, __, { bonus }) => bonus }]
  })
  const manifest = ['core', 'score', 'bonus']
  const a = assemble({ manifest }).newRun({ hero: true })
  const b = assemble({ manifest: ['core', 'score'] }).newRun({ hero: true })
  const obj = { traits: ['bonus', 'rich'] }
  a.world.gold = 3
  b.world.gold = 9
  const score = a.queries.facet.score
  assert.deepEqual(score.explain(obj, { bonus: 2 }), {
    value: 5, parts: [{ source: 'rich', value: 3 }, { source: 'bonus', value: 2 }]
  })
  const save = a.toSnapshot()
  a.newRun({ hero: true })
  assert.equal(score(obj, { bonus: 2 }), 2)
  a.resumeRun(save)
  assert.equal(score(obj, { bonus: 2 }), 5)
  a.newRun({ manifest: ['core'], hero: true })
  assert.equal(a.queries.facet.score, undefined)
  assert.equal(b.queries.facet.score(obj, { bonus: 2 }), 9)
})

test('静态介绍、实例与显式世界分别解析自己的 usage，预览和重复装配互不干扰', async t => {
  register(t, 'inspect', { facets: [declareUsage('inspectable', 'inspect')] })
  const manifest = ['core', 'original', 'inspect']
  const a = assemble({ manifest }).newRun({ hero: true })
  const item = Object.values(a.world.items).find(item => item.kind === 'item.stun-staff')
  item.traits = ['inspectable']
  previewContent(manifest)
  const saved = a.toSnapshot()
  a.resumeRun(saved)
  const restored = a.world.items[item.id]
  assert.ok(usageOf(restored).includes('inspect'))
  assert.ok(usageOf(restored, { world: a.world }).includes('inspect'))
  assert.equal(usageOf(restored, { world: assemble({ manifest: ['core'] }).newRun().world }).includes('inspect'), false)
  const content = await compileContentAsync(manifest)
  assert.deepEqual(content.arcts.meta('item.ration', 'intro').usage, ['eat'])
  assert.deepEqual(content.facets.usage(restored), ['inspect'])
})

test('重复查询和未声明的查询在编译时报告', t => {
  register(t, 'dup', { facetQueries: { usage: SUM } })
  register(t, 'missing', { facets: [{ name: 'cold', answers: ['temperature'], resolve: () => 0 }] })
  assert.throws(() => assemble({ manifest: ['dup'] }), /duplicate facet query usage/)
  assert.throws(() => assemble({ manifest: ['missing'] }), /cold -> temperature/)
})
