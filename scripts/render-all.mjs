#!/usr/bin/env node
/**
 * Render the four documented views with one command.
 * Usage: node scripts/render-all.mjs
 */
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const render = path.join(root, 'scripts', 'render.mjs')
const model = path.join(root, 'examples', 'input', 'model.3dm')
const outDir = path.join(root, 'examples', 'output')
fs.mkdirSync(outDir, { recursive: true })

const views = [
  ['plan.json', '01_plan.png', 2000, 2000],
  ['axo.json', '02_axo.png', 2000, 1500],
  ['elevation.json', '03_elevation.png', 2000, 1500],
  ['perspective.json', '04_perspective.png', 2000, 1250],
]

for (const [view, out, width, height] of views) {
  const args = [
    render,
    '--input', model,
    '--view', path.join(root, 'examples', 'input', 'views', view),
    '--out', path.join(outDir, out),
    '--width', String(width),
    '--height', String(height),
    '--ss', '2',
  ]
  console.log(`\n[render] ${view} -> ${out}`)
  const res = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' })
  if (res.status !== 0) {
    console.error(`[fail] ${view} exited with ${res.status}`)
    process.exit(res.status ?? 1)
  }
}
console.log('\n[done] four views rendered')
