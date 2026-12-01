#!/usr/bin/env node
/**
 * Verify the documented outputs against their run metadata.
 * Checks: PNG exists, IHDR size, sha256, shared geometry hash, people count, anchors.
 * Usage: node scripts/verify.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dir = path.join(root, 'examples', 'output')
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')

function pngSize(file) {
  const b = fs.readFileSync(file)
  if (b.slice(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('not a PNG')
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }
}

const expected = [
  ['01_plan.png', 2000, 2000],
  ['02_axo.png', 2000, 1500],
  ['03_elevation.png', 2000, 1500],
  ['04_perspective.png', 2000, 1250],
]
let fail = 0
const hashes = new Set()
for (const [file, w, h] of expected) {
  const png = path.join(dir, file)
  const metaPath = png.replace(/\.png$/i, '.json')
  const line = [`${file}`]
  if (!fs.existsSync(png) || !fs.existsSync(metaPath)) {
    console.log(`FAIL ${file}: missing png or json`)
    fail++
    continue
  }
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'))
  const size = pngSize(png)
  const checks = [
    ['size', size.width === w && size.height === h],
    ['meta size', meta.width === w && meta.height === h],
    ['sha256', meta.outputSha256 === sha(png)],
    ['people > 0', meta.counts.people > 0],
    ['anchors = 4', (meta.anchors ?? []).length === 4],
    ['triangles > 1000', meta.counts.triangles > 1000],
  ]
  const bad = checks.filter(([, ok]) => !ok).map(([name]) => name)
  if (bad.length) { console.log(`FAIL ${file}: ${bad.join(', ')}`); fail++ }
  else console.log(`PASS ${file}: ${size.width}×${size.height}, ${meta.counts.triangles} tris, ${meta.counts.people} people`)
  hashes.add(meta.geometryHash)
}
if (hashes.size !== 1) { console.log(`FAIL geometry drift: ${hashes.size} hashes across 4 views`); fail++ }
else console.log(`PASS geometry hash identical across 4 views: ${[...hashes][0].slice(0, 12)}…`)
process.exit(fail ? 1 : 0)
