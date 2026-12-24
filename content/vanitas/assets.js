import { T } from '../../engine/api/content.js'
import { icons } from './icons.js'

const sites = { bench: 0, well: 1, phone: 2, mirror: 3, vendor: 4, mail: 5, blood: 6 }
const tiles = src => ({
  type: 'atlas', src, frameWidth: 16, frameHeight: 16,
  frames: {
    floor: 0, crack: 1, grass: 2, wornGrass: 4, stone: 6, inlay: 12, water: [224, 0, 32, 32],
    entrance: 16, exit: 17, rubble: 70, wall: 80, door: 112, open: 113
  }
})

export const assets = {
  things: {
    type: 'atlas', src: new URL('./art/things.png', import.meta.url).href,
    frameWidth: 16, frameHeight: 16, frames: Object.fromEntries(icons.map((name, i) => [name, i]))
  },
  arcana: {
    type: 'atlas', src: new URL('./art/arcana.png', import.meta.url).href,
    frameWidth: 18, frameHeight: 18
  },
  traveler: {
    type: 'sprite', src: new URL('./art/traveler.png', import.meta.url).href,
    frameWidth: 16, frameHeight: 16,
    animations: {
      idle: { frames: [0, 0, 1, 0, 1, 1], fps: 4 },
      run: { frames: [2, 3, 4, 3], fps: 13 },
      attack: { frames: [5, 5, 6, 0], fps: 18, loop: false },
      die: { frames: [6, 7, 8], fps: 10, loop: false }
    }
  },
  sites: {
    type: 'atlas', src: new URL('./art/sites.png', import.meta.url).href,
    frameWidth: 16, frameHeight: 16, frames: sites
  },
  vestibule: tiles(new URL('./art/vestibule.png', import.meta.url).href),
  vespers: tiles(new URL('./art/vespers.png', import.meta.url).href),
  midnight: tiles(new URL('./art/midnight.png', import.meta.url).href)
}

function district(id) {
  const ref = key => `vanitas.${id}#${key}`
  const pick = (keys, weights) => ({ variants: keys.map(ref), weights })
  // 墙面 80～83 的低两位为左右转角。装饰组按同样的次序排布；墙檐、门楣和岸线直接取拼接帧。
  const walls = [0, 1, 2, 3].map(mask => pick([80, 84, 96, 100].map(base => base + mask), [2, 2, 1, 1]))
  return {
    floor: pick(['floor', 'stone', 'crack', 'inlay'], [8, 5, 2, 1]),
    wall: ({ map, x, y, frame }) => {
      // 墙顶的原拼接码只有左右和下方斜角。朝上的边另取一组带压顶的短墙。
      if (frame >= 144 && frame < 160 && y > 0 && map.grid[(y - 1) * map.width + x] !== T.WALL) {
        return ref(frame + 16)
      }
      return ((x + y) % 2 && walls[frame - 80]) || ref(frame)
    },
    door: ({ tile, frame }) => ref(frame === 116 && tile === T.OPEN_DOOR ? 117 : frame),
    grass: pick([2, 3], [2, 1]), wornGrass: ref('wornGrass'), rubble: ref('rubble'),
    entrance: ref('entrance'), exit: ref('exit'),
    waterSheet: ref('water'), waterShore: ({ frame }) => ref(frame),
    ...Object.fromEntries(Object.keys(sites).map(key => [key, `vanitas.sites#${key}`]))
  }
}

export const materials = {
  vestibule: district('vestibule'), vespers: district('vespers'), midnight: district('midnight')
}
