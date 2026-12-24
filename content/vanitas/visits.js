import { $hero, defineSystem } from '../../engine/api/content.js'
import { facilities } from './dungeon.js'
import { reach } from './harvest.js'
import { bound } from './items.js'
import { carried, floor, receive, setFate, spec, takeOne, worn } from './inventory.js'
import { heal, reveal } from './vitality.js'

const calls = [
  '“末班车不停本站。请去十一层，等那位叫「世界」的旅客下车。”\n听筒里传来检票钳咔哒一响。',
  '“末班车只停一次。错过的人，会在下一轮里重新走进来。”',
  '“别挂断。你听得见雨吗？我们这里已经很久没下了。”',
  '“不要把蜡全拿去做灯。白蜡烛能让你松开那些不肯离手的东西。”',
  '“今天的礼拜取消。下一次钟响，请记得替我许个愿。”',
  '“那孩子说花园里的路一直通到家。她只穿了一只鞋。”',
  '“若还带着原来那把剑，试试让它送走死神。有的名字埋在锈里。”',
  '“有人打来问，寄回三件失物，车会不会为他多停一分钟。我说会。”',
  '“我把钟修好了。奇怪，房间里所有的镜子都慢了一天。”',
  '“审判带着一张名单来取票了。上面只有你的名字。”',
  '“车上没有别人。别忘了，最后一个下车的人，要替大家关灯。”'
]

const prices = { bread: 1, bottle: 2, salve: 3, sold: 5 }
const nearby = world => (floor(world)?.sites ?? []).filter(site => reach(world, site.pos))

// 选择项每次由当前世界重建。视图只拿文本和 ID，执行时重新查位置、持有物和一次性标记。
function visit(world, type) {
  const site = nearby(world).find(s => s.type === type)
  if (!site || type === 'bench') return null
  const hero = $hero(world), level = floor(world)
  const stock = carried(world)
  const offers = []
  const offer = (id, text, apply, reason = null) => offers.push({ id, text, apply, reason })
  let intro
  switch (type) {
    case 'phone': {
      intro = site.used ? calls[world.depth - 1] : '听筒外壳上刻着一个数字。它正好是你的楼层。'
      if (!site.used) offer('listen', '接听 · 在地图上标出出口', () => {
        site.used = true
        hero.calls.push(world.depth)
        reveal(world, world.curLevel.exit, 1)
        world.runtime.log(calls[world.depth - 1])
      })
      break
    }
    case 'vendor': {
      intro = `断了电的机器亮着灯。你有 ${world.gold} 枚金币。每件商品只有一份。`
      for (const key of level.stock) {
        const cost = level.omen === 'market' ? 1 : prices[key]
        offer(key, `${spec(world, key).display.name} · ${cost} 金币`, () => {
          world.gold -= cost
          level.stock.splice(level.stock.indexOf(key), 1)
          receive(world, key)
          world.runtime.log(`机器吐出了${spec(world, key).display.name}。`)
        }, world.gold < cost ? '金币不足' : null)
      }
      if (!level.stock.length) intro = '现在，连「售罄」也卖完了。'
      break
    }
    case 'mirror': {
      intro = '解咒免费；祝福每层仅一次。'
      for (const item of bound(world)) {
        offer(`clean.${item.id}`, `洗去${item.display.name}的咒缚`, () => {
          setFate(item, null)
          world.runtime.log('镜中的你，先一步松了手。')
        })
      }
      if (!site.used) {
        const tokens = stock.filter(i => i.token != null)
        for (const slot of ['weapon', 'body']) {
          const item = worn(world, slot)
          if (!item || item.cursed || item.blessed) continue
          for (const token of tokens) offer(`bless.${item.id}.${token.id}`, `献出${token.display.name} · 祝福${item.display.name}`, () => {
            takeOne(world, hero, token)
            setFate(item, 'bless')
            site.used = true
            world.runtime.log(`镜面映出${item.display.name}。`)
          })
        }
        if (!tokens.length) intro += ' 祝福需要一件敌人的信物。'
      }
      break
    }
    case 'well': {
      intro = site.used ? '井里只剩下你的回声。' : '只能许一个愿。井水里写着代价，一旦许愿，本局无法反悔。'
      if (site.used) break
      offer('power', '我想变强 · 攻击 +2，永久失去 15 VT', () => {
        hero.vowPower += 2
        hero.vt -= 15
        hero.vp = Math.min(hero.vp, hero.vt)
      }, hero.vt < 55 ? '至少需要 55 VT' : null)
      offer('life', '我想活下去 · HT +8 并回满 HP，永久失去 10 VT', () => {
        hero.maxHp += 8
        heal(hero, hero.maxHp)
        hero.vt -= 10
        hero.vp = Math.min(hero.vp, hero.vt)
      }, hero.vt < 50 ? '至少需要 50 VT' : null)
      offer('plenty', '不愿再饿 · 食物收益 +25%，永远无法再刻印', () => { hero.frugal = true }, hero.frugal ? '已经许过这个愿' : null)
      offer('memory', '我想忘记 · 洗去全部装备咒缚，失去当前刻印', () => {
        hero.marks[hero.vStage] = null
        for (const item of bound(world)) setFate(item, null)
      }, !hero.marks[hero.vStage] || !bound(world).length ? '需要刻印和咒缚中的装备' : null)
      break
    }
  }
  return { site, intro, offers }
}

const describe = (world, type) => {
  const row = visit(world, type)
  return row && { intro: row.intro, offers: row.offers.map(({ id, text, reason }) => ({ id, text, reason })) }
}

function resolve(world, { site, offer }) {
  const current = visit(world, site)
  if (!current) return { reason: '请先靠近设施' }
  const choice = current.offers.find(o => o.id === offer)
  return choice ? { ...choice, site: current.site } : { reason: '这项选择已经不可用' }
}

export const visits = defineSystem({
  name: 'vSites',
  queries: { nearby: world => nearby(world).map(({ type }) => ({ type, name: facilities[type] })), describe },
  commands: { vVisit: [['vanitas:choose', ctx => {
    const { reason } = resolve(ctx.world, ctx.payload)
    if (reason) return ctx.reject(reason)
  }]] },
  actions: { vVisit: [['vanitas:visit', ctx => {
    const { site, reason, apply, text } = resolve(ctx.world, ctx.intent)
    if (reason) return
    apply()
    if (site.type === 'well') {
      site.used = true
      ctx.actor.wishes.push(text)
      ctx.runtime.log(`井中回声：${text}。`)
    }
    ctx.result = true
  }]] }
})
