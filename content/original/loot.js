// original 包的掉落表：装备、杂物、种子、补给四类。
// 种子只由踩草时显式抽取，不混入地面物品和宝箱的公共池。
export const LOOT = {
  alias: {},
  categories: {
    gear: {
      inPool: true,
      entries: [
        { kind: 'item.sword', base: 16, reduce: 1, treasure: 1.1 },
        { kind: 'item.armor', base: 10, reduce: 1, treasure: 1.05 },
        { kind: 'item.dagger', base: 4, reduce: 0.3, treasure: 1.04 },
        { kind: 'item.spear', base: 4, reduce: 0.3, treasure: 1.05 },
        { kind: 'item.handaxe', base: 4, reduce: 0.3, treasure: 1.05 },
        { kind: 'item.mace', base: 3, reduce: 0.25, treasure: 1.06 },
        { kind: 'item.longsword', base: 3, reduce: 0.2, treasure: 1.07 },
        { kind: 'item.battleaxe', base: 2, reduce: 0.2, treasure: 1.08 },
        { kind: 'item.warhammer', base: 2, reduce: 0.2, treasure: 1.09 },
        { kind: 'item.greatsword', base: 1, reduce: 0.1, treasure: 1.1 },
        { kind: 'item.cloth-armor', base: 3, reduce: 0.25, treasure: 1.03 },
        { kind: 'item.leather-armor', base: 3, reduce: 0.25, treasure: 1.04 },
        { kind: 'item.mail-armor', base: 2, reduce: 0.2, treasure: 1.05 },
        { kind: 'item.scale-armor', base: 2, reduce: 0.2, treasure: 1.07 },
        { kind: 'item.plate-armor', base: 1, reduce: 0.1, treasure: 1.09 },
        { kind: 'item.ring-might', base: 1, reduce: 0.15, treasure: 1.08 },
        { kind: 'item.ring-accuracy', base: 1, reduce: 0.15, treasure: 1.08 },
        { kind: 'item.ring-evasion', base: 1, reduce: 0.15, treasure: 1.08 },
        { kind: 'item.ring-tenacity', base: 1, reduce: 0.15, treasure: 1.08 },
        { kind: 'item.ring-elements', base: 1, reduce: 0.15, treasure: 1.08 },
        { kind: 'item.ring-energy', base: 1, reduce: 0.15, treasure: 1.09 },
        { kind: 'item.ring-force', base: 1, reduce: 0.15, treasure: 1.08 },
        { kind: 'item.ring-wealth', base: 1, reduce: 0.15, treasure: 1.08 },
        { kind: 'item.ring-arcana', base: 1, reduce: 0.15, treasure: 1.09 },
        { kind: 'item.horn-of-plenty', base: 1, reduce: 0.1, treasure: 1.12 },
        { kind: 'item.chalice-of-blood', base: 1, reduce: 0.1, treasure: 1.12 },
        { kind: 'item.velvet-pouch', base: 2, reduce: 0.15, treasure: 1.06 },
        { kind: 'item.scroll-holder', base: 2, reduce: 0.15, treasure: 1.06 },
        { kind: 'item.potion-bandolier', base: 2, reduce: 0.15, treasure: 1.06 },
        { kind: 'item.magical-holster', base: 2, reduce: 0.15, treasure: 1.06 }
      ]
    },
    junk: {
      reset: 0,
      fallback: 'item.gold',
      entries: [
        { kind: 'item.gold', base: 10, reduce: 0, treasure: 1 },
        { kind: 'item.ration', base: 8, reduce: 0.5, treasure: 1 },
        { kind: 'item.potion', base: 9, reduce: 0.4, treasure: 1.05 },
        { kind: 'item.bomb', base: 2, reduce: 0.3, treasure: 1.02 },
        { kind: 'item.small-ration', base: 3, reduce: 0.4, treasure: 1 },
        { kind: 'item.pasty', base: 1, reduce: 0.2, treasure: 1.02 },
        { kind: 'item.berries', base: 2, reduce: 0.3, treasure: 1 },
        { kind: 'trap.arrow', base: 2, reduce: 0.3, treasure: 1 },
        { kind: 'trap.spear', base: 2, reduce: 0.3, treasure: 1 },
        { kind: 'trap.burning', base: 1, reduce: 0.3, treasure: 1 },
        { kind: 'trap.freezing', base: 1, reduce: 0.3, treasure: 1 },
        { kind: 'trap.toxic-gas', base: 1, reduce: 0.3, treasure: 1 },
        { kind: 'trap.thunder', base: 1, reduce: 0.3, treasure: 1 },
        { kind: 'trap.teleporting', base: 1, reduce: 0.3, treasure: 1 },
        { kind: 'trap.ooze', base: 1, reduce: 0.3, treasure: 1 }
      ]
    },
    seeds: {
      inPool: false,
      reset: 0,
      entries: [
        { kind: 'item.seed-dewheart', base: 3, reduce: 0.5, treasure: 1 },
        { kind: 'item.seed-emberbud', base: 2, reduce: 0.3, treasure: 1 },
        { kind: 'item.seed-coldmoss', base: 2, reduce: 0.3, treasure: 1 },
        { kind: 'item.seed-stoneleaf', base: 2, reduce: 0.3, treasure: 1 },
        { kind: 'item.seed-sungrass', base: 2, reduce: 0.3, treasure: 1 },
        { kind: 'item.seed-sorrowmoss', base: 2, reduce: 0.3, treasure: 1 },
        { kind: 'item.seed-blindweed', base: 1, reduce: 0.3, treasure: 1 },
        { kind: 'item.seed-stormvine', base: 1, reduce: 0.3, treasure: 1 },
        { kind: 'item.seed-mageroyal', base: 1, reduce: 0.3, treasure: 1 },
        { kind: 'item.seed-swiftthistle', base: 1, reduce: 0.3, treasure: 1 }
      ]
    },
    supplies: {
      inPool: true,
      entries: [
        { kind: 'item.bottle', base: 4, reduce: 0.6, treasure: 1 },
        { kind: 'item.antidote', base: 2, reduce: 0.4, treasure: 1 },
        { kind: 'item.ward-draught', base: 2, reduce: 0.4, treasure: 1 },
        { kind: 'item.fire-dew', base: 2, reduce: 0.4, treasure: 1 },
        { kind: 'item.cold-dew', base: 2, reduce: 0.4, treasure: 1 },
        { kind: 'item.purge-dew', base: 2, reduce: 0.4, treasure: 1 },
        { kind: 'item.strength-potion', base: 1, reduce: 0.15, treasure: 1.06 },
        { kind: 'item.experience-potion', base: 1, reduce: 0.15, treasure: 1.06 },
        { kind: 'item.purity-potion', base: 1, reduce: 0.2, treasure: 1.04 },
        { kind: 'item.frost-potion', base: 1, reduce: 0.2, treasure: 1.03 },
        { kind: 'item.liquid-flame', base: 1, reduce: 0.2, treasure: 1.03 },
        { kind: 'item.toxic-gas', base: 1, reduce: 0.2, treasure: 1.03 },
        { kind: 'item.paralytic-gas', base: 1, reduce: 0.2, treasure: 1.04 },
        { kind: 'item.scroll-upgrade', base: 1, reduce: 0.1, treasure: 1.08 },
        { kind: 'item.scroll-remove-curse', base: 1, reduce: 0.2, treasure: 1.04 },
        { kind: 'item.scroll-mapping', base: 1, reduce: 0.2, treasure: 1.03 },
        { kind: 'item.scroll-teleport', base: 1, reduce: 0.2, treasure: 1.03 },
        { kind: 'item.scroll-recharge', base: 1, reduce: 0.2, treasure: 1.03 },
        { kind: 'item.magic-missile-wand', base: 1, reduce: 0.15, treasure: 1.07 },
        { kind: 'item.slowness-wand', base: 1, reduce: 0.15, treasure: 1.07 },
        { kind: 'item.disintegration-wand', base: 1, reduce: 0.1, treasure: 1.1 },
        { kind: 'item.corrosion-wand', base: 1, reduce: 0.15, treasure: 1.07 },
        { kind: 'item.prismatic-wand', base: 1, reduce: 0.15, treasure: 1.07 },
        { kind: 'item.blast-wave-wand', base: 1, reduce: 0.15, treasure: 1.07 },
        { kind: 'item.regrowth-wand', base: 1, reduce: 0.15, treasure: 1.06 }
      ]
    }
  }
}
