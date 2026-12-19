// 原版常规敌人：数据表 + 共用 AI。新手村的六种旧敌留在 base-foes.js 以兼容旧存档与测试。
// 数值按十层地牢压缩：越晚登场的基础怪在 spawn 时按深度缩放；高阶段敌人已削弱到能出现在十层内。
import {
  $hero, $statuses, $mount, arctsOf, applyDamage, TYPE, adjacent, neighbours, canSee,
  walkable, attack, move, wander, placeEntity, xOf, yOf, $id, generalRng
} from '../../engine/api/content.js'
import { isAlive, createChar, createStatus, seedBlob, unequip } from '../../engine/arct/index.js'

const dist = (map, a, b) => Math.abs(xOf(map, a) - xOf(map, b)) + Math.abs(yOf(map, a) - yOf(map, b))

const takeCell = (rng, cells) => cells.length ? cells.splice(rng.intRange(0, cells.length - 1), 1)[0] : null

function doChase(world, mob, hero) {
  if (!hero) return false
  for (const near of neighbours(world.curLevel, hero.pos)) {
    if (!walkable(world, near)) continue
    if (move(world, mob, near)) return true
  }
  return false
}

function retreat(world, mob, hero) {
  if (!hero) return false
  const map = world.curLevel
  const ax = Math.sign(xOf(map, mob.pos) - xOf(map, hero.pos)) || 0
  const ay = Math.sign(yOf(map, mob.pos) - yOf(map, hero.pos)) || 0
  for (const [sx, sy] of [[ax, ay], [ax, 0], [0, ay], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (!sx && !sy) continue
    const pos = (yOf(map, mob.pos) + sy) * map.width + xOf(map, mob.pos) + sx
    if (move(world, mob, pos)) return true
  }
  return false
}

function applyStatus(world, target, kind, state = {}) {
  if (!target) return null
  const existing = $statuses(world, target).find(status => status.kind === kind)
  if (existing) {
    for (const [key, value] of Object.entries(state)) {
      if (key === 'ttl' || key === 'layers') existing[key] = Math.max(existing[key] ?? 0, value)
      else existing[key] = value
    }
    return existing
  }
  const arct = arctsOf(world)?.[kind]
  if (!arct) return null
  const status = createStatus(world, arct, target, state)
  $mount(arctsOf(world), kind, status, world.runtime)
  return status
}

function ignite(world, pos, sourceId = null) {
  const arct = arctsOf(world)?.['blob.fire']
  if (!arct) return null
  const blob = seedBlob(world, arct, pos, arct.ttl ?? 2)
  if (!blob) return null
  blob.sourceId = sourceId
  blob.due = (world.runtime?.scheduler?.now ?? 0) + 1
  $mount(arctsOf(world), 'blob.fire', blob, world.runtime)
  return blob
}

function hit(world, mob, target, amount, type = TYPE.MAGIC) {
  if (!target || !isAlive(target)) return false
  applyDamage(world, target, amount, { source: mob, type })
  return true
}

function findFreeNear(world, pos, exclude = null) {
  const map = world.curLevel
  for (const cell of neighbours(map, pos, true)) {
    if (cell === exclude) continue
    if (walkable(world, cell) && !map.plants?.[cell]) return cell
  }
  return null
}

function summon(world, mob, kind) {
  const arct = arctsOf(world)?.[kind]
  if (!arct) return false
  const pos = findFreeNear(world, mob.pos)
  if (pos == null) return false
  const child = createMinion(world, arct, mob)
  if (!placeEntity(world, child, pos)) return false
  $mount(arctsOf(world), kind, child, world.runtime)
  return true
}

function createMinion(world, arct, parent) {
  // 召唤物的数值跟随本体当前深度；用本体实例字段推算，避免生成期重复读层。
  const scale = parent.depthSpawned ? Math.max(0.75, 1 + (parent.depthSpawned - 1) * 0.05) : 1
  const fields = {
    maxHp: Math.max(1, Math.round((arct.maxHp ?? 1) * scale)),
    hp: Math.max(1, Math.round((arct.maxHp ?? 1) * scale)),
    xp: arct.xp ?? 0,
    min: arct.min ?? 1,
    max: arct.max ?? 1,
    attackSkill: arct.attackSkill ?? 10,
    defenseSkill: arct.defenseSkill ?? 0,
    damageReduction: arct.damageReduction ?? 0,
    depthSpawned: parent.depthSpawned ?? 1,
    ownerSummonerId: parent.id ?? null
  }
  return createChar(world, arct, fields)
}

function attackWithEffects(world, mob, target, cfg) {
  const hero = target
  if (!hero || !isAlive(hero)) return false
  const ok = attack(world, mob, hero)
  if (ok && cfg.onHit && isAlive(hero)) cfg.onHit(world, mob, hero)
  return ok
}

function ranged(world, mob, cfg) {
  const hero = $hero(world)
  if (!hero || !isAlive(hero)) return false
  const map = world.curLevel
  if (!canSee(map, mob.pos, hero.pos, cfg.sight ?? cfg.range + 1)) return false
  const rng = generalRng(world)
  const damage = rng.intRange(Math.max(0, mob.min ?? 0), Math.max(0, mob.max ?? 0))
  const effect = cfg.effect ?? 'magic'
  if (effect === 'fire') {
    hit(world, mob, hero, damage, TYPE.FIRE)
    ignite(world, hero.pos, mob.id)
    world.runtime?.log?.('火球在你脚边炸开。')
  } else if (effect === 'frost') {
    hit(world, mob, hero, damage, TYPE.MAGIC)
    applyStatus(world, hero, 'status.slow', { ttl: 8 })
    world.runtime?.log?.('寒气缠住了你的双脚。')
  } else if (effect === 'shock') {
    hit(world, mob, hero, damage, TYPE.MAGIC)
    applyStatus(world, hero, 'status.stun', { layers: 2 })
    world.runtime?.log?.('电光让你手臂发麻。')
  } else if (effect === 'poison') {
    hit(world, mob, hero, damage, TYPE.POISON)
    applyStatus(world, hero, 'status.poison', { ttl: 3 })
    world.runtime?.log?.('毒液溅到了你身上。')
  } else if (effect === 'web') {
    hit(world, mob, hero, damage, TYPE.MAGIC)
    applyStatus(world, hero, 'status.slow', { ttl: 4 })
    world.runtime?.log?.('蛛网缠住了你。')
  } else {
    hit(world, mob, hero, damage, TYPE.MAGIC)
  }
  return true
}

function meleeIntent(mob, world) {
  const hero = $hero(world)
  if (!hero || !isAlive(hero)) return { type: 'wander' }
  if (adjacent(world.curLevel, mob.pos, hero.pos)) return { type: 'attack', id: hero.id }
  if (canSee(world.curLevel, mob.pos, hero.pos, 7)) return { type: 'chase', id: hero.id }
  if (mob.lastSeen != null && mob.lastSeen !== mob.pos) return { type: 'seek', pos: mob.lastSeen }
  return { type: 'wander' }
}

function rangedIntent(mob, world, cfg) {
  const hero = $hero(world)
  if (!hero || !isAlive(hero)) return { type: 'wander' }
  const map = world.curLevel
  if (adjacent(map, mob.pos, hero.pos)) return { type: 'retreat' }
  if (canSee(map, mob.pos, hero.pos, cfg.sight ?? cfg.range + 1) && dist(map, mob.pos, hero.pos) <= cfg.range) {
    return (mob.turn ?? 0) % (cfg.every ?? 2) === 0 ? { type: 'ranged' } : { type: 'wander' }
  }
  if (canSee(map, mob.pos, hero.pos, cfg.sight ?? 6)) return { type: 'chase', id: hero.id }
  if (mob.lastSeen != null && mob.lastSeen !== mob.pos) return { type: 'seek', pos: mob.lastSeen }
  return { type: 'wander' }
}

function summonerIntent(mob, world, cfg) {
  const hero = $hero(world)
  if (!hero || !isAlive(hero)) return { type: 'wander' }
  const map = world.curLevel
  if (adjacent(map, mob.pos, hero.pos)) return { type: 'retreat' }
  const turn = (mob.turn ?? 0) + 1
  const total = mob.summoned ?? 0
  if (total < (cfg.maxSummons ?? 2) && turn % (cfg.every ?? 4) === 0) return { type: 'summon' }
  if (canSee(map, mob.pos, hero.pos, 7)) return { type: 'chase', id: hero.id }
  if (mob.lastSeen != null && mob.lastSeen !== mob.pos) return { type: 'seek', pos: mob.lastSeen }
  return { type: 'wander' }
}

function actionOf(mob, world, action, cfg) {
  if (!action) return false
  if (action.type === 'attack') return attackWithEffects(world, mob, world.entities[action.id], cfg)
  if (action.type === 'chase') return doChase(world, mob, world.entities[action.id])
  if (action.type === 'seek') {
    const ok = move(world, mob, action.pos)
    if (!ok || mob.pos === action.pos) mob.lastSeen = null
    return ok
  }
  if (action.type === 'retreat') return retreat(world, mob, $hero(world))
  if (action.type === 'ranged') return ranged(world, mob, cfg)
  if (action.type === 'summon') {
    if ((mob.summoned ?? 0) >= (cfg.maxSummons ?? 2)) return false
    const ok = summon(world, mob, cfg.summonKind ?? 'mob.skeleton')
    if (ok) mob.summoned = (mob.summoned ?? 0) + 1
    return ok
  }
  if (action.type === 'blink') {
    const hero = $hero(world)
    if (!hero) return false
    const pos = findFreeNear(world, hero.pos, hero.pos)
    if (pos == null) return false
    return placeEntity(world, mob, pos)
  }
  return wander(world, mob)
}

function makeFoe(cfg) {
  const { ai = 'melee', traits = [], textures: _textures, ...rest } = cfg
  return {
    ...rest,
    traits,
    chooseAction(mob, world) {
      if (ai === 'ranged') return rangedIntent(mob, world, cfg)
      if (ai === 'summoner') return summonerIntent(mob, world, cfg)
      if (ai === 'blink') {
        const hero = $hero(world)
        if (hero && isAlive(hero) && !adjacent(world.curLevel, mob.pos, hero.pos) && (mob.turn ?? 0) % 4 === 3) return { type: 'blink' }
        return meleeIntent(mob, world)
      }
      return meleeIntent(mob, world)
    },
    performAction(mob, world, { action }) {
      const ok = actionOf(mob, world, action, cfg)
      mob.turn = (mob.turn ?? 0) + 1
      return ok
    },
    ...(cfg.extra ?? {})
  }
}

const foe = (cfg) => {
  const { onDeath, onHurt, onHit, ...rest } = cfg
  return makeFoe({
    ...rest,
    ...(onDeath ? { on_death: onDeath } : {}),
    ...(onHurt ? { on_hurt: onHurt } : {}),
    ...(onHit ? { onHit } : {})
  })
}

const thieving = cfg => foe({
  ...cfg,
  onHit(world, mob, hero) {
    const gold = Math.min(world.gold ?? 0, 3 + Math.floor((mob.depthSpawned ?? 1) / 2))
    if (gold > 0) {
      world.gold -= gold
      world.runtime?.log?.(`${mob.display?.name ?? '盗贼'}偷走了 ${gold} 枚金币！`)
    } else {
      world.runtime?.log?.(`${mob.display?.name ?? '盗贼'}翻了翻你的背包，什么也没拿到。`)
    }
  }
})

const exploding = (base = 3) => (mob, world) => {
  const map = world.curLevel
  for (const cell of neighbours(map, mob.pos, true)) {
    const target = $id(world, map.entities?.[cell])
    if (target && target.id !== mob.id && target.hp > 0) applyDamage(world, target, base, { source: mob, type: TYPE.PHYSICAL })
  }
}

export const MORE_FOES = {
  'mob.albino': foe({
    maxHp: 12, min: 1, max: 4, attackSkill: 8, defenseSkill: 2, damageReduction: 0, xp: 2,
    spawnFrom: 1, spawnTo: 3, weight: 0.15,
    traits: ['beast', 'fleshy'], display: { texture: 'core.rat', name: '白化鼠', glyph: 'r', color: '#e8e8e8' }
  }),
  'mob.gnoll': foe({
    maxHp: 12, min: 1, max: 6, attackSkill: 10, defenseSkill: 4, damageReduction: 0, xp: 2,
    spawnFrom: 2, spawnTo: 4, weight: 2.2,
    traits: ['humanoid', 'fleshy'], display: { texture: 'original.gnoll', name: '豺狼巡查', glyph: 'g', color: '#c0a070' }
  }),
  'mob.gnoll-exile': foe({
    maxHp: 24, min: 1, max: 9, attackSkill: 14, defenseSkill: 6, damageReduction: 0, xp: 3,
    spawnFrom: 3, spawnTo: 4, weight: 0.15,
    traits: ['humanoid', 'fleshy'], display: { texture: 'original.gnoll', name: '豺狼流放者', glyph: 'g', color: '#d0a070' }
  }),
  'mob.crab': foe({
    maxHp: 15, min: 1, max: 7, attackSkill: 12, defenseSkill: 5, damageReduction: 1, xp: 3,
    spawnFrom: 3, spawnTo: 4, weight: 1.8,
    traits: ['beast', 'fleshy'], display: { texture: 'original.crab', name: '下水道螃蟹', glyph: 'c', color: '#d08060' }
  }),
  'mob.hermit-crab': foe({
    maxHp: 25, min: 1, max: 7, attackSkill: 12, defenseSkill: 5, damageReduction: 2, xp: 4,
    spawnFrom: 3, spawnTo: 4, weight: 0.15,
    traits: ['beast', 'fleshy'], display: { texture: 'original.crab', name: '寄居蟹', glyph: 'c', color: '#c89070' }
  }),
  'mob.swarm': foe({
    maxHp: 18, min: 1, max: 4, attackSkill: 10, defenseSkill: 5, damageReduction: 0, xp: 3,
    spawnFrom: 3, spawnTo: 6, weight: 1.4,
    traits: ['beast', 'flying'], display: { texture: 'original.swarm', name: '蝇群', glyph: 's', color: '#a0a0a0' }
  }),
  'mob.caustic-slime': foe({
    maxHp: 22, min: 2, max: 6, attackSkill: 12, defenseSkill: 5, damageReduction: 0, xp: 4,
    spawnFrom: 4, spawnTo: 4, weight: 0.15,
    traits: ['ooze'], display: { texture: 'core.slime', name: '腐蚀史莱姆', glyph: 's', color: '#b0d060' },
    onHit(world, mob, hero) {
      applyStatus(world, hero, 'status.poison', { ttl: 2 })
    }
  }),
  'mob.snake': foe({
    maxHp: 6, min: 1, max: 4, attackSkill: 10, defenseSkill: 20, damageReduction: 0, xp: 2,
    spawnFrom: 1, spawnTo: 4, weight: 2.2,
    traits: ['beast', 'fleshy'], display: { texture: 'core.snake', name: '下水道巨蛇', glyph: 'v', color: '#7ecf6a' }
  }),
  'mob.skeleton': foe({
    maxHp: 22, min: 2, max: 7, attackSkill: 12, defenseSkill: 9, damageReduction: 1, xp: 4,
    spawnFrom: 6, spawnTo: 9, weight: 3,
    traits: ['undead', 'inorganic'], display: { texture: 'original.skeleton', name: '骷髅', glyph: 's', color: '#d8d8d0' },
    onDeath: exploding(3)
  }),
  'mob.necro-skeleton': foe({
    maxHp: 16, min: 2, max: 6, attackSkill: 12, defenseSkill: 7, damageReduction: 0, xp: 0,
    spawnFrom: 0, spawnTo: 0, weight: 0,
    traits: ['undead', 'inorganic'], display: { texture: 'original.skeleton', name: '死灵骷髅', glyph: 's', color: '#b8b8b0' },
    onDeath: exploding(2)
  }),
  'mob.dm100': foe({
    maxHp: 20, min: 2, max: 7, attackSkill: 11, defenseSkill: 8, damageReduction: 1, xp: 5,
    spawnFrom: 7, spawnTo: 9, weight: 1.6, ai: 'ranged', range: 4, effect: 'shock',
    traits: ['construct', 'inorganic'], display: { texture: 'original.dm100', name: 'DM-100', glyph: 'D', color: '#a0c8e0' }
  }),
  'mob.guard': foe({
    maxHp: 34, min: 3, max: 8, attackSkill: 14, defenseSkill: 10, damageReduction: 2, xp: 6,
    spawnFrom: 7, spawnTo: 9, weight: 1.5,
    traits: ['undead'], display: { texture: 'original.guard', name: '监狱守卫', glyph: 'G', color: '#c04040' }
  }),
  'mob.necromancer': foe({
    maxHp: 24, min: 0, max: 0, attackSkill: 0, defenseSkill: 12, damageReduction: 0, xp: 7,
    spawnFrom: 8, spawnTo: 9, weight: 1.2, ai: 'summoner', every: 4, maxSummons: 2, summonKind: 'mob.necro-skeleton',
    traits: ['undead'], display: { texture: 'original.necromancer', name: '死灵法师', glyph: 'N', color: '#b080c0' }
  }),
  'mob.spectral-necromancer': foe({
    maxHp: 28, min: 0, max: 0, attackSkill: 0, defenseSkill: 12, damageReduction: 0, xp: 8,
    spawnFrom: 9, spawnTo: 9, weight: 0.1, ai: 'summoner', every: 3, maxSummons: 2, summonKind: 'mob.necro-skeleton',
    traits: ['undead'], display: { texture: 'original.necromancer', name: '幽魂死灵法师', glyph: 'N', color: '#c0a0e0' }
  }),
  'mob.thief': thieving({
    maxHp: 18, min: 2, max: 5, attackSkill: 12, defenseSkill: 8, damageReduction: 0, xp: 4,
    spawnFrom: 6, spawnTo: 9, weight: 1.4,
    traits: ['humanoid', 'thief'], display: { texture: 'original.thief', name: '盗贼', glyph: 't', color: '#a0a0c0' }
  }),
  'mob.bandit': thieving({
    maxHp: 22, min: 2, max: 6, attackSkill: 13, defenseSkill: 9, damageReduction: 0, xp: 5,
    spawnFrom: 7, spawnTo: 9, weight: 0.12,
    traits: ['humanoid', 'thief'], display: { texture: 'original.thief', name: '强盗', glyph: 't', color: '#c08080' }
  }),
  'mob.bat': foe({
    maxHp: 16, min: 2, max: 5, attackSkill: 14, defenseSkill: 12, damageReduction: 0, xp: 4,
    spawnFrom: 7, spawnTo: 9, weight: 1.8,
    traits: ['beast', 'flying'], display: { texture: 'original.bat', name: '吸血蝙蝠', glyph: 'b', color: '#906090' },
    onHit(world, mob, hero) {
      if (mob.hp < mob.maxHp) mob.hp = Math.min(mob.maxHp, mob.hp + 2)
    }
  }),
  'mob.shaman-red': foe({
    maxHp: 24, min: 3, max: 7, attackSkill: 13, defenseSkill: 10, damageReduction: 0, xp: 6,
    spawnFrom: 7, spawnTo: 9, weight: 0.7, ai: 'ranged', range: 5, effect: 'fire',
    traits: ['humanoid', 'fleshy'], display: { texture: 'original.shaman-red', name: '红袍萨满', glyph: 'S', color: '#e06040' }
  }),
  'mob.shaman-blue': foe({
    maxHp: 24, min: 3, max: 7, attackSkill: 13, defenseSkill: 10, damageReduction: 0, xp: 6,
    spawnFrom: 7, spawnTo: 9, weight: 0.7, ai: 'ranged', range: 5, effect: 'frost',
    traits: ['humanoid', 'fleshy'], display: { texture: 'original.shaman-blue', name: '蓝袍萨满', glyph: 'S', color: '#6080e0' }
  }),
  'mob.shaman-purple': foe({
    maxHp: 24, min: 3, max: 7, attackSkill: 13, defenseSkill: 10, damageReduction: 0, xp: 6,
    spawnFrom: 7, spawnTo: 9, weight: 0.7, ai: 'ranged', range: 5, effect: 'shock',
    traits: ['humanoid', 'fleshy'], display: { texture: 'original.shaman-purple', name: '紫袍萨满', glyph: 'S', color: '#b060d0' }
  }),
  'mob.spinner': foe({
    maxHp: 22, min: 3, max: 6, attackSkill: 13, defenseSkill: 11, damageReduction: 0, xp: 7,
    spawnFrom: 8, spawnTo: 9, weight: 1.2, ai: 'ranged', range: 5, effect: 'web',
    traits: ['beast'], display: { texture: 'original.spinner', name: '洞穴蜘蛛', glyph: 'p', color: '#80b070' }
  }),
  'mob.dm200': foe({
    maxHp: 32, min: 5, max: 10, attackSkill: 15, defenseSkill: 10, damageReduction: 1, xp: 8,
    spawnFrom: 9, spawnTo: 9, weight: 0.9,
    traits: ['construct', 'inorganic'], display: { texture: 'original.dm200', name: 'DM-200', glyph: 'D', color: '#c0b080' },
    onDeath(mob, world) {
      const arct = arctsOf(world)?.['blob.miasma']
      if (arct) $mount(arctsOf(world), 'blob.miasma', seedBlob(world, arct, mob.pos, 6), world.runtime)
    }
  }),
  'mob.dm201': foe({
    maxHp: 40, min: 6, max: 11, attackSkill: 15, defenseSkill: 10, damageReduction: 2, xp: 9,
    spawnFrom: 9, spawnTo: 9, weight: 0.1,
    traits: ['construct', 'inorganic'], display: { texture: 'original.dm200', name: 'DM-201', glyph: 'D', color: '#d0c090' },
    onDeath(mob, world) {
      const arct = arctsOf(world)?.['blob.miasma']
      if (arct) $mount(arctsOf(world), 'blob.miasma', seedBlob(world, arct, mob.pos, 6), world.runtime)
    }
  }),
  'mob.armored-brute': foe({
    maxHp: 36, min: 5, max: 11, attackSkill: 15, defenseSkill: 11, damageReduction: 2, xp: 8,
    spawnFrom: 8, spawnTo: 9, weight: 0.12,
    traits: ['humanoid', 'fleshy'], display: { texture: 'core.brute', name: '重甲蛮兵', glyph: 'B', color: '#b06050' },
    onHurt(brute, world) {
      if (brute.hp > 0 && brute.hp <= brute.maxHp / 2) brute.enraged = true
    }
  }),
  'mob.ghoul': foe({
    maxHp: 26, min: 4, max: 8, attackSkill: 16, defenseSkill: 12, damageReduction: 0, xp: 8,
    spawnFrom: 8, spawnTo: 9, weight: 0.9,
    traits: ['undead', 'fleshy'], display: { texture: 'original.ghoul', name: '食尸鬼', glyph: 'g', color: '#90a080' },
    onDeath(ghoul, world) {
      if (ghoul.splitChild) return
      const kind = 'mob.ghoul'
      const arct = arctsOf(world)?.[kind]
      if (!arct) return
      const pos = findFreeNear(world, ghoul.pos)
      if (pos == null) return
      const child = createMinion(world, arct, ghoul)
      child.splitChild = true
      child.maxHp = Math.max(1, Math.round(child.maxHp / 2))
      child.hp = child.maxHp
      child.xp = 0
      if (placeEntity(world, child, pos)) $mount(arctsOf(world), kind, child, world.runtime)
    }
  }),
  'mob.fire-elemental': foe({
    maxHp: 28, min: 5, max: 9, attackSkill: 15, defenseSkill: 12, damageReduction: 0, xp: 9,
    spawnFrom: 9, spawnTo: 9, weight: 0.5, ai: 'ranged', range: 5, effect: 'fire',
    traits: ['elemental', 'fire'], display: { texture: 'original.fire-elemental', name: '火元素', glyph: 'E', color: '#f08040' }
  }),
  'mob.frost-elemental': foe({
    maxHp: 28, min: 5, max: 9, attackSkill: 15, defenseSkill: 12, damageReduction: 0, xp: 9,
    spawnFrom: 9, spawnTo: 9, weight: 0.5, ai: 'ranged', range: 5, effect: 'frost',
    traits: ['elemental', 'frost'], display: { texture: 'original.frost-elemental', name: '冰元素', glyph: 'E', color: '#80d0e8' }
  }),
  'mob.shock-elemental': foe({
    maxHp: 28, min: 5, max: 9, attackSkill: 15, defenseSkill: 12, damageReduction: 0, xp: 9,
    spawnFrom: 9, spawnTo: 9, weight: 0.5, ai: 'ranged', range: 5, effect: 'shock',
    traits: ['elemental', 'electric'], display: { texture: 'original.shock-elemental', name: '电元素', glyph: 'E', color: '#e8e080' }
  }),
  'mob.chaos-elemental': foe({
    maxHp: 30, min: 5, max: 10, attackSkill: 15, defenseSkill: 12, damageReduction: 0, xp: 10,
    spawnFrom: 9, spawnTo: 9, weight: 0.1, ai: 'ranged', range: 5, effect: 'magic',
    traits: ['elemental'], display: { texture: 'original.chaos-elemental', name: '混沌元素', glyph: 'E', color: '#c080e0' }
  }),
  'mob.warlock': foe({
    maxHp: 30, min: 5, max: 10, attackSkill: 16, defenseSkill: 12, damageReduction: 0, xp: 10,
    spawnFrom: 9, spawnTo: 9, weight: 1.0, ai: 'ranged', range: 6, effect: 'magic',
    traits: ['humanoid', 'undead'], display: { texture: 'original.warlock', name: '术士', glyph: 'W', color: '#a070c0' }
  }),
  'mob.monk': foe({
    maxHp: 32, min: 5, max: 10, attackSkill: 18, defenseSkill: 16, damageReduction: 0, xp: 10,
    spawnFrom: 9, spawnTo: 9, weight: 0.8,
    traits: ['humanoid', 'undead'], display: { texture: 'original.monk', name: '武僧', glyph: 'M', color: '#c0a080' },
    onHit(world, mob, hero) {
      const id = hero.belongings?.weapon
      if (id == null) return
      if (unequip(world, hero, 'weapon')) world.runtime?.log?.('武僧一掌打落了你的武器。')
    }
  }),
  'mob.senior': foe({
    maxHp: 38, min: 6, max: 11, attackSkill: 18, defenseSkill: 16, damageReduction: 0, xp: 11,
    spawnFrom: 9, spawnTo: 9, weight: 0.1,
    traits: ['humanoid', 'undead'], display: { texture: 'original.monk', name: '武僧长老', glyph: 'M', color: '#d0b090' },
    onHit(world, mob, hero) {
      const id = hero.belongings?.weapon
      if (id == null) return
      if (unequip(world, hero, 'weapon')) world.runtime?.log?.('长老一招卸下了你的武器。')
    }
  }),
  'mob.golem': foe({
    maxHp: 38, min: 6, max: 12, attackSkill: 15, defenseSkill: 10, damageReduction: 3, xp: 11,
    spawnFrom: 9, spawnTo: 9, weight: 0.7,
    traits: ['construct', 'inorganic'], display: { texture: 'original.golem', name: '石魔像', glyph: 'G', color: '#a0a0a0' }
  }),
  'mob.succubus': foe({
    maxHp: 32, min: 6, max: 11, attackSkill: 16, defenseSkill: 14, damageReduction: 0, xp: 11,
    spawnFrom: 9, spawnTo: 9, weight: 0.8, ai: 'blink',
    traits: ['demon'], display: { texture: 'original.succubus', name: '魅魔', glyph: 'S', color: '#d08090' },
    onHit(world, mob, hero) {
      if (mob.hp < mob.maxHp) mob.hp = Math.min(mob.maxHp, mob.hp + 2)
    }
  }),
  'mob.eye': foe({
    maxHp: 38, min: 8, max: 14, attackSkill: 17, defenseSkill: 12, damageReduction: 0, xp: 12,
    spawnFrom: 9, spawnTo: 9, weight: 0.7, ai: 'ranged', range: 6, effect: 'magic', flee: false,
    traits: ['demon', 'flying'], display: { texture: 'original.eye', name: '邪眼', glyph: 'E', color: '#d0d080' }
  }),
  'mob.scorpio': foe({
    maxHp: 34, min: 6, max: 11, attackSkill: 17, defenseSkill: 12, damageReduction: 0, xp: 12,
    spawnFrom: 9, spawnTo: 9, weight: 0.8, ai: 'ranged', range: 5, effect: 'poison',
    traits: ['demon', 'beast'], display: { texture: 'original.scorpio', name: '蝎子', glyph: 'x', color: '#c0b080' }
  }),
  'mob.acidic': foe({
    maxHp: 38, min: 7, max: 12, attackSkill: 17, defenseSkill: 12, damageReduction: 0, xp: 13,
    spawnFrom: 9, spawnTo: 9, weight: 0.1, ai: 'ranged', range: 5, effect: 'poison',
    traits: ['demon', 'beast', 'acidic'], display: { texture: 'original.scorpio', name: '酸蚀蝎', glyph: 'x', color: '#b0d080' }
  }),
  'mob.piranha': foe({
    maxHp: 8, min: 1, max: 4, attackSkill: 18, defenseSkill: 10, damageReduction: 0, xp: 2,
    spawnFrom: 4, spawnTo: 9, weight: 0.2,
    traits: ['beast', 'aquatic'], display: { texture: 'original.piranha', name: '食人鱼', glyph: 'p', color: '#e08060' }
  })
}

// 供 Boss 与运行时召唤复用。
export { doChase, retreat, applyStatus, ignite, hit, findFreeNear, dist, ranged }
