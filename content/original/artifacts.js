// 两件可被动生效的简化神器：丰饶之角与血之圣杯。
// 神器占据 artifact 槽；主动效果和充能都由本包负责，引擎只提供装备槽与保存。
export const ARTIFACT_ITEMS = {
  'item.horn-of-plenty': {
    usage: ['use'], action: 'use', consumable: false, stackable: false, value: 100,
    fits: ['artifact'], upgradeable: true, charges: 0, maxCharges: 5,
    display: { texture: 'original.items#hornOfPlenty', name: '丰饶之角', glyph: '★', unicode: '🌽', color: '#d8b848' },
    desc: item => `每次击杀获得 1 点充能，可消耗充能进食。当前充能 ${item.charges ?? 0}。`,
    on_use(item, world, { char }) {
      if (!char || (item.charges ?? 0) <= 0) return false
      item.charges--
      world.satiety = Math.min(300, (world.satiety ?? 240) + 120)
      char.hp = Math.min(char.maxHp ?? char.hp, char.hp + 4)
      world.runtime?.log?.('丰饶之角倒出一些食物，肚子暖和起来。')
      return true
    }
  },
  'item.chalice-of-blood': {
    stackable: false, value: 100, fits: ['artifact'], upgradeable: true,
    display: { texture: 'original.items#chaliceOfBlood', name: '血之圣杯', glyph: '★', unicode: '🏆', color: '#c85858' },
    desc: item => `被动缩短自然恢复间隔；强化后恢复更快。当前每 ${Math.max(2, 4 - (item.level ?? 0))} 回合恢复 1 点生命。`,
    // 被动效果在 survival.js 的恢复计时里读取本槽位。
    on_equip(item, world, { char }) { world.runtime?.log?.('血之圣杯让你的伤口恢复得更快。') }
  }
}
