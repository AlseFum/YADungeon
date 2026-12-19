// 只保存已投入的点数。旧角色和一次连升多级的角色共用同一预算。
const talents = [
  { id: 'vitality', level: 2, name: '强健', effect: '每级增加 5 点生命上限，并回复 5 点生命。' },
  { id: 'precision', level: 2, name: '专注', effect: '每级增加 2 点命中。' },
  { id: 'agility', level: 2, name: '轻步', effect: '每级增加 2 点闪避。' },
  { id: 'might', level: 5, name: '巨力', effect: '每级增加 1 点力量，可满足武器需求。' },
  { id: 'arcana', level: 5, name: '术法', effect: '每级使你造成的魔法伤害增加 1 点。' },
  { id: 'rally', level: 5, name: '振奋', effect: '击杀有经验的敌人时，每级回复 2 点生命。' }
]
const maxRank = 2
const budget = level => Math.min(level - 1, talents.length * maxRank)
export const talentRank = (hero, id) => hero?.talents?.[id] ?? 0
export const talentPoints = hero => budget(hero?.level ?? 1) - talents.reduce((sum, t) => sum + talentRank(hero, t.id), 0)

export const talentSheet = world => {
  const hero = world.entities[world.heroId]
  const points = talentPoints(hero)
  const entries = talents.map(t => {
    const rank = talentRank(hero, t.id)
    const reason = rank >= maxRank ? '已满级' : (hero?.level ?? 1) < t.level ? `${t.level} 级解锁` : points <= 0 ? '点数不足' : null
    return { ...t, rank, maxRank, reason }
  })
  return { points, entries }
}

export const talentProgress = ({ queries }) => ({
  type: 'progress', label: `等级 ${queries.survival.level()} · 经验`, ...queries.survival.xp()
})

const icons = { vitality: 'heart', precision: 'crosshair', agility: 'wing', might: 'blade', arcana: 'spark', rally: 'cross' }

export const talentView = {
  title: '天赋',
  render(ctx) {
    const { points, entries } = ctx.queries.survival.talents()
    const level = ctx.queries.survival.level()
    const selected = entries.find(t => t.id === ctx.state?.talent) ?? entries[0]
    return {
      type: 'rankBoard', label: `${level} 级`, balance: `天赋点 ${points}`,
      rows: [2, 5].map(required => ({
        title: required === 2 ? '基础' : '进阶',
        locked: level < required, hint: `${required} 级`,
        items: entries.filter(t => t.level === required).map(t => ({
          ...t, icon: icons[t.id], selected: t === selected, setState: { talent: t.id }
        }))
      })),
      title: `${selected.name} · ${selected.rank}/${selected.maxRank}`,
      description: selected.effect,
      note: '升级得点 · 加点后无法重置',
      action: { type: 'button', text: selected.reason ?? `提升${selected.name} · 消耗 1 点`,
        disabled: !!selected.reason, primary: true, command: { type: 'learnTalent', talentId: selected.id } }
    }
  }
}
