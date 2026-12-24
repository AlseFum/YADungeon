import {
  $hero, $mount, TYPE, applyDamage, arctsOf, attack, inCells, move, placeEntity, tilePropsAt, vfxEmit, xOf, yOf
} from '../../engine/api/content.js'
import { createChar, isAlive, removeChar } from '../../engine/arct/index.js'
import { cards } from './cards.js'
import { drain, heal, sight } from './vitality.js'
import { floor } from './inventory.js'
import { chase, distance, free, steps, visible } from './foe-path.js'

// ---- 建图与召影 ----

const kind = i => `vanitas.foe.${i}`
const isFoe = c => c?.kind === kind(c?.arcana)
const say = ({ world, foe }, text) => world.runtime.log(`${foe.display.name}${text}`)

function face(i, reversed) {
  const { name } = cards[i]
  return {
    name: reversed ? `逆位·${name}` : name,
    glyph: i.toString(36), unicode: name[0], color: reversed ? '#e99279' : '#ead8aa',
    texture: `vanitas.arcana#${i + (reversed ? 22 : 0)}`
  }
}

// spawnFoe(world, arcts, pos, i, reversed): 未挂载的敌人或 null
export function spawnFoe(world, arcts, pos, i, reversed = false) {
  if (!Number.isInteger(i) || !arcts[kind(i)] || !inCells(world.curLevel, pos) || !free(world, pos)) return null
  if (tilePropsAt(world.curLevel, pos).los) return null
  const foe = createChar(world, arcts[kind(i)], { reversed: !!reversed })
  if (reversed) foe.display = face(i, true)
  if (placeEntity(world, foe, pos)) return foe
  removeChar(world, foe)
  return null
}

// 每位召唤者至多一次。影子从下一拍开始行动，不留战利品，也不再召唤。
const summon = (ctx, i, hp, reversed = false) => {
  const { world, foe } = ctx
  if (foe.noLoot || foe.called) return false
  const at = steps(world, foe.pos).find(p => visible(world.curLevel, foe.pos, p, 2))
  if (at == null) return false
  const shadow = spawnFoe(world, arctsOf(world), at, i, reversed)
  if (!shadow) return false
  foe.called = true
  Object.assign(shadow, { noLoot: true, hp, maxHp: hp, due: world.now + 1 })
  $mount(world, shadow.kind, shadow, world.runtime)
  say(ctx, `唤来${shadow.display.name}的影子。`)
  return true
}

// ---- 预告与出招 ----

const slow = ({ world, hero }) => { hero.slowUntil = Math.max(hero.slowUntil ?? 0, world.now + 3) }
const blind = ({ world, hero }) => {
  hero.blindUntil = Math.max(hero.blindUntil ?? 0, world.now + 3)
  sight(world, hero)
}
const take = (ctx, n) => {
  drain(ctx.world, ctx.hero, n)
  say(ctx, `夺去 ${n} VP。`)
}
const weak = who => who.hp * 2 <= who.maxHp
const allies = ({ world, foe }) => Object.values(world.curLevel.entities)
  .filter(c => c !== foe && isFoe(c) && isAlive(c) && visible(world.curLevel, foe.pos, c.pos, 4))

// 落点与招式都是纯数据。转身、读档或楼梯来回都不能让招式重新瞄准。
const warnings = {
  spot: '离开脚下这格', ring: '留在原地', near: '退到至少两格远', far: '与它相邻或躲到墙后',
  rush: '避开冲锋路线', cross: '避开它的横竖线', diagonal: '避开它的斜线',
  break: '击伤它以打断', still: '别伤害它'
}

const warn = (ctx, name, pattern, damage, options = {}) => {
  const { hero, foe } = ctx
  foe.cast = { pattern, name, aim: hero.pos, damage, ...options }
  // 即使英雄正被减速，至少留一次输入来躲招。runTurn 结尾还会为敌人加 1。
  if (hero.due > foe.due + 1) foe.due = hero.due - 1
  say(ctx, `将使出「${name}」：${warnings[pattern]}。`)
  return true
}

const aligned = (m, a, b) => xOf(m, a) === xOf(m, b) || yOf(m, a) === yOf(m, b)
const diagonal = (m, a, b) => Math.abs(xOf(m, a) - xOf(m, b)) === Math.abs(yOf(m, a) - yOf(m, b))

// 战车沿预告方向逐格冲至原落点，实体、关门、楼梯都能截停它。不会把玩家拖回来。
const rush = ({ world, foe, hero }, aim) => {
  const m = world.curLevel
  if (!aligned(m, foe.pos, aim) || !visible(m, foe.pos, aim, 6)) return false
  const delta = Math.sign(aim - foe.pos) * (yOf(m, aim) === yOf(m, foe.pos) ? 1 : m.width)
  while (foe.pos !== aim && isAlive(foe)) {
    const p = foe.pos + delta
    if (p === hero.pos) return true
    if (!free(world, p) || !move(world, foe, p)) break
  }
  return false
}

const lands = (ctx, { pattern, aim }) => {
  const { world, foe, hero, dist } = ctx
  const m = world.curLevel
  if (pattern === 'rush') return rush(ctx, aim)
  if (!ctx.sees) return false
  switch (pattern) {
    case 'spot': return aim === hero.pos
    case 'ring': return aim !== hero.pos
    case 'near': return dist === 1
    case 'far': return dist > 1
    case 'cross': return aligned(m, foe.pos, hero.pos)
    case 'diagonal': return diagonal(m, foe.pos, hero.pos)
    case 'break': return !foe.cast.hurt
    case 'still': return foe.cast.hurt
  }
}

const release = ctx => {
  const { world, hero, foe } = ctx
  const cast = foe.cast
  const hit = lands(ctx, cast)
  delete foe.cast
  foe.rest = cast.rest ?? 2
  if (!hit) {
    say(ctx, `的「${cast.name}」落空。`)
    return true
  }
  say(ctx, `使出「${cast.name}」。`)
  if (cast.damage) {
    vfxEmit(world, 'attack', { actorId: foe.id, actorCell: foe.pos, targetId: hero.id, cell: hero.pos })
    const type = cast.magic ? TYPE.MAGIC : TYPE.PHYSICAL
    const { hpLoss } = applyDamage(world, hero, cast.damage, { source: foe, type })
    if (!hpLoss || !isAlive(hero)) return true
  }
  if (cast.slow) slow(ctx)
  if (cast.blind) blind(ctx)
  if (cast.vp) take(ctx, cast.vp)
  return true
}

// ---- 牌面 ----

// 每次只做一件事。主动招式返回 false 时照常接近或近战，纯被动也走这条路径。
const advance = ({ world, foe }, goal) => {
  const next = chase(world, foe.pos, goal)
  return next != null && move(world, foe, next)
}

const stride = ctx => {
  if (ctx.dist < 3 || !advance(ctx, ctx.hero.pos)) return false
  if (isAlive(ctx.foe)) advance(ctx, ctx.hero.pos)
  ctx.foe.rest = 2
  say(ctx, '越过了两步之间的时光。')
  return true
}

// 只退一次且绝不隔墙消失，避免追逐战变成无限放风筝。
const retreat = ctx => {
  const { world, foe, hero, dist } = ctx
  if (foe.fled || dist !== 1) return false
  const to = steps(world, foe.pos).find(p => distance(world.curLevel, p, hero.pos) === 2 && visible(world.curLevel, p, hero.pos, 3))
  if (to == null || !move(world, foe, to)) return false
  foe.fled = true
  say(ctx, '往后闪了一步。')
  return true
}

const mend = (ctx, targets, amount) => {
  const who = targets.find(c => c.hp < c.maxHp)
  if (!who || ctx.foe.mended) return false
  ctx.foe.mended = true
  heal(who, amount)
  say(ctx, `为${who === ctx.foe ? '自己' : who.display.name}续上 ${amount} HP。`)
  return true
}

const turnWheel = ctx => {
  const { foe } = ctx
  foe.sunward = !foe.sunward
  return foe.sunward !== foe.reversed
    ? warn(ctx, '正午', 'cross', 7, { rest: 1 })
    : warn(ctx, '黄昏', 'diagonal', 5, { magic: true, rest: 1 })
}

// 世界不复制自己。半血后每次蓄势改用以自身为中心的内、外圈。
const horizon = ctx => {
  const { foe, dist } = ctx
  const inverted = foe.reversed
  if (!weak(foe)) return inverted
    ? warn(ctx, '无路之城', 'ring', 8, { magic: true, vp: 6 })
    : warn(ctx, '昨日之城', 'spot', 8, { magic: true })
  if (dist > 2) return false
  return inverted
    ? warn(ctx, '空心天幕', 'far', 10, { magic: true, rest: 1 })
    : warn(ctx, '收拢天幕', 'near', 13, { rest: 1 })
}

// 牌号与 cards 同序；说明跟行为放在一起，读档时只需恢复 kind 和 reversed。
const faces = [
  { // 0 愚者
    hp: 10, upright: '隔开三格时，偶尔一拍连走两步。', reversed: '第一次贴身会尝试后跳；再接近就不退了。',
    act: ctx => ctx.foe.reversed ? retreat(ctx) : stride(ctx)
  },
  { // I 魔术师
    hp: 9, upright: '在你脚下画下火圈，下一拍移开就能躲过。', reversed: '水银封住退路；下一拍留在原地才安全。',
    act: ctx => ctx.foe.reversed ? warn(ctx, '水银幕', 'ring', 3, { magic: true }) : warn(ctx, '纸火', 'spot', 3, { magic: true })
  },
  { // II 女祭司
    hp: 12, upright: '闭眼念咒，命中原位会短暂致盲。', reversed: '脚下的月匙抽走 6 VP，并让你慢下来。',
    act: ctx => ctx.foe.reversed ? warn(ctx, '月钥', 'spot', 0, { slow: true, vp: 6 }) : warn(ctx, '垂帘', 'spot', 2, { magic: true, blind: true })
  },
  { // III 皇后
    hp: 14, upright: '半血时用最后一朵花为自己恢复 5 HP。', reversed: '仅一次，唤出 4 HP 的愚者之影。',
    act: ctx => ctx.foe.reversed ? summon(ctx, 0, 4) : weak(ctx.foe) && mend(ctx, [ctx.foe], 5)
  },
  { // IV 皇帝
    hp: 16, upright: '完整的印玺抵消首击的 4 点物理伤害。', reversed: '诏令沿横竖线落下，能击伤并减速。',
    guard: (foe, type) => !foe.reversed && !foe.cracked && type === TYPE.PHYSICAL ? 4 : 0,
    act: ctx => ctx.foe.reversed && aligned(ctx.world.curLevel, ctx.foe.pos, ctx.hero.pos) && warn(ctx, '禁行令', 'cross', 6, { slow: true })
  },
  { // V 教皇
    hp: 13, upright: '将唯一一次赦免交给四格内的受伤同伴，恢复 7 HP。', reversed: '赎罪钟收走 8 VP；留在原地可免。',
    act: ctx => ctx.foe.reversed ? warn(ctx, '赎罪钟', 'ring', 0, { vp: 8 }) : mend(ctx, allies(ctx), 7)
  },
  { // VI 恋人
    hp: 16, upright: '四格内看得见同伴时，近战伤害增加 2。', reversed: '只要四格内看不见同伴，近战伤害就增加 2。',
    bonus: ctx => (!!allies(ctx).length !== ctx.foe.reversed ? 2 : 0)
  },
  { // VII 战车
    hp: 18, upright: '沿直线冲至原落点，侧身让开，或借障碍截停。', reversed: '不再冲锋；贴身会蓄势碾压周围并减速。',
    act: ctx => ctx.foe.reversed ? ctx.dist === 1 && warn(ctx, '断轴', 'near', 7, { slow: true })
      : ctx.dist > 1 && aligned(ctx.world.curLevel, ctx.foe.pos, ctx.hero.pos) && warn(ctx, '铁轨', 'rush', 8)
  },
  { // VIII 力量
    hp: 20, upright: '跌到半血后近战伤害增加 3。', reversed: '半血以上时近战伤害增加 3，尽早击伤它。',
    bonus: ({ foe }) => weak(foe) !== foe.reversed ? 3 : 0
  },
  { // IX 隐者
    hp: 17, upright: '你在两格外时亮灯，贴身能避开灼伤与失明。', reversed: '掐灭灯火，令仍与它相邻的人受伤并失明。',
    act: ctx => ctx.foe.reversed ? ctx.dist === 1 && warn(ctx, '吹灯', 'near', 6, { magic: true, blind: true })
      : ctx.dist === 2 && warn(ctx, '举灯', 'far', 5, { magic: true, blind: true })
  },
  { // X 命运之轮
    hp: 19, upright: '先横竖、后斜线，轮流释放重击与魔法。', reversed: '先斜线、后横竖，轮流释放魔法与重击。',
    act: turnWheel
  },
  { // XI 正义
    hp: 21, upright: '近身举秤；在落秤前击伤它就能打断。', reversed: '悬刀时若伤害它，会遭到魔法反击。',
    act: ctx => ctx.dist === 1 && (ctx.foe.reversed ? warn(ctx, '悬刀', 'still', 6, { magic: true }) : warn(ctx, '落秤', 'break', 9))
  },
  { // XII 吊人
    hp: 20, upright: '绳圈锁住脚下这格，若不离开会受伤并减速。', reversed: '倒悬的绳圈只惩罚挪位的人，减速并夺去 10 VP。',
    act: ctx => ctx.foe.reversed ? warn(ctx, '倒悬', 'ring', 0, { vp: 10, slow: true }) : warn(ctx, '绳圈', 'spot', 8, { slow: true })
  },
  { // XIII 死神
    hp: 23, upright: '你不高于半血时，近战伤害增加 3。', reversed: '你高于半血时，近战伤害增加 3。',
    bonus: ({ hero, foe }) => weak(hero) !== foe.reversed ? 3 : 0
  },
  { // XIV 节制
    hp: 22, upright: '你超过半杯 VP 时，杯影向脚下索取 12 VP。', reversed: 'VP 不足或刚好半杯时，杯影会在脚下碎成魔法。',
    act: ctx => ctx.foe.reversed ? ctx.hero.vp * 2 <= ctx.hero.vt && warn(ctx, '碎杯', 'spot', 7, { magic: true })
      : ctx.hero.vp * 2 > ctx.hero.vt && warn(ctx, '分杯', 'spot', 0, { vp: 12 })
  },
  { // XV 恶魔
    hp: 25, upright: '契约生效前若还相邻，支付 12 VP 和一记重击。', reversed: '你的 V Stage 越高，它的近战越重，最多增加 4 点。',
    act: ctx => !ctx.foe.reversed && ctx.dist === 1 && warn(ctx, '画押', 'near', 9, { vp: 12 }),
    bonus: ({ hero, foe }) => foe.reversed ? Math.min(4, hero.vStage) : 0
  },
  { // XVI 高塔
    hp: 28, upright: '塔身每次挡下 3 点物理伤害。半血后坍塌，失去保护。', reversed: '半血时倾覆，连续落石追打原位。',
    guard: (foe, type) => !foe.reversed && !weak(foe) && type === TYPE.PHYSICAL ? 3 : 0,
    act: ctx => ctx.foe.reversed && weak(ctx.foe) && warn(ctx, '倾覆', 'spot', 11, { rest: 0 })
  },
  { // XVII 星星
    hp: 23, upright: '在横竖线上落下星火，命中后夺去 6 VP。', reversed: '斜线上的星火使人失明；避开对角。',
    act: ctx => ctx.foe.reversed ? diagonal(ctx.world.curLevel, ctx.foe.pos, ctx.hero.pos) && warn(ctx, '昏星', 'diagonal', 7, { magic: true, blind: true })
      : aligned(ctx.world.curLevel, ctx.foe.pos, ctx.hero.pos) && warn(ctx, '启明星', 'cross', 7, { magic: true, vp: 6 })
  },
  { // XVIII 月亮
    hp: 25, upright: '第一次见面会唤出一张仅有 6 HP 的逆位月影。', reversed: '半血以上削弱魔法 4 点；月蚀会致盲离开原位的人。',
    guard: (foe, type) => foe.reversed && !weak(foe) && type === TYPE.MAGIC ? 4 : 0,
    act: ctx => ctx.foe.reversed ? warn(ctx, '月蚀', 'ring', 5, { magic: true, blind: true }) : summon(ctx, 18, 6, true)
  },
  { // XIX 太阳
    hp: 28, upright: '光环烧灼身边一圈，命中会失明。', reversed: '余晖烧灼远处并夺去 8 VP；贴身安全。',
    act: ctx => ctx.foe.reversed ? ctx.dist === 2 && warn(ctx, '余晖', 'far', 8, { magic: true, vp: 8 })
      : ctx.dist === 1 && warn(ctx, '白昼', 'near', 8, { magic: true, blind: true })
  },
  { // XX 审判
    hp: 32, upright: '近身读出名单时击伤它，否则承受魔法并失去 10 VP。', reversed: '近身读出名单时不要伤它，否则承受重击与减速。',
    act: ctx => ctx.dist === 1 && (ctx.foe.reversed ? warn(ctx, '拒签', 'still', 12, { slow: true }) : warn(ctx, '点名', 'break', 8, { magic: true, vp: 10 }))
  },
  { // XXI 世界
    hp: 96, upright: '躲开昨日站立之处。半血后天幕向内收拢，退到两格远。', reversed: '留在原地，免受魔法与 VP 损失。半血后天幕中空，贴紧它。',
    act: horizon
  }
]

export const foeLore = faces.map(({ upright, reversed }) => ({ upright, reversed }))

// ---- 行动与战斗管线 ----

const chooseAction = (foe, world) => {
  const hero = $hero(world)
  if (!hero || !isAlive(hero)) return null
  const omen = floor(world)?.omen
  const dist = distance(world.curLevel, foe.pos, hero.pos)
  const radius = omen === 'silence' ? 3 : 6
  const sees = (omen !== 'sleep' || dist <= 2) && visible(world.curLevel, foe.pos, hero.pos, radius)
  if (foe.cast) return { type: 'release', dist, sees }
  if (sees) return { type: 'engage', dist }
  if (foe.trail != null) return { type: 'search', sleep: omen === 'sleep' }
  return null
}

const performAction = (foe, world, { action }) => {
  const hero = $hero(world)
  if (!hero || !isAlive(hero) || !isAlive(foe)) return false
  const ctx = { world, foe, hero, dist: action.dist, sees: action.sees }
  if (action.type === 'release' && foe.cast) return release(ctx)
  if (action.type === 'search') {
    // 断开视线后只追到最后目击处，不读取玩家的新坐标。
    if (!action.sleep && advance(ctx, foe.trail)) return true
    delete foe.trail
    return false
  }
  if (action.type !== 'engage') return false
  foe.trail = hero.pos
  if (foe.rest > 0) foe.rest--
  else if (faces[foe.arcana].act?.(ctx)) return true
  return ctx.dist === 1 ? attack(world, foe, hero) : advance(ctx, hero.pos)
}

const bonus = ctx => {
  const { world, attacker: foe, defender: hero } = ctx
  if (!isFoe(foe) || hero.id !== world.heroId) return
  ctx.amount += faces[foe.arcana].bonus?.({ world, foe, hero }) ?? 0
}

const guard = ctx => {
  const { world, target: foe, type } = ctx
  if (!isFoe(foe) || !ctx.amount) return
  const reduction = faces[foe.arcana].guard?.(foe, type)
  if (!reduction) return
  ctx.amount = Math.max(0, ctx.amount - reduction)
  if (foe.arcana === 4) {
    foe.cracked = true
    say({ world, foe }, '的印玺碎了。')
  }
}

export const foeListeners = {
  'attack:roll': { order: 10, fn: bonus },
  'damage:reduce': guard,
  // 高阶旅人可能在敌人的下一拍前再次行动；先腾出格子，别让不可见的尸体挡路。
  'char:killed': { order: 50, fn: ({ world, target }) => {
    if (isFoe(target)) removeChar(world, target)
  } }
}

export const declareFoes = arcts => {
  faces.forEach(({ hp }, arcana) => {
    const tier = Math.floor(arcana / 2)
    arcts.declare('char', kind(arcana), {
      arcana, display: face(arcana, false), maxHp: hp, actPriority: -20,
      min: 2 + Math.floor(tier / 3), max: 4 + Math.floor(tier / 2),
      attackSkill: 8 + tier, defenseSkill: 2 + Math.floor(tier / 2),
      chooseAction, performAction,
      on_hurt(foe) {
        if (foe.cast) foe.cast.hurt = true
      }
    })
  })
}
