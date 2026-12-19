import { defineSystem, give } from '../../../engine/api/content.js'

export const potion = {
  usage: ['use'], action: 'use', consumable: true, stackable: 5, value: 8,
  display: { texture: 'core.items#potion', name: '示例药水', glyph: '!', unicode: '🧪', color: '#e06a9a' },
  desc: '独立示例里的药水，恢复 6 点生命。',
  on_use(item, world, { char }) {
    char.hp = Math.min(char.maxHp, char.hp + 6)
    world.runtime?.log?.(`喝下示例药水，hp=${char.hp}/${char.maxHp}`)
    return true
  }
}

const isMember = world => world.options['demo.role'] === 'alchemist'
const remaining = world => world.demoCharges ?? 0
const capacity = world => world.options['demo.charges']

async function choose(ctx) {
  if (!isMember(ctx.world) || !remaining(ctx.world)) return ctx.reject('没有可用的调配次数')
  let effect = ctx.payload.effect
  if (effect == null) {
    const answer = await ctx.ui.modal({ view: 'demo.kit' })
    if (!answer.ok) return ctx.reject('cancel')
    effect = answer.value
  }
  if (!['heal', 'gold'].includes(effect)) return ctx.reject('未知的调配方式')
  ctx.intent = { type: 'demoDistill', effect }
}

function mix(ctx) {
  const { world, runtime, actor, effect } = ctx
  if (!actor || !isMember(world) || !remaining(world)) return
  if (effect === 'heal') actor.hp = Math.min(actor.maxHp, actor.hp + 5)
  else if (effect === 'gold') world.gold += 2
  else return
  world.demoCharges--
  runtime.log(effect === 'heal' ? '调配了治疗精华，恢复至多 5 点生命。' : '提炼出 2 枚金币。')
  ctx.result = true
}

export const kitSystem = defineSystem({
  name: 'demo',
  fields: ['demoCharges'],
  queries: { isMember, remaining, capacity },
  commands: { demoDistill: [['demoDistill:choose', choose]] },
  bind: (actor, { effect }) => ({ effect }),
  actions: { demoDistill: [['demoDistill:mix', mix]] }
})

export function startKit({ world, hero, runtime }) {
  if (!hero || !isMember(world)) return
  world.demoCharges = capacity(world)
  give(world, hero, runtime.content.arcts['item.demo-potion'], { quantity: 2 })
}

const member = ({ queries }) => queries.demo.isMember()

export const kitViews = {
  kit: {
    title: '随身调配',
    render: ({ queries }) => [
      { type: 'text', text: `剩余 ${queries.demo.remaining()} 次。确认后消耗一回合。` },
      { type: 'button', icon: 'flask', text: '治疗精华 · 恢复 5 点生命', submit: 'heal' },
      { type: 'button', icon: 'gold', text: '提炼黄金 · 获得 2 枚金币', submit: 'gold' },
      { type: 'button', text: '收起药箱', cancel: true }
    ]
  },
  rolePicker: {
    render: ({ option, value }) => [
      { type: 'row', children: option.choices.map(choice => ({
        type: 'button', text: choice.label, selected: value === choice.id, setValue: choice.id
      })) },
      { type: 'text', text: option.choices.find(choice => choice.id === value)?.description }
    ]
  }
}

export const kitSlots = {
  'play.actions': [{
    id: 'distill', visible: ctx => member(ctx) && ctx.queries.demo.remaining() > 0,
    render: () => ({ type: 'button', icon: 'kit', text: '随身调配', command: { type: 'demoDistill' } })
  }],
  'hud.meters': [{
    id: 'kit', visible: ctx => member(ctx) && ctx.options['demo.showMeter'],
    render: ({ queries }) => ({ type: 'progress', label: '药箱', value: queries.demo.remaining(), max: queries.demo.capacity() })
  }],
  'hero.stats': [{
    id: 'kit', visible: member,
    render: ({ queries }) => ({ type: 'stat', label: '药箱余量', value: `${queries.demo.remaining()} / ${queries.demo.capacity()}` })
  }]
}

export const kitOptions = {
  role: {
    type: 'choice', label: '身份', default: 'wanderer',
    choices: [
      { id: 'wanderer', label: '探索者', description: '没有随身药箱，但带着深层罗盘和结局印章。' },
      { id: 'alchemist', label: '炼金术士', description: '额外获得药箱、两瓶示例药水；药箱可治疗或提炼金币。' }
    ],
    ui: { slot: 'newRun.hero', component: 'cards', view: 'demo.rolePicker', order: 10 }
  },
  charges: {
    label: '随身调配次数', type: 'integer', min: 1, max: 5, default: 3,
    dependsOn: ['demo.role'], enabled: ({ options }) => options['demo.role'] === 'alchemist',
    ui: { slot: 'newRun.hero', component: 'slider', order: 20 }
  },
  showMeter: {
    label: '显示药箱余量', type: 'boolean', edit: 'runtime', default: true,
    visible: ({ options }) => options['demo.role'] === 'alchemist',
    ui: { slot: 'newRun.rules' }
  }
}
