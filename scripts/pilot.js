// engine 自动跑图机器人。
//
// 它知道完整地图（测试机器人）。所有世界操作都走 engine 的命令层：
//   动作：runtime.command({ type, ... }) 自动完成动作与回合
//   装备 / 开箱：runtime.command({ type: 'equip' | 'open', ... })（工具命令，不推进时间）
//
// 策略很保守：
//   · 没武器就先找一把剑：地上散的、箱子里的都算，哪一层有就去哪一层拿；
//   · 走路按「代价」选路线：步数 + 贴怪 + 踩场/植物，绕开得不偿失的就硬穿；
//   · 路被怪堵住才攻击，不主动清怪（法师/毒蛇例外，它们隔着距离就能伤人）；
//   · 掉到 85% 血就喝药，血越少只肯为回血走越短的路，宁可先上楼；
//   · 拿护符后沿原路回第一层入口。
import { assemble, COMMAND } from '../engine/api/index.js'
import {
  adjacent, bagContentsOf, blobsAt, canSee, carriedBagsOf, findPath, passable, T
} from '../engine/api/query.js'

const DEFAULT_MAX_STEPS = 30000
const STUCK_LIMIT = 250

export function makeApp() {
  const logs = []
  return { logs, app: { log: (text) => logs.push(String(text)) } }
}

export class Bot {
  constructor({ seed = 1, maxSteps = DEFAULT_MAX_STEPS } = {}) {
    this.seed = seed
    this.maxSteps = maxSteps
    this.steps = 0
    this.reason = null
    this.lastDepth = null
    this.lastProgress = 0
    this.depthSeen = 1
    this.seen = []
    this.triedChests = new Set()
    this.ignored = new Set()

    this.state = makeApp()
    this.runtime = assemble({ app: this.state.app })
    this.runtime.newRun({ hero: true, seed })
    this.world = this.runtime.world
    this.maxDepth = this.runtime.content?.config?.maxDepth ?? null
  }

  get hero() { return this.world.entities[this.world.heroId] }
  get map() { return this.world.curLevel }
  get logs() { return this.state.logs }


  entityAt(pos) {
    const raw = this.map.entities[pos]
    const id = raw?.id ?? raw
    return id == null ? null : (this.world.entities[id] ?? null)
  }

  mobs() {
    return Object.values(this.world.entities).filter((entity) =>
      entity && entity.category === 'char' && entity.id !== this.world.heroId && !entity.dead && entity.hp > 0
      && entity.hostile !== false && typeof entity.on_bump !== 'function'
    )
  }

  boss() {
    return this.mobs().find((entity) => entity.kind === 'mob.goo' || entity.kind === 'mob.tengu') ?? null
  }

  targetTile() {
    // 没拿护符就一直往下；拿到后一路回入口。
    return this.world.amulet ? T.ENTRANCE : T.EXIT
  }

  isDanger(pos) {
    return this.mobs().some((mob) => adjacent(this.map, mob.pos, pos))
  }

  isPoisoned() {
    return (this.hero.statuses ?? []).some((id) => this.world.entities[id]?.kind === 'status.poison')
  }

  dist(a, b) {
    const w = this.map.width
    return Math.abs((a % w) - (b % w)) + Math.abs(Math.floor(a / w) - Math.floor(b / w))
  }

  // mode: safe（不贴怪） / clean（不踩怪/植物） / avoidmob（避怪但可踩植物） / through（允许撞怪）
  pathToPos(to, mode) {
    if (to == null || to < 0) return null
    const map = this.map
    const isWalk = (pos) => {
      if (pos === to && map.heaps?.[pos]?.on_bump) return true
      if (!passable(map, pos)) return false
      // 场（瘴气/野火）会持续掉血，非 through 一律绕开；through 是最后手段，允许踩。
      if (mode !== 'through' && blobsAt(this.world, pos)) return false
      const entity = this.entityAt(pos)
      // 地面机关是可见的：安全路线不主动踩，只有 through 才允许硬穿。
      const trap = map.ground?.[pos]?.trap === true
      if (mode === 'safe') return !entity && !map.plants?.[pos] && !trap && !this.isDanger(pos)
      if (mode === 'clean') return !entity && !map.plants?.[pos] && !trap
      if (mode === 'avoidmob') return !(entity && entity.category === 'char') && !trap
      return true
    }
    return findPath(map, this.hero.pos, to, isWalk)
  }

  // 一条路的代价：步数 + 每贴一次怪算 4 步 + 每踩一格场/植物算 6 步。
  // 四个模式都试，取代价最小的；同样近的话优先「不贴怪」的那条。
  exposure(path) {
    if (!path?.length) return Infinity
    let cost = path.length
    for (const pos of path) {
      if (this.isDanger(pos)) cost += 4
      if (this.map.ground?.[pos]?.trap === true) cost += 8
      if (blobsAt(this.world, pos) || this.map.plants?.[pos]) cost += 6
    }
    return cost
  }

  bestPath(to) {
    if (to == null || to < 0) return null
    let best = null
    for (const mode of ['safe', 'clean', 'avoidmob', 'through']) {
      const path = this.pathToPos(to, mode)
      if (!path?.length) continue
      const cost = this.exposure(path)
      if (!best || cost < best.cost) best = { path, cost }
    }
    return best
  }

  pathToTile(tile) {
    return this.bestPath(this.map.grid.indexOf(tile))?.path ?? null
  }

  // 一次正常输入：command 完成动作并推进时间。返回命令是否被接受。
  async act(input) {
    const result = await this.runtime.command(input)
    if (result.status !== 'completed') return false
    this.steps += 1
    return true
  }

  async equipBest() {
    const hero = this.hero
    const bag = (hero.belongings?.backpack ?? []).map((id) => this.world.items[id]).filter(Boolean)
    const weaponScore = (item) => item ? (item.min ?? 0) + (item.max ?? 0) : 0
    const weapon = bag.filter((item) => item.occupies?.includes('weapon')).sort((a, b) => weaponScore(b) - weaponScore(a))[0]
    const equipped = hero.belongings?.weapon ? this.world.items[hero.belongings.weapon] : null
    if (weapon && weaponScore(weapon) > weaponScore(equipped) + 0.01) {
      await this.runtime.command({ type: 'equip', itemId: weapon.id })
    }
    const armorScore = (item) => item ? (item.armor ?? 0) + (item.level ?? 0) : 0
    const armor = bag.filter((item) => item.occupies?.includes('body')).sort((a, b) => armorScore(b) - armorScore(a))[0]
    const worn = hero.belongings?.body ? this.world.items[hero.belongings.body] : null
    if (armor && armorScore(armor) > armorScore(worn)) {
      await this.runtime.command({ type: 'equip', itemId: armor.id })
    }
    const ringScore = item => item ? ['ringStr', 'ringAccuracy', 'ringEvasion', 'ringTenacity', 'ringElements']
      .reduce((sum, field) => sum + (item[field] ?? 0), 0) + (item.level ?? 0) : 0
    const ring = bag.filter(item => item.fits?.includes('ring')).sort((a, b) => ringScore(b) - ringScore(a))[0]
    const wornRing = hero.belongings?.ring ? this.world.items[hero.belongings.ring] : null
    if (ring && ringScore(ring) > ringScore(wornRing)) {
      await this.runtime.command({ type: 'equip', itemId: ring.id })
    }
  }

  async eatFood() {
    const food = this.allCarriedItems().find((item) => typeof item.on_eat === 'function' || item.traits?.includes('food'))
    if (!food) return false
    return this.act({ type: COMMAND.USE, itemId: food.id, usage: 'eat' })
  }

  async heal() {
    const hero = this.hero
    const missing = hero.maxHp - hero.hp
    if (missing <= 0) return false
    const bag = this.allCarriedItems()
    const potion = bag.find((item) => item.kind === 'item.potion')
    const ration = bag.find((item) => item.kind === 'item.ration' || (typeof item.on_eat === 'function' && item.kind !== 'item.mystery-meat'))
    // 中毒会持续掉血，优先喝大药（+6）而不是啃口粮（+3）。真回血了才算成功。
    if (potion && (this.isPoisoned() || missing >= 6)) {
      if (await this.act({ type: COMMAND.USE, itemId: potion.id, usage: 'use' })) return true
    }
    if (ration && await this.act({ type: COMMAND.USE, itemId: ration.id, usage: 'eat' })) return true
    if (potion && await this.act({ type: COMMAND.USE, itemId: potion.id, usage: 'use' })) return true
    return false
  }

  // 随身物品：普通背包 + 专用背包里的东西。专用背包里的药水/口粮照样能直接使用。
  allCarriedItems() {
    const items = (this.hero.belongings?.backpack ?? []).map((id) => this.world.items[id]).filter(Boolean)
    for (const bag of carriedBagsOf(this.world, this.hero)) items.push(...bagContentsOf(this.world, bag))
    return items
  }

  // 主动清掉「绕不开」的威胁怪：远程法师（射程内）和毒蛇（靠近就上毒）。
  // 高血的狂战士 / 普通近战靠绕，硬打代价太大。
  async clearThreats() {
    const hero = this.hero
    const threat = this.mobs().find((mob) => {
      const seen = canSee(this.map, mob.pos, hero.pos, 8)
      if (mob.kind === 'mob.mage') return seen && this.dist(hero.pos, mob.pos) <= 6
      if (mob.kind === 'mob.viper') return seen && this.dist(hero.pos, mob.pos) <= 5
      return false
    })
    if (!threat) return false
    const path = this.pathToPos(threat.pos, 'avoidmob') ?? this.pathToPos(threat.pos, 'through')
    if (!path?.length) return false
    const next = path[0]
    const blocker = this.entityAt(next)
    if (blocker && blocker.category === 'char' && blocker.id !== hero.id) {
      await this.fightBlocker(blocker)
    } else {
      await this.act({ type: COMMAND.MOVE, to: next })
    }
    return true
  }

  // 低血时找最近的消耗品（药水/口粮，含箱子里的），返回可到达的目标 + 路径。
  findConsumable() {
    const hero = this.hero
    const targets = []
    for (const [pos, raw] of Object.entries(this.map.ground ?? {})) {
      const item = typeof raw === 'object' ? raw : this.world.items?.[raw]
      if (item && (item.kind === 'item.potion' || item.kind === 'item.ration' || typeof item.on_eat === 'function')) targets.push(Number(pos))
    }
    for (const [pos, raw] of Object.entries(this.map.heaps ?? {})) {
      const heap = typeof raw === 'object' ? raw : this.world.entities?.[raw]
      if (heap?.items?.some((id) => {
        const item = this.world.items?.[id]
        return item && (item.kind === 'item.potion' || item.kind === 'item.ration' || typeof item.on_eat === 'function')
      })) targets.push(Number(pos))
    }
    const scored = targets
      .map((pos) => ({ pos, ...this.bestPath(pos) }))
      .filter((t) => t.path?.length && t.cost <= Math.max(20, hero.hp * 2))
      .sort((a, b) => a.cost - b.cost)
    return scored[0] ?? null
  }

  weaponScore(item) {
    return item ? (item.min ?? 0) + (item.max ?? 0) + (item.level ?? 0) * 2 : 0
  }

  armorScore(item) {
    return item ? (item.armor ?? 0) + (item.level ?? 0) * 2 : 0
  }

  usefulLoot(item) {
    if (!item) return false
    if (item.bag) return true
    if (item.kind === 'item.potion' || item.kind === 'item.ration') return true
    if (item.traits?.includes('food')) return true
    const hero = this.hero
    if (item.occupies?.includes('weapon')) {
      const equipped = hero.belongings?.weapon ? this.world.items[hero.belongings.weapon] : null
      return this.weaponScore(item) > this.weaponScore(equipped)
    }
    if (item.occupies?.includes('body')) {
      const equipped = hero.belongings?.body ? this.world.items[hero.belongings.body] : null
      return this.armorScore(item) > this.armorScore(equipped)
    }
    if (item.fits?.includes('ring') && hero.belongings?.ring == null) return true
    if (Number.isFinite(item.charges) && item.charges > 0) return true
    return false
  }

  findLootSpot() {
    const spots = []
    for (const [pos, raw] of Object.entries(this.map.ground ?? {})) {
      if (this.ignored.has(`${this.world.depth}:${pos}`)) continue
      const item = typeof raw === 'object' ? raw : this.world.items?.[raw]
      if (this.usefulLoot(item)) spots.push(Number(pos))
    }
    for (const [pos, heap] of Object.entries(this.map.heaps ?? {})) {
      if (this.ignored.has(`${this.world.depth}:${pos}`) || heap.kind !== 'heap.chest') continue
      if ((heap.items ?? []).some(id => this.usefulLoot(this.world.items?.[id]))) spots.push(Number(pos))
    }
    const choices = spots.map(pos => ({ pos, ...this.bestPath(pos) }))
      .filter(choice => choice.path?.length && choice.cost <= 28)
      .sort((a, b) => a.cost - b.cost)
    return choices[0] ?? null
  }

  hasWeapon() {
    const hero = this.hero
    if (hero.belongings?.weapon != null) return true
    return (hero.belongings?.backpack ?? []).some((id) => this.world.items[id]?.occupies?.includes('weapon'))
  }

  // 当前层所有能拿到的剑：地上散的、箱子里的都算。
  // 没武器时 1-3 伤害打不过任何东西，所以这里不挑路线，只挑最近的那把。
  findWeapon() {
    if (this.hasWeapon()) return null
    const kindOf = (raw) => (typeof raw === 'object' ? raw?.kind : this.world.items?.[raw]?.kind)
    const spots = []
    for (const [pos, raw] of Object.entries(this.map.ground ?? {})) {
      if (kindOf(raw) === 'item.sword') spots.push(Number(pos))
    }
    for (const [pos, heap] of Object.entries(this.map.heaps ?? {})) {
      if (heap.kind !== 'heap.chest' || !heap.items?.length) continue
      if (!heap.items.some((id) => this.world.items[id]?.kind === 'item.sword')) continue
      if (this.triedChests.has(`${this.world.depth}:${pos}`)) continue
      spots.push(Number(pos))
    }
    const choices = spots
      .map((pos) => ({ pos, ...this.bestPath(pos) }))
      .filter((choice) => choice.path?.length)
    return choices.sort((a, b) => a.cost - b.cost)[0] ?? null
  }

  async lootUnder() {
    const heap = this.map.heaps?.[this.hero.pos]
    const ground = this.map.ground?.[this.hero.pos]
    if (!heap && !ground) return false
    const key = `${this.world.depth}:${this.hero.pos}`
    if (this.ignored.has(key)) return false
    if (heap?.kind === 'heap.chest') {
      await this.runtime.command({ type: 'open', heapId: heap.id, actorId: this.hero.id })
    }
    const raw = this.map.ground?.[this.hero.pos]
    const item = typeof raw === 'object' ? raw : this.world.items?.[raw]
    const bag = this.hero.belongings?.backpack ?? []
    const capacity = (this.world.bagCapacity ?? 20) + carriedBagsOf(this.world, this.hero).length
    if ((bag.length >= capacity && !item?.bag) || item?.pickable === false || item?.trap === true) {
      this.ignored.add(key)
      return false
    }
    const result = await this.act({ type: COMMAND.PICKUP, pos: this.hero.pos })
    this.ignored.add(key)
    this.triedChests.add(key)
    return result
  }

  // 攻击挡路的怪：高血怪（狂战士）硬打掉血多，先确保血量充足；没药就硬打。
  // 返回 attack 是否成功（失败则让调用方知道这一拍没推进）。
  async fightBlocker(blocker) {
    const hero = this.hero
    if (blocker.maxHp >= 8 && hero.hp < hero.maxHp * 0.9 && await this.heal()) return true
    return this.act({ type: COMMAND.ATTACK, id: blocker.id })
  }

  // 主动清几只弱怪换取升级，避免只绕路导致 Boss 前等级过低。
  async huntForExperience() {
    const hero = this.hero
    const targetLevel = Math.min(8, 1 + Math.floor((this.world.depth ?? 1) / 2))
    if ((hero.level ?? 1) >= targetLevel) return false
    const candidates = this.mobs()
      .filter((mob) => (mob.maxHp ?? 0) <= 40 && mob.kind !== 'mob.goo' && mob.kind !== 'mob.tengu')
      .map((mob) => ({ mob, path: this.pathToPos(mob.pos, 'through') }))
      .filter((entry) => entry.path?.length && entry.path.length <= 60)
      .sort((a, b) => a.path.length - b.path.length)
    const choice = candidates[0]
    if (!choice) return false
    const next = choice.path[0]
    const blocker = this.entityAt(next)
    if (blocker && blocker.category === 'char' && blocker.hostile !== false) await this.fightBlocker(blocker)
    else await this.act({ type: COMMAND.MOVE, to: next })
    return true
  }

  // 返回 false 表示这一拍没有可执行动作。
  async tick() {
    if (this.world.win || this.world.gameOver) return false
    await this.equipBest()
    if ((this.world.satiety ?? 240) < 90 && await this.eatFood()) return true
    // 一层未必有一瓶药，所以先啃口粮、缺 6 点以上才动药（见 heal）；
    // 中毒是持续掉血，阈值抬高，免得毒素把人磨死。
    const healAt = this.isPoisoned() ? 0.95 : 0.85
    if (this.hero.hp < this.hero.maxHp * healAt && await this.heal()) return true
    if (await this.lootUnder()) return true
    if (await this.clearThreats()) return true
    if (this.hero.hp > this.hero.maxHp * 0.5) {
      const loot = this.findLootSpot()
      if (loot) {
        const next = loot.path[0]
        const blocker = this.entityAt(next)
        if (blocker && blocker.category === 'char' && blocker.hostile !== false) await this.fightBlocker(blocker)
        else await this.act({ type: COMMAND.MOVE, to: next })
        return true
      }
    }
    // 血量不满：先喝药；没药就去找最近的消耗品续命。
    // 阈值和上面的自动喝药一致，避免「背包里没有、地上有却不去拿」。
    if (this.hero.hp < this.hero.maxHp * 0.85) {
      if (await this.heal()) return true
      const target = this.findConsumable()
      if (target) {
        const next = target.path[0]
        const blocker = this.entityAt(next)
        if (blocker && blocker.category === 'char' && blocker.id !== this.hero.id) {
          await this.fightBlocker(blocker)
        } else {
          await this.act({ type: COMMAND.MOVE, to: next })
        }
        return true
      }
    }

    const hero = this.hero
    if (!Number.isInteger(hero?.pos)) return false
    if (this.world.sealed) {
      const boss = this.boss()
      if (!boss) return false
      const path = this.pathToPos(boss.pos, 'through')
      if (!path?.length) return false
      const next = path[0]
      const blocker = this.entityAt(next)
      if (blocker && blocker.id === boss.id) await this.fightBlocker(blocker)
      else if (blocker && blocker.category === 'char' && blocker.hostile !== false) await this.fightBlocker(blocker)
      else await this.act({ type: COMMAND.MOVE, to: next })
      return true
    }
    if (this.map.grid[hero.pos] === this.targetTile()) {
      await this.act({ type: COMMAND.STAIRS })
      return true
    }

    if (!this.world.amulet && !this.hasWeapon()) {
      const chest = this.findWeapon()
      if (chest) {
        const next = chest.path[0]
        const blocker = this.entityAt(next)
        if (blocker && blocker.category === 'char' && blocker.id !== hero.id) {
          await this.fightBlocker(blocker)
        } else {
          await this.act({ type: COMMAND.MOVE, to: next })
        }
        return true
      }
    }

    if (await this.huntForExperience()) return true

    const path = this.pathToTile(this.targetTile())
    if (!path?.length) return false
    const next = path[0]
    const blocker = this.entityAt(next)
    if (blocker && blocker.category === 'char' && blocker.id !== hero.id) {
      await this.fightBlocker(blocker)
    } else {
      await this.act({ type: COMMAND.MOVE, to: next })
    }
    return true
  }

  async run() {
    while (this.steps < this.maxSteps && !this.world.win && !this.world.gameOver) {
      if (this.world.depth !== this.lastDepth) {
        this.lastDepth = this.world.depth
        this.depthSeen = Math.max(this.depthSeen, this.world.depth)
        this.seen.push(`${this.world.depth}${this.world.amulet ? 'A' : ''}`)
        this.lastBossHp = Infinity
      }
      const before = this.steps
      const moved = await this.tick()
      if (!moved) { this.reason = 'no-action'; break }
      if (this.steps > before && this.world.depth !== this.lastDepth) this.lastProgress = this.steps
      if (this.world.sealed) {
        const hp = this.boss()?.hp ?? 0
        if (hp < (this.lastBossHp ?? Infinity)) {
          this.lastBossHp = hp
          this.lastProgress = this.steps
        }
      }
      if (this.steps - this.lastProgress > STUCK_LIMIT) { this.reason = 'stuck'; break }
    }
    if (!this.reason) {
      if (this.world.win) this.reason = 'win'
      else if (this.world.gameOver) this.reason = 'game-over'
      else this.reason = 'max-steps'
    }
    return this.result()
  }

  result() {
    return {
      seed: this.seed,
      win: this.world.win === true,
      gameOver: this.world.gameOver === true,
      depth: this.world.depth,
      maxDepth: this.depthSeen,
      amulet: this.world.amulet === true,
      hp: this.hero?.hp ?? 0,
      gold: this.world.gold ?? 0,
      steps: this.steps,
      reason: this.reason,
      seen: this.seen,
      logs: this.logs.slice(-30)
    }
  }
}

export async function runBot(options = {}) {
  return new Bot(options).run()
}
