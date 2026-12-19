import {
  $hero, $mount, $statuses, arctsOf, attack, move, walkable, wander, applyDamage, TYPE,
  adjacent, idx, neighbours, xOf, yOf, canSee
} from '../../engine/api/content.js'
import { isAlive, createStatus, seedBlob } from '../../engine/arct/index.js'

/*
  主动追人的怪：贴脸就打，看得见就追，否则乱走。
  chooseAction 只看 world（不读 runtime），生成期和运行期都能安全求值。

  更复杂的怪各用一条引擎机制：
    viper   攻击后给英雄上毒（status）
    mage    远程火球 + 贴脸后退（自定义 performAction）
    brute   低血狂暴连击（on_hurt 反应）
    wraith  魔法伤害 + 死亡留一团瘴气（blob）
*/

// 近战怪通用意图：贴脸攻击，看见英雄就追（chase），否则乱走。
// 感知半径用 6（略小于玩家视野 8），怪能追人但不会隔着半张图追死玩家。
const meleeIntent = (mob, world) => {
  const hero = $hero(world)
  if (!hero || !isAlive(hero)) return { type: 'wander' }
  if (adjacent(world.curLevel, mob.pos, hero.pos)) return { type: 'attack', id: hero.id }
  if (canSee(world.curLevel, mob.pos, hero.pos, 6)) return { type: 'chase', id: hero.id }
  if (mob.lastSeen != null && mob.lastSeen !== mob.pos) return { type: 'seek', pos: mob.lastSeen }
  return { type: 'wander' }
}

// 追：朝英雄相邻的可走格走一步。move 远处会寻路，能绕过简单障碍。
const doChase = (world, mob, hero) => {
  if (!hero) return false
  for (const near of neighbours(world.curLevel, hero.pos)) {
    if (!walkable(world, near)) continue
    if (move(world, mob, near)) return true
  }
  return false
}

// 追到英雄最后被看见的位置；这一步可能踢开一扇已经关上的门。
const doSeek = (world, mob, action) => {
  const ok = move(world, mob, action.pos)
  if (!ok || mob.pos === action.pos) mob.lastSeen = null
  return ok
}

// 给目标挂一个 status（比如中毒），挂进调度。已经有同类 status 就不重复挂。
const applyStatus = (world, kind, char) => {
  if (!char || $statuses(world, char).some((s) => s.kind === kind)) return null
  const arcts = arctsOf(world)
  const arct = arcts?.[kind]
  if (!arct) return null
  const status = createStatus(world, arct, char)
  $mount(arcts, kind, status, world.runtime)
  return status
}

// 朝远离英雄的方向走一步（法师贴脸时后撤）。
const retreat = (world, mage, hero) => {
  const map = world.curLevel
  const ax = Math.sign(xOf(map, mage.pos) - xOf(map, hero.pos)) || 0
  const ay = Math.sign(yOf(map, mage.pos) - yOf(map, hero.pos)) || 0
  for (const [sx, sy] of [[ax, ay], [ax, 0], [0, ay], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (sx === 0 && sy === 0) continue
    const to = idx(map, xOf(map, mage.pos) + sx, yOf(map, mage.pos) + sy)
    if (move(world, mage, to)) return true
  }
  return false
}

export const FOES = {
  'mob.rat': {
    maxHp: 6, min: 1, max: 3, traits: ['beast', 'fleshy', 'flammable'],
    display: { texture: 'core.rat', name: '巨鼠', glyph: 'r', unicode: '🐀', color: '#c58b6b' },
    on_death(rat, world) { world.runtime?.log?.('巨鼠倒下了') },
    chooseAction: meleeIntent,
    performAction(rat, world, { action }) {
      if (action?.type === 'attack') return attack(world, rat, world.entities[action.id])
      if (action?.type === 'chase') return doChase(world, rat, world.entities[action.id])
      if (action?.type === 'seek') return doSeek(world, rat, action)
      return wander(world, rat)
    }
  },

  'mob.slime': {
    maxHp: 4, min: 1, max: 2, traits: ['ooze', 'flammable'],
    display: { texture: 'core.slime', name: '史莱姆', glyph: 's', unicode: '🟢', color: '#7ecf8a' },
    chooseAction: meleeIntent,
    performAction(slime, world, { action }) {
      if (action?.type === 'attack') return attack(world, slime, world.entities[action.id])
      if (action?.type === 'chase') return doChase(world, slime, world.entities[action.id])
      if (action?.type === 'seek') return doSeek(world, slime, action)
      return wander(world, slime)
    }
  },

  'mob.viper': {
    maxHp: 7, min: 1, max: 3, traits: ['beast', 'fleshy', 'venomous'],
    display: { texture: 'core.snake', name: '毒蛇', glyph: 'v', unicode: '🐍', color: '#7ecf6a' },
    on_death(viper, world) { world.runtime?.log?.('毒蛇瘫软了') },
    chooseAction: meleeIntent,
    performAction(viper, world, { action }) {
      if (action?.type === 'attack') {
        const hero = world.entities[action.id]
        const ok = attack(world, viper, hero)
        if (ok && isAlive(hero)) applyStatus(world, 'status.poison', hero)
        return ok
      }
      if (action?.type === 'chase') return doChase(world, viper, world.entities[action.id])
      if (action?.type === 'seek') return doSeek(world, viper, action)
      return wander(world, viper)
    }
  },

  'mob.mage': {
    maxHp: 6, min: 2, max: 5, traits: ['humanoid', 'fleshy', 'fire'],
    display: { texture: 'core.shaman', name: '火法师', glyph: 'M', unicode: '🧙', color: '#e07040' },
    on_death(mage, world) { world.runtime?.log?.('法师倒在了自己的法阵里') },
    chooseAction(mage, world) {
      const hero = $hero(world)
      if (!hero || !isAlive(hero)) return { type: 'wander' }
      const map = world.curLevel
      const dist = Math.abs(xOf(map, mage.pos) - xOf(map, hero.pos)) + Math.abs(yOf(map, mage.pos) - yOf(map, hero.pos))
      if (dist <= 1) return { type: 'flee' }
      if (dist <= 5 && canSee(map, mage.pos, hero.pos, 6)) return { type: 'blast', id: hero.id }
      if (mage.lastSeen != null && mage.lastSeen !== mage.pos) return { type: 'seek', pos: mage.lastSeen }
      return { type: 'wander' }
    },
    performAction(mage, world, { action }) {
      if (action?.type === 'blast') {
        const hero = world.entities[action.id]
        if (hero && isAlive(hero)) {
          applyDamage(world, hero, 4, { source: mage, type: TYPE.FIRE })
          world.runtime?.log?.('法师掷出火球')
          return true
        }
        return false
      }
      if (action?.type === 'flee') return retreat(world, mage, $hero(world))
      if (action?.type === 'seek') return doSeek(world, mage, action)
      return wander(world, mage)
    }
  },

  'mob.brute': {
    maxHp: 8, min: 1, max: 3, traits: ['humanoid', 'fleshy'],
    display: { texture: 'core.brute', name: '狂战士', glyph: 'B', unicode: '👹', color: '#d04040' },
    on_hurt(brute, world) {
      if (brute.hp > 0 && brute.hp <= brute.maxHp / 2 && !brute.enraged) {
        brute.enraged = true
        world.runtime?.log?.('狂战士怒吼起来！')
      }
    },
    on_death(brute, world) { world.runtime?.log?.('狂战士轰然倒地') },
    chooseAction: meleeIntent,
    performAction(brute, world, { action }) {
      if (action?.type === 'attack') {
        const hero = world.entities[action.id]
        // 狂暴：单次重击（比普通攻击更痛），而不是连击两次——避免一轮掉血过快。
        if (brute.enraged && isAlive(hero)) {
          applyDamage(world, hero, 4, { source: brute, type: TYPE.PHYSICAL })
          world.runtime?.log?.('狂战士狂暴重击！')
          return true
        }
        return attack(world, brute, hero)
      }
      if (action?.type === 'chase') return doChase(world, brute, world.entities[action.id])
      if (action?.type === 'seek') return doSeek(world, brute, action)
      return wander(world, brute)
    }
  },

  'mob.wraith': {
    maxHp: 5, min: 2, max: 4, traits: ['undead', 'incorporeal', 'flammable'],
    display: { texture: 'core.wraith', name: '怨灵', glyph: 'W', unicode: '👻', color: '#c8a0e0' },
    on_death(wraith, world) {
      world.runtime?.log?.('怨灵消散成一团瘴气')
      const arcts = arctsOf(world)
      const miasma = arcts?.['blob.miasma']
      if (miasma) {
        const blob = seedBlob(world, miasma, wraith.pos, 6)
        if (blob) $mount(arcts, 'blob.miasma', blob, world.runtime)
      }
    },
    chooseAction: meleeIntent,
    performAction(wraith, world, { action }) {
      if (action?.type === 'attack') {
        const hero = world.entities[action.id]
        applyDamage(world, hero, 3, { source: wraith, type: TYPE.MAGIC })
        world.runtime?.log?.('怨灵穿过你的护甲')
        return true
      }
      if (action?.type === 'chase') return doChase(world, wraith, world.entities[action.id])
      if (action?.type === 'seek') return doSeek(world, wraith, action)
      return wander(world, wraith)
    }
  }
}
