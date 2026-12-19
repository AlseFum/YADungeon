export const TICK = 1

export const ACT_PRIO = {
  HERO: 0,
  BLOB: -10,
  MOB: -20,
  BUFF: -30,
  DEFAULT: -100
}

export class Scheduler {
  constructor() {
    this.all = new Map()
    this.now = 0
    this.order = 0
    this.world = null
  }

  // 时间是调度的状态：scheduler.now 是唯一真相源，world.now 只是写穿出来的镜像
  // （层暂停 / 存档要读一个纯数据字段，但不该由它反过来决定时间）。
  attach(world) {
    this.world = world
    return this
  }

  syncNow() {
    if (this.world) this.world.now = this.now
    return this.now
  }

  reset(now = 0) {
    this.all.clear()
    this.now = now
    this.order = 0
    this.syncNow()
  }

  // 只调整时间，不动已经注册的 actor：接管一个刚造好的世界时用。
  setNow(now = 0) {
    this.now = now
    this.syncNow()
    return this
  }

  add(id, act, { due = this.now, priority = ACT_PRIO.DEFAULT, entity = null } = {}) {
    const scheduler = this
    const actor = {
      id,
      entity,
      actPriority: priority,
      order: this.order++,
      _again: false,
      _due: due,
      get due() { return entity ? entity.due : this._due },
      set due(value) { if (entity) entity.due = value; else this._due = value },
      spend(time) {
        this.due += time
        const ex = Math.abs(this.due % 1)
        if (ex < 0.001) this.due = Math.round(this.due)
      },
      again() {
        this._again = true
      },
      vanish() {
        scheduler.all.delete(this.id)
      },
      async act() {
        await act(this)
      }
    }
    if (entity) {
      entity.due = due
      entity.actPriority = priority
      entity.order = actor.order
    }
    this.all.set(id, actor)
    return actor
  }

  addEntity(entity, act, { due, priority, ...options } = {}) {
    return this.add(entity.id, act, {
      entity,
      ...options,
      due: due ?? entity.due ?? this.now,
      priority: priority ?? entity.actPriority ?? ACT_PRIO.DEFAULT
    })
  }

  remove(actor) {
    this.all.delete(actor?.id ?? actor)
    return actor
  }

  pick() {
    let current = null
    for (const actor of this.all.values()) {
      if (
        !current ||
        actor.due < current.due ||
        (actor.due === current.due && actor.actPriority > current.actPriority) ||
        (actor.due === current.due && actor.actPriority === current.actPriority && actor.order < current.order)
      ) {
        current = actor
      }
    }
    return current
  }

  async process(stop, budget = 5000, onStep = null) {
    let steps = 0
    let current = this.pick()
    while (current && steps < budget) {
      if (this.world?.gameOver || this.world?.win) return { stopped: true, steps }
      if (stop && stop(current)) return { stopped: true, steps }
      steps++
      this.now = current.due
      this.syncNow()
      current._again = false
      await current.act()
      await onStep?.(current)
      if (current._again && this.all.get(current.id) === current) continue
      current = this.pick()
    }
    return { stopped: false, exhausted: !!current, steps }
  }
  // tick(ticks): 固定时间推进。处理所有 due <= now+ticks 的 actor，然后 now = now+ticks。
  // 和 process 的区别：process 数 actor，tick 数时间；空时间也会被跳过。
  async tick(ticks = TICK, { onStep = null, budget = 5000 } = {}) {
    const amount = Number(ticks)
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ticks: 0, steps: 0, cost: 0, complete: true, stopped: false, gameOver: false, win: false }
    }
    const target = this.now + amount
    const before = this.now
    const result = await this.process((actor) => {
      return actor.due >= target
    }, budget, onStep)
    const ended = !!(this.world?.gameOver || this.world?.win)
    const complete = !ended && (result.stopped || !result.exhausted)
    if (complete) {
      this.now = target
      this.syncNow()
    }
    return {
      ticks: amount,
      steps: result.steps,
      cost: this.now - before,
      complete,
      stopped: result.stopped,
      gameOver: !!this.world?.gameOver,
      win: !!this.world?.win
    }
  }

  // until(actor, { stop }): 一直处理 actor 回合，直到 actor 成为当前 actor 且 stop(actor) 成立。
  // stop 为空时，actor 一到当前就停；turn(hero) 用 stop 检查 pendingIntent。
  async until(actor, { stop = null, onStep = null, budget = 5000 } = {}) {
    const id = actor && typeof actor === 'object' ? actor.id : actor
    const target = this.all.get(id)
    if (!target) {
      return {
        steps: 0,
        cost: 0,
        complete: false,
        stopped: false,
        missing: true,
        gameOver: !!this.world?.gameOver,
        win: !!this.world?.win
      }
    }
    const before = this.now
    const result = await this.process((current) => {
      if (current.id !== id) return false
      return stop ? stop(current) === true : true
    }, budget, onStep)
    const ended = !!(this.world?.gameOver || this.world?.win)
    const current = this.all.get(id)
    if (!ended && result.stopped && current) {
      this.now = current.due
      this.syncNow()
    }
    return {
      steps: result.steps,
      cost: this.now - before,
      complete: result.stopped && !ended,
      stopped: result.stopped,
      missing: false,
      gameOver: !!this.world?.gameOver,
      win: !!this.world?.win
    }
  }

}
