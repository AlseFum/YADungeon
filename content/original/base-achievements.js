const heroKill = ({ world, source, target }) => source?.id === world.heroId && target.id !== world.heroId

export const achievements = {
  firstBlood: { name: '初次交锋', icon: 'skull', description: '亲手击败一个敌人', event: 'char:killed', check: heroKill },
  hunter: { name: '地牢猎手', icon: 'target', description: '本局亲手击败 10 个敌人', event: 'char:killed', check: heroKill, target: 10 },
  lastStand: {
    name: '命悬一线', icon: 'warning', description: '只剩 1 点生命时亲手击败敌人', event: 'char:killed',
    check: ctx => heroKill(ctx) && ctx.source.hp === 1
  },
  thunder: {
    name: '雷霆一击', icon: 'energy', description: '一枚眩晕符石命中至少 3 名敌人', event: 'stone:impact',
    check: ({ world, char, hits }) => char.id === world.heroId && hits >= 3
  },
  depths: { name: '深入地牢', icon: 'stairs', description: '抵达第 3 层', event: 'level:entered', check: ({ world }) => world.depth >= 3 },
  victory: { name: '重见天日', icon: 'enter', description: '带着护符回到地面', event: 'run:win' },
  unarmed: {
    name: '赤手空拳', icon: 'backpack', description: '全程未装备武器并通关', event: 'run:win',
    check: ({ world, hero }) => world.stats?.woreWeapon === false && !hero.belongings.weapon
  }
}

// 首页只展示条件，局内实时读取当前世界。
function cards(rows, progress) {
  return { type: 'grid', columns: 2, children: rows.map(row => ({
    type: 'group', icon: row.icon ?? 'gold', title: row.name,
    children: [
      { type: 'text', text: row.description },
      progress && { type: 'stat', label: row.unlocked ? '已获得' : '进度', value: row.unlocked ? `第 ${row.depth} 层` : `${row.progress} / ${row.target}` }
    ]
  })) }
}

export const achievementsView = {
  title: '成就图鉴',
  render: ({ achievements, hasSave, resume }) => [
    { type: 'text', text: '进入游戏后，在暂停菜单查看本局成就。重新开局后进度清零。' },
    hasSave && { type: 'button', icon: 'enter', text: '继续冒险', onClick: resume },
    cards(achievements, false)
  ]
}

export const runAchievementsView = {
  title: '本局成就', icon: 'gold',
  render({ achievements }) {
    const count = achievements.filter(row => row.unlocked).length
    return [
      { type: 'progress', label: '本局已获得', value: count, max: achievements.length },
      cards(achievements, true)
    ]
  }
}
