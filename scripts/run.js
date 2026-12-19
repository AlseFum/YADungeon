#!/usr/bin/env node
// engine 自动跑图机器人 CLI。
//
//   node scripts/run.js --seed 1 --verbose
//   node scripts/run.js --seeds 1,2,3,4,5
//   node scripts/run.js --json
import { parseArgs } from 'node:util'
import { runBot } from './pilot.js'

const intList = (value) => String(value).split(',').map((part) => Number(part.trim())).filter(Number.isInteger)

const { values } = parseArgs({
  options: {
    seed: { type: 'string', default: '1' },
    seeds: { type: 'string' },
    'max-steps': { type: 'string', default: '30000' },
    verbose: { type: 'boolean', default: false },
    json: { type: 'boolean', default: false }
  }
})

const seeds = values.seeds ? intList(values.seeds) : [Number(values.seed)]
const maxSteps = Number(values['max-steps'])
if (!Number.isInteger(maxSteps) || maxSteps <= 0) {
  console.error('--max-steps 需要正整数')
  process.exit(2)
}

const results = []
for (const seed of seeds) {
  if (!Number.isInteger(seed)) {
    console.error(`跳过非法 seed：${seed}`)
    continue
  }
  if (!values.json && seeds.length > 1) console.log(`\n===== seed ${seed} =====`)
  const result = await runBot({ seed, maxSteps })
  results.push(result)

  if (!values.json) {
    const status = result.win ? '通关' : '失败'
    console.log(`[bot] seed ${seed}: ${status}；最深 ${result.maxDepth} 层；${result.steps} 步；hp ${result.hp}；金币 ${result.gold}；原因 ${result.reason}`)
    if (values.verbose) {
      for (const line of result.logs) console.log(`  | ${line}`)
    }
  }
}

if (values.json) console.log(JSON.stringify({ ok: true, results }, null, 0))

const wins = results.filter((result) => result.win).length
if (!values.json && results.length > 1) console.log(`\n[bot] 汇总：${wins}/${results.length} 通关`)
process.exit(wins === results.length && results.length > 0 ? 0 : 1)
