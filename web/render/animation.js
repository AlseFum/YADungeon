import { xOf, yOf } from '../session/engine.js'

/*
 * 表现层动画时间线：只消费引擎发出的 VFX 事件，不写世界、不确认战斗。
 *
 * 事件 → 轨道：
 *   moved  → 位移轨（from → to，run）
 *   attack → 原地攻击轨（actorCell）
 *   damage → 受击轨（短闪白/抖动）+ 飘字 + 粒子
 *   died   → 死亡轨 + 残影（实体已从地图移除后仍能播完）
 *   shot   → 飞行道具轨（from → to 的弹道）+ 到位后才炸开的碎裂粒子
 *   stunned→ 命中生物轨：被打的那只哆嗦一下 + 头顶飘字 + 一小圈冷雾
 *
 * 同一实体上的轨道按 ends 串行；不同实体之间可以并行。时间单位统一毫秒，
 * 坐标统一为“格”，由 render.js 在绘制时换成像素。命中判定永远读世界坐标，
 * 不读这里的插值坐标。
 *
 * 弹道落地是异步的：引擎先发 shot，命中回调再发 stunned，两条常常在不同批里。
 * 所以 shot 会把“这一格几时被光砸到”记进 flights，之后落到同一格的事件
 * （命中飘字、炸弹炸开）自己后移到那个时刻，不用事件自带延时字段。
 */

const DURATION = {
  moved: 105,
  attack: 220,
  hit: 150,
  die: 380,
  // 弹道按距离拉长：贴脸 110ms，横穿一屏也就 400ms 出头，不会拖住回合。
  shotBase: 90,
  shotPerCell: 52,
  shotMax: 420
}

const DAMAGE_COLOR = {
  physical: '#e6e6e6',
  fire: '#ff7a2f',
  poison: '#7ccf4a',
  magic: '#b98cff',
  frost: '#8ee0ff',
  electric: '#ffe66b',
  acid: '#b6e34f',
  water: '#5fd0e0',
  hunger: '#c9a0ff',
  env: '#c9c9c9'
}

export const damageColor = (type) => DAMAGE_COLOR[type] ?? '#dddddd'

export function compileVfx(event, map) {
  const burst = (options) => ({ type: 'burst', cell: event.cell, options })
  if (event.type === 'moved') {
    return [{ type: 'pose', entityId: event.entityId, anim: 'run', duration: DURATION.moved, from: event.from, to: event.to }]
  }
  if (event.type === 'plant' || (event.type === 'heal' && event.plant)) {
    const { color, text, cell } = event
    const atoms = [
      burst({ color: '#75b94c', count: 7, speed: 1.7, life: 0.44, size: 1.5, gravity: 5 }),
      burst({ color, count: 8, speed: 1.25, direction: -Math.PI / 2, life: 0.58, size: 1.3, gravity: -0.5 })
    ]
    if (text) atoms.push({ type: 'float', cell, text, color, duration: 950 })
    return atoms
  }
  if (event.type === 'attack') {
    return [
      { type: 'pose', entityId: event.actorId, anim: 'attack', duration: DURATION.attack, cell: event.actorCell, target: event.cell },
      burst({ color: '#fff2c8', count: 4, speed: 2.2, life: 0.28, size: 2 })
    ]
  }
  if (event.type === 'damage') {
    const color = damageColor(event.damageType)
    const atoms = [
      { type: 'pose', entityId: event.targetId, anim: 'hit', duration: DURATION.hit, cell: event.cell },
      burst({ color, count: Math.min(14, 4 + Math.round(event.amount ?? 1)), speed: 2.6, life: 0.5, size: 3 }),
      { type: 'float', cell: event.cell, text: `-${event.amount}`, color: event.targetId === event.heroId ? '#ff6b6b' : '#ffd27f', duration: 900 }
    ]
    // 远程伤害补一条从施法者飞到目标的弹道；近战不画，避免刀光横穿邻格。
    if (event.ranged && Number.isInteger(event.sourceCell)) {
      atoms.push({ type: 'bolt', from: event.sourceCell, to: event.cell, color, duration: 170 })
    }
    return atoms
  }
  if (event.type === 'shot') {
    const color = event.color ?? '#f2f2f2'
    const from = Number.isInteger(event.from) ? event.from : event.sourceCell
    const to = Number.isInteger(event.to) ? event.to : from
    const distance = map && Number.isInteger(from) && Number.isInteger(to)
      ? Math.hypot(xOf(map, to) - xOf(map, from), yOf(map, to) - yOf(map, from))
      : 1
    const duration = Math.round(Math.min(DURATION.shotMax, DURATION.shotBase + DURATION.shotPerCell * distance))
    const atoms = [
      // 弹道不占实体轨：飞在半空的东西不是地图上的任何一个实体。
      { type: 'bolt', from, to, color, duration },
      // 碎裂粒子等弹道飞到了再出场，否则光还在半路，落点已经炸开。
      { type: 'burst', cell: to, delay: Math.max(0, duration - 30), options: { color, count: 6, speed: 2.2, life: 0.32, size: 2 } }
    ]
    // 出手的人也动一下：朝落点前倾。跟弹道同时开始，不占弹道的时长。
    if (Number.isInteger(event.sourceId) && Number.isInteger(from) && Number.isInteger(to) && to !== from) {
      atoms.push({ type: 'pose', entityId: event.sourceId, anim: 'attack', target: to, cell: from, duration: Math.round(DURATION.attack * 0.8) })
    }
    return atoms
  }
  if (event.type === 'stunned') {
    // 落在被打的生物身上，不是落在那格空气里：hit 轨会给它一次闪白 + 哆嗦。
    return [
      { type: 'pose', entityId: event.targetId, anim: 'hit', duration: DURATION.hit, cell: event.cell },
      { type: 'float', cell: event.cell, text: '战栗', color: '#bfe9ff', duration: 820 },
      { type: 'burst', cell: event.cell, options: { color: '#a8e4ff', count: 9, speed: 1.5, life: 0.55, size: 2, gravity: -0.8 } }
    ]
  }
  if (event.type === 'died') {
    return [
      { type: 'pose', entityId: event.entityId, anim: 'die', duration: DURATION.die, kind: event.kind, cell: event.cell },
      burst({ color: '#d9d9d9', count: 12, speed: 3, life: 0.6, size: 3 })
    ]
  }
  return []
}

function hash(n) {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b)
  x ^= x >>> 13
  x = Math.imul(x, 0xc2b2ae35)
  x ^= x >>> 16
  return x >>> 0
}

// 仅表现用的伪随机：同样粒子序号每帧取到同样的初速，避免粒子在帧间抖动。
function rand(seed, salt) {
  return hash(seed + Math.imul(salt + 1, 0x27d4eb2d)) / 0xffffffff
}

// 按 16px 地格采样最近 600ms 的火星，不积累跨回合状态，也不消耗世界随机流。
export function drawGroundFire(ctx, pos, px, py, cell, clock) {
  const unit = cell / 16
  const tick = Math.floor(clock / 30)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.fillStyle = '#ee7722'
  for (let i = 0; i < 20; i++) {
    const age = (clock % 30 + i * 30) / 600
    const seed = hash(pos) + tick - i
    const size = 4 * (1 - age)
    const x = rand(seed, 0) * 16 - size / 2
    const y = rand(seed, 1) * 16 - size / 2 - 40 * (age * 0.6) ** 2
    ctx.globalAlpha = Math.min(1, age * 5)
    ctx.fillRect(Math.round(px + x * unit), Math.round(py + y * unit), size * unit, size * unit)
  }
  ctx.restore()
}

export class BoardAnimation {
  constructor() {
    this.reset()
  }

  reset() {
    this.map = null
    this.lastBatch = 0
    this.lastNow = null
    this.tracks = new Map()
    this.ghosts = new Map()
    this.floats = []
    this.bursts = []
    this.flights = new Map()
    this.bolts = []
    this.particles = []
    this.particleSeq = 0
  }

  bind(world) {
    const map = world?.curLevel ?? null
    // 换层后旧轨道不能跟着漂到新地图上。
    if (map !== this.map) this.reset()
    this.map = map
  }

  accept(batches, now, world) {
    this.bind(world)
    const map = this.map
    if (!map) return
    this.update(now)

    const depth = world.depth ?? 1
    const branch = world.branch ?? 0
    for (const batch of batches ?? []) {
      if (batch.id <= this.lastBatch) continue
      this.lastBatch = batch.id
      if (batch.depth !== depth || (batch.branch ?? 0) !== branch) continue

      const groups = batch.events
        .filter((event) => event.visible === true)
        .map((event) => ({ event, atoms: compileVfx(event, map) }))
        .filter((group) => group.atoms.length)

      const anchor = groups.reduce((start, { event }) => {
        const ids = [event.entityId, event.actorId, event.targetId, event.sourceId].filter(Number.isInteger)
        let at = start
        for (const id of ids) at = Math.max(at, this.tracks.get(id)?.at(-1)?.ends ?? at)
        return at
      }, now)

      for (const { event, atoms } of groups) {
        const pose = atoms.find((atom) => atom.type === 'pose')
        // 踩踏特效等角色走到植物格再播放，不占用下一步的动作时间。
        const track = pose ? this.tracks.get(pose.entityId) ?? []
          : event.plant ? this.tracks.get(event.targetId) : null
        // 落点上的事得等光飞过去。shot 和它的命中通常不在同一批（引擎一条条发），
        // 所以按“格子 → 弹道落地时刻”记在外面，跨批也能对上。
        const landed = this.flights.get(event.cell) ?? 0
        const started = Math.max(anchor, track?.at(-1)?.ends ?? anchor, landed)
        for (const atom of atoms) {
          if (atom.type === 'pose') {
            track.push({ ...atom, started, ends: started + atom.duration })
            this.tracks.set(atom.entityId, track)
            if (atom.anim === 'die') {
              // 死亡事件通常紧跟在受击之后。残影只回溯到这段受击，
              // 不能回溯到更早的移动/攻击，否则活着的实体会和残影重叠。
              const prev = track.length >= 2 ? track[track.length - 2] : null
              const born = prev?.anim === 'hit' ? prev.started : started
              this.ghosts.set(atom.entityId, {
                id: atom.entityId,
                kind: atom.kind,
                pos: atom.cell,
                started: born,
                ends: started + atom.duration
              })
            }
          } else if (atom.type === 'burst') {
            // delay 用来让命中特效等弹道飞到位（见 compileVfx 的 shot 分支）。
            this.bursts.push({ ...atom, started: started + (atom.delay ?? 0), seed: event.seq })
          } else if (atom.type === 'float') {
            this.floats.push({ ...atom, id: `${batch.id}:${event.seq}`, started })
          } else if (atom.type === 'bolt') {
            if (event.type === 'shot' && Number.isInteger(event.to)) this.flights.set(event.to, started + atom.duration)
            this.bolts.push({
              ...atom,
              started,
              ends: started + atom.duration,
              x1: xOf(map, atom.from),
              y1: yOf(map, atom.from),
              x2: xOf(map, atom.to),
              y2: yOf(map, atom.to)
            })
          }
        }
      }
    }
    this.update(now)
  }

  update(now) {
    const dt = this.lastNow == null ? 0 : Math.min(0.05, Math.max(0, (now - this.lastNow) / 1000))
    this.lastNow = now

    for (const burst of this.bursts) {
      if (burst.emitted || now < burst.started) continue
      burst.emitted = true
      this.spawnBurst(burst)
    }
    this.bursts = this.bursts.filter((burst) => !burst.emitted || now < burst.started + (burst.options.life ?? 0.5) * 1000)

    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i]
      p.life -= dt
      if (p.life <= 0) {
        this.particles.splice(i, 1)
        continue
      }
      p.vy += p.gravity * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
    }

    this.floats = this.floats.filter((float) => now < float.started + float.duration)
    this.bolts = this.bolts.filter((bolt) => now < bolt.ends)
    for (const [id, ghost] of this.ghosts) if (now >= ghost.ends) this.ghosts.delete(id)
    for (const [id, track] of this.tracks) {
      while (track.length && now >= track[0].ends) track.shift()
      if (!track.length) this.tracks.delete(id)
    }
  }

  spawnBurst(burst) {
    const cell = burst.cell
    if (!Number.isInteger(cell) || !this.map) return
    const cx = xOf(this.map, cell) + 0.5
    const cy = yOf(this.map, cell) + 0.5
    const options = burst.options ?? {}
    const count = options.count ?? 8
    const speed = options.speed ?? 2.4
    const life = options.life ?? 0.5
    const size = options.size ?? 3
    const gravity = options.gravity ?? 4
    const spread = options.spread ?? Math.PI * 2
    const direction = options.direction
    for (let i = 0; i < count; i += 1) {
      const seed = burst.seed * 131 + i
      const angle = direction != null
        ? direction + (rand(seed, 0) - 0.5) * 1.4
        : rand(seed, 1) * spread
      const sp = speed * (0.5 + rand(seed, 2))
      this.particles.push({
        id: this.particleSeq++,
        x: cx,
        y: cy,
        vx: Math.cos(angle) * sp,
        vy: Math.sin(angle) * sp - 0.6,
        life,
        maxLife: life,
        color: options.color ?? '#fff',
        size: size * (0.7 + rand(seed, 3) * 0.6),
        gravity
      })
    }
  }

  active(now) {
    if (this.particles.length) return true
    if (this.floats.length || this.bursts.length || this.bolts.length || this.ghosts.size) return true
    for (const track of this.tracks.values()) if (track.at(-1)?.ends > now) return true
    return false
  }

  // 返回“格”坐标的展示位置；没有轨道时退回世界坐标。
  sample(id, pos, now) {
    const map = this.map
    // 世界可能已走完多步。等待下一段时留在它的起点，不提前显示终点或受击。
    const segment = this.tracks.get(id)?.find(part => now < part.ends)
    if (segment && now < segment.started) pos = segment.from ?? segment.cell ?? pos
    const fallback = {
      anim: 'idle',
      x: map && Number.isInteger(pos) ? xOf(map, pos) : 0,
      y: map && Number.isInteger(pos) ? yOf(map, pos) : 0,
      progress: 0,
      elapsed: 0,
      hit: 0,
      alpha: 1
    }
    if (!segment || now < segment.started || !map) return fallback

    const elapsed = Math.max(0, now - segment.started)
    const progress = Math.min(1, elapsed / segment.duration)
    const from = segment.from ?? segment.cell ?? pos
    const to = segment.to ?? from
    let x = xOf(map, from)
    let y = yOf(map, from)
    if (to !== from) {
      x += (xOf(map, to) - x) * progress
      y += (yOf(map, to) - y) * progress
    }

    let hit = 0
    let alpha = 1
    if (segment.anim === 'hit') {
      hit = 1 - progress
      const shake = Math.sin(progress * Math.PI * 10) * 0.06 * hit
      x += shake
    } else if (segment.anim === 'die') {
      alpha = 1 - progress * 0.8
      y -= progress * 0.08
    }

    return { anim: segment.anim, x, y, progress, elapsed, hit, alpha }
  }

  floatsAt(now) {
    return this.floats
      .filter((float) => now >= float.started && now < float.started + float.duration)
      .map((float) => ({ ...float, age: (now - float.started) / float.duration }))
  }

  boltsAt(now) {
    return this.bolts
      .filter((bolt) => now >= bolt.started && now < bolt.ends)
      .map((bolt) => ({ ...bolt, age: (now - bolt.started) / bolt.duration }))
  }

  deadAt(now) {
    return [...this.ghosts.values()]
      .filter((ghost) => now >= ghost.started && now < ghost.ends)
      .map((ghost) => ({ ...ghost, ...this.sample(ghost.id, ghost.pos, now) }))
  }
}

export function drawParticles(ctx, particles, cell, ox, oy) {
  const scale = cell / 16
  for (const p of particles) {
    const a = Math.max(0, Math.min(1, p.life / p.maxLife))
    const s = Math.max(1, Math.round(p.size * scale * (0.5 + a)))
    ctx.globalAlpha = a
    ctx.fillStyle = p.color
    ctx.fillRect(Math.round(ox + p.x * cell - s / 2), Math.round(oy + p.y * cell - s / 2), s, s)
  }
  ctx.globalAlpha = 1
}
