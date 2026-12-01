#!/usr/bin/env node
/**
 * taipa-heritage-view renderer
 * Rhino .3dm -> orthographic / perspective PNG, with sun shadows, people, trees.
 * Pure Node.js + rhino3dm (WASM). No GPU, no browser.
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import crypto from 'node:crypto'
import rhino3dm from 'rhino3dm'

/* ----------------------------- args ----------------------------- */
const argv = process.argv.slice(2)
const arg = (name, def) => {
  const i = argv.indexOf('--' + name)
  return i >= 0 ? argv[i + 1] : def
}
const input = arg('input')
const viewPath = arg('view')
const outPath = arg('out', 'out.png')
const W = parseInt(arg('width', '2000'), 10)
const H = parseInt(arg('height', '1250'), 10)
const SS = Math.max(1, parseInt(arg('ss', '2'), 10))
if (!input || !viewPath) {
  console.error('usage: node render.mjs --input model.3dm --view view.json --out out.png [--width 2000 --height 1250 --ss 2]')
  process.exit(2)
}
for (const [label, p] of [['input .3dm', input], ['view .json', viewPath]]) {
  if (!fs.existsSync(p)) {
    console.error(`[error] ${label} not found: ${p}`)
    process.exit(2)
  }
}
const sha256 = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')

/* ----------------------------- math ----------------------------- */
const V = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2]),
  norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] },
}
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }

/* ----------------------------- color ----------------------------- */
const srgb2lin = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))
const lin2srgb = c => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)
function hex(h) { const n = parseInt(h.replace('#', ''), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255] }
function linColor(arr) { return arr.map(srgb2lin) }
function tone(x) {
  const a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0, 1)
}
const LUT_N = 4096, LUT_MAX = 6
const LUT = new Float32Array(LUT_N)
for (let i = 0; i < LUT_N; i++) LUT[i] = lin2srgb(tone((i / (LUT_N - 1)) * LUT_MAX))
const lut = v => LUT[clamp(Math.round((v / LUT_MAX) * (LUT_N - 1)), 0, LUT_N - 1)]
function hash2(x, y) { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123; return h - Math.floor(h) }

/* ----------------------------- scene ----------------------------- */
const rhino = await rhino3dm()
const model = rhino.File3dm.fromByteArray(new Uint8Array(fs.readFileSync(input)))
const layersT = model.layers()
const layerName = i => layersT.get(i)?.name ?? String(i)

const PALETTE = {
  building: linColor(hex('#f4f0e8')),
  context: linColor(hex('#e5e0d7')),
  open: linColor(hex('#7aa79d')),
  special: linColor(hex('#c08a4a')),
  earth: linColor(hex('#c6beb0')),
  ground: linColor(hex('#d9d3c7')),
}
const ACCENT = {
  openTop: linColor(hex('#7aa79d')),
  openSide: linColor(hex('#e6e0d5')),
  specialTop: linColor(hex('#d2a05e')),
  specialSide: linColor(hex('#b98345')),
  contextRoof: linColor(hex('#dcd6cc')),
  buildingRoof: linColor(hex('#e9e4da')),
}
const FLAT = {
  buildingTop: hex('#3d3e3a'),
  buildingSide: hex('#4b4c47'),
  contextTop: hex('#3d3e3a'),
  contextSide: hex('#4b4c47'),
  openTop: hex('#6f9f95'),
  openSide: hex('#9dbfb6'),
  specialTop: hex('#c08a4a'),
  specialSide: hex('#a8763e'),
  ground: hex('#eae4d8'),
  earth: hex('#d8d0c1'),
  baseLine: hex('#5a544c'),
}
const DC = {
  building: linColor(hex('#6f7b86')),
  buildingRoof: linColor(hex('#343c44')),
  context: linColor(hex('#59636c')),
  contextRoof: linColor(hex('#414a52')),
  openTop: linColor(hex('#3f7c74')),
  openSide: linColor(hex('#6b8a84')),
  specialTop: linColor(hex('#b8783f')),
  specialSide: linColor(hex('#8a5a30')),
  ground: linColor(hex('#262d35')),
  earth: linColor(hex('#1b2127')),
}
function baseColorFor(lname) {
  if (lname === 'buildings01') return PALETTE.building
  if (lname === '01open space') return PALETTE.open
  if (lname === 'special site') return PALETTE.special
  return PALETTE.context
}
function tinted(base, s, amt = 0.06) { const k = 1 + (s - 0.5) * amt * 2; return base.map(v => clamp(v * k, 0, 1)) }

const solidsRaw = []
const groups = new Map()
const objs = model.objects()
const layerPriority = name => name === 'buildings01' ? 4 : name === 'special site' ? 3 : name === '01open space' ? 2 : 1
for (let i = 0; i < objs.count; i++) {
  const o = objs.get(i)
  const g = o.geometry()
  if (g.constructor.name !== 'Extrusion') continue
  const li = o.attributes().layerIndex
  const bb = g.getBoundingBox()
  if (!isFinite(bb.min[0])) continue
  const mesh = g.getMesh(1) || g.getMesh(0) || g.getMesh(4)
  if (!mesh) continue
  const v = mesh.vertices(), f = mesh.faces()
  const key = [...bb.min.map(x => x.toFixed(2)), ...bb.max.map(x => x.toFixed(2)), v.count, f.count].join('|')
  const lname = layerName(li)
  const prev = groups.get(key)
  if (prev && layerPriority(prev.lname) >= layerPriority(lname)) continue
  const verts = new Float64Array(v.count * 3)
  for (let k = 0; k < v.count; k++) { const p = v.get(k); verts[k * 3] = p[0]; verts[k * 3 + 1] = p[1]; verts[k * 3 + 2] = p[2] }
  const idx = []
  for (let k = 0; k < f.count; k++) {
    const q = f.get(k)
    const a = q[0], b = q[1], c = q[2], d = q[3]
    if (d === c || d === undefined || d < 0) idx.push(a, b, c)
    else idx.push(a, b, c, a, c, d)
  }
  const ls = (((bb.min[0] * 13.3 + bb.min[1] * 7.7 + bb.max[2] * 3.1) % 97) + 97) % 97 / 97
  const kind = lname === 'buildings01' ? 'building' : lname === '01open space' ? 'open' : lname === 'special site' ? 'special' : 'context'
  const obj = {
    lname, layer: li, min: [...bb.min], max: [...bb.max],
    height: bb.max[2] - bb.min[2], verts, idx, kind,
    base: tinted(baseColorFor(lname), ls, kind === 'building' ? 0.045 : 0.02),
    roof: tinted(baseColorFor(lname), ls, kind === 'building' ? 0.02 : 0.01),
  }
  if (prev) { const j = solidsRaw.indexOf(prev); if (j >= 0) solidsRaw.splice(j, 1) }
  groups.set(key, obj)
  solidsRaw.push(obj)
}

const bbox = { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] }
for (const s of solidsRaw) for (let k = 0; k < 3; k++) {
  bbox.min[k] = Math.min(bbox.min[k], s.min[k]); bbox.max[k] = Math.max(bbox.max[k], s.max[k])
}
const geometryHash = crypto.createHash('sha256')
  .update(JSON.stringify(solidsRaw.map(s => [s.lname, s.min, s.max]).sort()))
  .digest('hex')

/* ----------------------------- view ----------------------------- */
let view
try {
  view = JSON.parse(fs.readFileSync(viewPath, 'utf8').replace(/^\uFEFF/, ''))
} catch (err) {
  console.error(`[error] view .json is not valid JSON: ${viewPath}\n${err.message}`)
  process.exit(2)
}
const FLAT_MODE = view.style === 'flat'
const DUSK_MODE = view.mood === 'dusk'
const CLIP_Y = typeof view.clipY === 'number' ? view.clipY : null
if (!['ortho', 'perspective'].includes(view.type)) {
  console.error('[error] view.type must be "ortho" or "perspective"')
  process.exit(2)
}
if (view.type === 'perspective' && (!Array.isArray(view.eye) || !Array.isArray(view.target))) {
  console.error('[error] perspective view needs eye[] and target[]')
  process.exit(2)
}
const groundZ = view.groundZ ?? (bbox.min[2] + 0.02)
const center = view.center ?? [(bbox.min[0] + bbox.max[0]) / 2, (bbox.min[1] + bbox.max[1]) / 2, (bbox.min[2] + bbox.max[2]) / 2]
const sunAz = ((view.sun?.azimuth ?? (DUSK_MODE ? 250 : 225)) * Math.PI) / 180
const sunAlt = ((view.sun?.altitude ?? (DUSK_MODE ? 12 : 38)) * Math.PI) / 180
const sunDir = V.norm([Math.sin(sunAz) * Math.cos(sunAlt), Math.cos(sunAz) * Math.cos(sunAlt), Math.sin(sunAlt)])
const sunColor = linColor(hex(view.sun?.color ?? (DUSK_MODE ? '#ffb36b' : '#fff3e2')))
const sunIntensity = view.sun?.intensity ?? (DUSK_MODE ? 2.0 : 1.55)
const skyZenith = linColor(hex(view.sky?.zenith ?? (DUSK_MODE ? '#17263a' : '#a8c1d3')))
const skyHorizon = linColor(hex(view.sky?.horizon ?? (DUSK_MODE ? '#e8a97a' : '#f2eadf')))
const ambientIntensity = view.sky?.ambient ?? (DUSK_MODE ? 0.64 : 0.74)

function makeCamera() {
  let dir, up, eye
  const fov = (view.fov ?? 50) * Math.PI / 180
  if (view.type === 'perspective') {
    eye = view.eye
    dir = V.norm(V.sub(view.target, eye))
    up = [0, 0, 1]
  } else {
    if (view.projection === 'plan') { dir = [0, 0, -1]; up = [0, 1, 0] }
    else {
      const az = ((view.cameraAzimuth ?? 135) * Math.PI) / 180
      const el = ((view.cameraElevation ?? 30) * Math.PI) / 180
      dir = V.norm([-Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), -Math.sin(el)])
      up = [0, 0, 1]
    }
    eye = V.sub(center, V.mul(dir, 900))
  }
  let right = V.cross(dir, up)
  if (V.len(right) < 1e-6) right = [1, 0, 0]
  right = V.norm(right)
  const up2 = V.norm(V.cross(right, dir))
  const worldH = view.worldHeight ?? 70
  const fpx = view.type === 'perspective' ? (H * SS / 2) / Math.tan(fov / 2) : (H * SS / 2) / (worldH / 2)
  return { eye, dir, right, up2, fpx, worldH }
}
const cam = makeCamera()
const pixelScale = cam.fpx
const CX = W * SS / 2, CY = H * SS / 2

function toView(p) {
  const q = V.sub(p, cam.eye)
  return [V.dot(q, cam.right), V.dot(q, cam.up2), V.dot(q, cam.dir)]
}
function projectView(v) {
  if (view.type === 'perspective') {
    if (v[2] <= 0.05) return null
    return [CX + v[0] * pixelScale / v[2], CY - v[1] * pixelScale / v[2], v[2]]
  }
  return [CX + v[0] * pixelScale, CY - v[1] * pixelScale, v[2]]
}
function project(p) { return projectView(toView(p)) }
function worldAt(px, py, depth) {
  const vx = (px - CX) / pixelScale * (view.type === 'perspective' ? depth : 1)
  const vy = (CY - py) / pixelScale * (view.type === 'perspective' ? depth : 1)
  return V.add(cam.eye, V.add(V.mul(cam.right, vx), V.add(V.mul(cam.up2, vy), V.mul(cam.dir, depth))))
}

/* ------------------------- triangles ------------------------- */
const tris = []
function addQuad(a, b, c, d, color, kind) { addTri(a, b, c, color, kind); addTri(a, c, d, color, kind) }
function addTri(a, b, c, color, kind) {
  if (CLIP_Y !== null && !['ground', 'earth', 'person', 'tree'].includes(kind)) {
    if ((a[1] + b[1] + c[1]) / 3 < CLIP_Y) return
  }
  const n = V.norm(V.cross(V.sub(b, a), V.sub(c, a)))
  if (!isFinite(n[0])) return
  tris.push({ a, b, c, n, color, kind, id: tris.length })
}
function faceColor(s, n) {
  const top = Math.abs(n[2]) > 0.62
  if (FLAT_MODE) {
    if (s.kind === 'building') return top ? FLAT.buildingTop : FLAT.buildingSide
    if (s.kind === 'context') return top ? FLAT.contextTop : FLAT.contextSide
    if (s.kind === 'open') return top ? FLAT.openTop : FLAT.openSide
    if (s.kind === 'special') return top ? FLAT.specialTop : FLAT.specialSide
    return FLAT.contextTop
  }
  if (DUSK_MODE) {
    if (s.kind === 'building') return top ? DC.buildingRoof : DC.building
    if (s.kind === 'context') return top ? DC.contextRoof : DC.context
    if (s.kind === 'open') return top ? DC.openTop : DC.openSide
    if (s.kind === 'special') return top ? DC.specialTop : DC.specialSide
    return DC.context
  }
  if (s.kind === 'building') return top ? ACCENT.buildingRoof : s.base
  if (s.kind === 'context') return top ? ACCENT.contextRoof : s.base
  if (s.kind === 'open') return top ? ACCENT.openTop : ACCENT.openSide
  if (s.kind === 'special') {
    if (s.height < 10) return top ? ACCENT.specialTop : ACCENT.specialSide
    return top ? linColor(hex('#d9c1a0')) : linColor(hex('#cfae86'))
  }
  return s.base
}
for (const s of solidsRaw) {
  const v = s.verts, idx = s.idx
  for (let k = 0; k < idx.length; k += 3) {
    const a = [v[idx[k] * 3], v[idx[k] * 3 + 1], v[idx[k] * 3 + 2]]
    const b = [v[idx[k + 1] * 3], v[idx[k + 1] * 3 + 1], v[idx[k + 1] * 3 + 2]]
    const c = [v[idx[k + 2] * 3], v[idx[k + 2] * 3 + 1], v[idx[k + 2] * 3 + 2]]
    const n = V.norm(V.cross(V.sub(b, a), V.sub(c, a)))
    addTri(a, b, c, faceColor(s, n), s.kind)
  }
  // render-only plinth for masses whose modelled base sits above the ground plane
  if (s.min[2] > groundZ + 0.15 && s.height > 10) {
    const [x0, y0] = s.min, [x1, y1] = s.max
    const z0 = groundZ, z1 = s.min[2]
    const col = FLAT_MODE ? FLAT.buildingTop : tinted(PALETTE.context, 0.55, 0.02)
    addQuad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], col, 'base')
    addQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col, 'base')
    addQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col, 'base')
    addQuad([x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], col, 'base')
    addQuad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], col, 'base')
    addQuad([x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], col, 'base')
  }
}
{
  const pad = 280
  const x0 = center[0] - pad, x1 = center[0] + pad, y0 = center[1] - pad, y1 = center[1] + pad
  const zt = groundZ, zb = groundZ - 2.0
  const gcol = FLAT_MODE ? FLAT.ground : DUSK_MODE ? DC.ground : PALETTE.ground
  const ecol = FLAT_MODE ? FLAT.earth : DUSK_MODE ? DC.earth : PALETTE.earth
  addQuad([x0, y0, zt], [x1, y0, zt], [x1, y1, zt], [x0, y1, zt], gcol, 'ground')
  addQuad([x0, y0, zb], [x1, y0, zb], [x1, y1, zb], [x0, y1, zb], ecol, 'earth')
  addQuad([x0, y0, zb], [x1, y0, zb], [x1, y0, zt], [x0, y0, zt], ecol, 'earth')
  addQuad([x1, y1, zb], [x0, y1, zb], [x0, y1, zt], [x1, y1, zt], ecol, 'earth')
  addQuad([x1, y0, zb], [x1, y1, zb], [x1, y1, zt], [x1, y0, zt], ecol, 'earth')
  addQuad([x0, y1, zb], [x0, y0, zb], [x0, y0, zt], [x0, y1, zt], ecol, 'earth')
}

/* --------------------------- people --------------------------- */
function addBox(cx, cy, z0, z1, sx, sy, color, yaw = 0) {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const pts = []
  for (const z of [z0, z1]) for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    pts.push([cx + (dx * sx / 2) * c - (dy * sy / 2) * s, cy + (dx * sx / 2) * s + (dy * sy / 2) * c, z])
  }
  addQuad(pts[0], pts[1], pts[2], pts[3], color, 'person')
  addQuad(pts[7], pts[6], pts[5], pts[4], color, 'person')
  addQuad(pts[0], pts[4], pts[5], pts[1], color, 'person')
  addQuad(pts[1], pts[5], pts[6], pts[2], color, 'person')
  addQuad(pts[2], pts[6], pts[7], pts[3], color, 'person')
  addQuad(pts[3], pts[7], pts[4], pts[0], color, 'person')
}
function addCylinder(cx, cy, z0, z1, r0, r1, color, seg = 8, kind = 'person') {
  const bot = [], top = []
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2
    bot.push([cx + Math.cos(a) * r0, cy + Math.sin(a) * r0, z0])
    top.push([cx + Math.cos(a) * r1, cy + Math.sin(a) * r1, z1])
  }
  for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; addQuad(bot[i], bot[j], top[j], top[i], color, kind) }
  for (let i = 1; i < seg - 1; i++) {
    addTri(bot[0], bot[i], bot[i + 1], color, kind)
    addTri(top[0], top[i], top[i + 1], color, kind)
  }
}
function addSphere(cx, cy, cz, rx, ry, rz, color, kind = 'person') {
  const rings = 6, seg = 10
  const p = (i, j) => {
    const phi = (i / rings) * Math.PI, th = (j / seg) * Math.PI * 2
    return [cx + Math.sin(phi) * Math.cos(th) * rx, cy + Math.sin(phi) * Math.sin(th) * ry, cz + Math.cos(phi) * rz]
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) addQuad(p(i, j), p(i, j + 1), p(i + 1, j + 1), p(i + 1, j), color, kind)
}

const peopleDefaults = view.people ?? []
const personPalette = ['#2b2f33', '#3a3f43', '#24282c', '#4a4f52', '#33383c', '#2f3438', '#41464a'].map(h => linColor(hex(h)))
for (let i = 0; i < peopleDefaults.length; i++) {
  if (FLAT_MODE) break
  const p = peopleDefaults[i]
  const h = p.height ?? 1.72
  const k = h / 1.72
  const z = (p.z ?? groundZ) + 0.02
  const col = DUSK_MODE ? linColor(hex('#15181b')) : personPalette[i % personPalette.length]
  const skin = DUSK_MODE ? linColor(hex('#4a3428')) : linColor(hex('#b98d70'))
  const legCol = DUSK_MODE ? linColor(hex('#0f1214')) : linColor(hex('#1e2124'))
  const { x, y } = p
  addCylinder(x - 0.09 * k, y, z, z + 0.84 * k, 0.075 * k, 0.065 * k, legCol, 6)
  addCylinder(x + 0.09 * k, y, z, z + 0.84 * k, 0.075 * k, 0.065 * k, legCol, 6)
  addCylinder(x, y, z + 0.82 * k, z + 1.42 * k, 0.16 * k, 0.20 * k, col, 8)
  addSphere(x, y, z + 1.40 * k, 0.22 * k, 0.13 * k, 0.10 * k, col)
  addCylinder(x - 0.245 * k, y, z + 0.78 * k, z + 1.38 * k, 0.05 * k, 0.055 * k, col, 6)
  addCylinder(x + 0.245 * k, y, z + 0.78 * k, z + 1.38 * k, 0.05 * k, 0.055 * k, col, 6)
  addCylinder(x, y, z + 1.42 * k, z + 1.52 * k, 0.045 * k, 0.045 * k, skin, 6)
  addSphere(x, y, z + 1.61 * k, 0.095 * k, 0.095 * k, 0.115 * k, skin)
}

/* ---------------------------- trees ---------------------------- */
for (const t of view.trees ?? []) {
  if (FLAT_MODE) break
  const { x, y } = t
  const z = t.z ?? groundZ
  const s = t.scale ?? 1
  addCylinder(x, y, z, z + 2.6 * s, 0.13 * s, 0.10 * s, linColor(hex(DUSK_MODE ? '#2a211b' : '#6e5b48')), 6, 'tree')
  const greens = (DUSK_MODE ? ['#223028', '#2b3a2f', '#1d2a23'] : ['#6d8a64', '#5f7d59', '#7b966e']).map(h => linColor(hex(h)))
  addSphere(x, y, z + 3.5 * s, 1.25 * s, 1.15 * s, 1.35 * s, greens[0], 'tree')
  addSphere(x + 0.7 * s, y + 0.25 * s, z + 4.2 * s, 0.95 * s, 0.9 * s, 1.0 * s, greens[1], 'tree')
  addSphere(x - 0.6 * s, y - 0.3 * s, z + 4.1 * s, 0.9 * s, 0.85 * s, 0.95 * s, greens[2], 'tree')
}

/* ------------------------- shadow map ------------------------- */
const SM = 2048
let shadowMap = null, smBasis = null
function buildShadowMap() {
  const up = Math.abs(sunDir[2]) > 0.96 ? [0, 1, 0] : [0, 0, 1]
  const right = V.norm(V.cross(sunDir, up))
  const up2 = V.norm(V.cross(right, sunDir))
  let minR = 1e9, maxR = -1e9, minU = 1e9, maxU = -1e9, minD = 1e9, maxD = -1e9
  const casters = tris.filter(t => t.kind !== 'ground' && t.kind !== 'earth')
  for (const t of casters) for (const p of [t.a, t.b, t.c]) {
    const r = V.dot(p, right), u = V.dot(p, up2), d = V.dot(p, sunDir)
    minR = Math.min(minR, r); maxR = Math.max(maxR, r)
    minU = Math.min(minU, u); maxU = Math.max(maxU, u)
    minD = Math.min(minD, d); maxD = Math.max(maxD, d)
  }
  const pad = 4
  const ext = Math.max(maxR - minR, maxU - minU) + pad * 2
  minR -= pad; minU -= pad
  smBasis = { right, up2, minR, minU, ext, minD }
  const buf = new Float32Array(SM * SM).fill(-1e9)
  for (const t of casters) {
    const pts = [t.a, t.b, t.c].map(p => [
      (V.dot(p, right) - minR) / ext * SM,
      (V.dot(p, up2) - minU) / ext * SM,
      V.dot(p, sunDir) - minD,
    ])
    rasterShadow(pts, buf)
  }
  shadowMap = buf
}
function rasterShadow(pts, buf) {
  const [a, b, c] = pts
  const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])))
  const maxX = Math.min(SM - 1, Math.ceil(Math.max(a[0], b[0], c[0])))
  const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])))
  const maxY = Math.min(SM - 1, Math.ceil(Math.max(a[1], b[1], c[1])))
  if (minX > maxX || minY > maxY) return
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  if (Math.abs(area) < 1e-9) return
  for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
    const px = x + 0.5, py = y + 0.5
    const w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area
    const w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area
    const w2 = 1 - w0 - w1
    if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue
    const d = w0 * a[2] + w1 * b[2] + w2 * c[2]
    const k = y * SM + x
    if (d > buf[k]) buf[k] = d
  }
}
function shadowAt(p) {
  if (!shadowMap) return 1
  const { right, up2, minR, minU, ext, minD } = smBasis
  const u = (V.dot(p, right) - minR) / ext * SM
  const v = (V.dot(p, up2) - minU) / ext * SM
  const d = V.dot(p, sunDir) - minD
  const ix = Math.floor(u), iy = Math.floor(v)
  let lit = 0, n = 0
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const x = ix + dx, y = iy + dy
    if (x < 0 || y < 0 || x >= SM || y >= SM) continue
    lit += (d + 0.12 < shadowMap[y * SM + x]) ? 0 : 1
    n++
  }
  return n ? lit / n : 1
}
if (!FLAT_MODE) buildShadowMap()

/* ------------------------- shading ------------------------- */
function shadeDusk(p, nIn, base, kind) {
  let n = nIn
  if (V.dot(n, cam.dir) > 0) n = [-n[0], -n[1], -n[2]]
  const nz = n[2]
  const sky = 0.35 + 0.65 * (nz * 0.5 + 0.5)
  const ndl = Math.max(V.dot(n, sunDir), 0)
  const sh = ndl > 0 ? shadowAt(V.add(p, V.mul(n, 0.14))) : 0
  const sun = ndl * sh * sunIntensity
  const amb = ambientIntensity
  let r = base[0] * (sun * sunColor[0] + amb * (0.42 * sky + 0.12))
  let g = base[1] * (sun * sunColor[1] + amb * (0.44 * sky + 0.13))
  let b = base[2] * (sun * sunColor[2] + amb * (0.55 * sky + 0.16))

  if (kind === 'building' || kind === 'context') {
    const h = Math.max(0, p[2] - groundZ)
    const ao = 0.48 + 0.52 * smooth(0, 9, h)
    r *= ao; g *= ao; b *= ao
  }

  // lit windows: a legible facade grid, only on vertical building faces
  if (kind === 'building' && Math.abs(nz) < 0.55) {
    const u = Math.abs(n[0]) > Math.abs(n[1]) ? p[1] : p[0]
    const v = p[2] - groundZ
    if (v > 2.4) {
      const cw = 2.8, ch = 3.4
      const iu = Math.floor(u / cw), iv = Math.floor(v / ch)
      const fu = u / cw - iu, fv = v / ch - iv
      const frame = fu < 0.10 || fu > 0.90 || fv < 0.14 || fv > 0.86
      if (frame) {
        r *= 0.52; g *= 0.54; b *= 0.60
      } else {
        const lit = hash2(iu * 1.73 + iv * 0.31, iv * 2.17 + iu * 0.53)
        if (lit > 0.60) {
          const warmth = 0.65 + 0.35 * hash2(iu * 0.7, iv * 1.1)
          r = r * 0.22 + 1.55 * warmth
          g = g * 0.20 + 0.92 * warmth
          b = b * 0.18 + 0.48 * warmth
        } else {
          r *= 0.26; g *= 0.29; b *= 0.37
        }
      }
    }
  }

  // the cultural beacon gets a fine vertical rhythm of warm fins
  if (kind === 'special' && Math.abs(nz) < 0.55 && p[2] > groundZ + 10) {
    const fin = 0.5 + 0.5 * Math.sin((p[0] + p[1]) * 4.2 + p[2] * 0.09)
    const l = 0.55 + 0.65 * fin
    r = r * 0.55 + 1.05 * l
    g = g * 0.45 + 0.62 * l
    b = b * 0.35 + 0.30 * l
  }

  if (kind === 'ground') {
    const gr = 0.94 + 0.06 * hash2(Math.floor(p[0] * 0.7), Math.floor(p[1] * 0.7))
    const dx = (p[0] - center[0]) / 85, dy = (p[1] - center[1]) / 85
    const fall = 1 - 0.16 * Math.min(1, dx * dx + dy * dy)
    r *= gr * fall; g *= gr * fall; b *= gr * fall
  }

  if (view.type === 'perspective') {
    const dist = V.len(V.sub(p, cam.eye))
    const fog = smooth(90, 360, dist) * 0.42
    r = r * (1 - fog) + skyHorizon[0] * 0.32 * fog
    g = g * (1 - fog) + skyHorizon[1] * 0.32 * fog
    b = b * (1 - fog) + skyHorizon[2] * 0.32 * fog
  }
  return [lut(r), lut(g), lut(b)]
}

function shadeAt(p, nIn, base, kind) {
  if (FLAT_MODE) {
    if (kind === 'ground') {
      const gr = 0.98 + 0.02 * hash2(Math.floor(p[0] * 0.6), Math.floor(p[1] * 0.6))
      return [base[0] * gr, base[1] * gr, base[2] * gr]
    }
    return base
  }
  if (DUSK_MODE) return shadeDusk(p, nIn, base, kind)
  let n = nIn
  if (V.dot(n, cam.dir) > 0) n = [-n[0], -n[1], -n[2]]
  const nz = n[2]
  const sky = 0.42 + 0.58 * (nz * 0.5 + 0.5)
  const ndl = Math.max(V.dot(n, sunDir), 0)
  const sh = ndl > 0 ? shadowAt(V.add(p, V.mul(n, 0.14))) : 0
  const sun = ndl * sh * sunIntensity
  const amb = ambientIntensity
  let r = base[0] * (sun * sunColor[0] + amb * (0.55 * sky + 0.17))
  let g = base[1] * (sun * sunColor[1] + amb * (0.55 * sky + 0.14))
  let b = base[2] * (sun * sunColor[2] + amb * (0.55 * sky + 0.11))
  const bounce = 1 - Math.max(nz, 0)
  r += base[0] * 0.10 * bounce; g += base[1] * 0.07 * bounce; b += base[2] * 0.04 * bounce
  if (kind === 'building') {
    // subtle floor bands + a cooler glass tone on the tall blocks
    if (Math.abs(nz) < 0.5) {
      const f = ((p[2] - groundZ) % 3.4 + 3.4) % 3.4
      const band = Math.min(f, 3.4 - f) < 0.09 ? 0.94 : 1
      const mull = 0.985 + 0.03 * hash2(Math.floor((p[0] + p[1]) / 2.4), Math.floor(p[2] / 3.4))
      r *= band * mull; g *= band * mull; b *= band * mull
    }
    if (p[2] > groundZ + 22) { r = r * 0.94 + 0.06 * r * 0.85; g = g * 0.95 + 0.05 * g * 0.9; b = b * 0.93 + 0.07 * b * 1.05 }
  }
  if (kind === 'special' && Math.abs(nz) < 0.5 && p[2] > groundZ + 10) {
    const s = 0.94 + 0.12 * (0.5 + 0.5 * Math.sin((p[0] + p[1]) * 2.6 + p[2] * 0.12))
    r *= s; g *= s; b *= s
  }
  if (kind === 'ground') {
    const gr = 0.95 + 0.05 * hash2(Math.floor(p[0] * 0.9), Math.floor(p[1] * 0.9))
    const dx = (p[0] - center[0]) / 90, dy = (p[1] - center[1]) / 90
    const fall = 1 - 0.05 * Math.min(1, dx * dx + dy * dy)
    r *= gr * fall; g *= gr * fall; b *= gr * fall
    if (Math.abs(((p[0] % 10) + 10) % 10 - 5) < 0.03 || Math.abs(((p[1] % 10) + 10) % 10 - 5) < 0.03) { r *= 0.965; g *= 0.965; b *= 0.965 }
  }
  return [lut(r), lut(g), lut(b)]
}
function shadeFlat(t) {
  const p = [(t.a[0] + t.b[0] + t.c[0]) / 3, (t.a[1] + t.b[1] + t.c[1]) / 3, (t.a[2] + t.b[2] + t.c[2]) / 3]
  return shadeAt(p, t.n, t.color, t.kind)
}

/* ------------------------- rasterizer ------------------------- */
const RW = W * SS, RH = H * SS
const colorBuf = new Float32Array(RW * RH * 3)
const zBuf = new Float32Array(RW * RH)
const idBuf = new Uint32Array(RW * RH)

// sky prefill
for (let y = 0; y < RH; y++) {
  const t = smooth(0, 1, clamp((RH * 0.55 - y) / (RH * 0.8), 0, 1))
  const c = [
    lut(skyHorizon[0] + (skyZenith[0] - skyHorizon[0]) * t),
    lut(skyHorizon[1] + (skyZenith[1] - skyHorizon[1]) * t),
    lut(skyHorizon[2] + (skyZenith[2] - skyHorizon[2]) * t),
  ]
  for (let x = 0; x < RW; x++) {
    const k = (y * RW + x) * 3
    let c0 = c[0], c1 = c[1], c2 = c[2]
    if (DUSK_MODE && view.type === 'perspective') {
      const vx = (x - CX) / pixelScale, vy = (CY - y) / pixelScale
      const ray = V.norm(V.add(V.mul(cam.right, vx), V.add(V.mul(cam.up2, vy), cam.dir)))
      const s = Math.max(V.dot(ray, sunDir), 0)
      const glow = Math.pow(s, 80) * 1.35 + Math.pow(s, 7) * 0.10
      c0 = Math.min(1, c0 + lut(sunColor[0] * glow))
      c1 = Math.min(1, c1 + lut(sunColor[1] * glow))
      c2 = Math.min(1, c2 + lut(sunColor[2] * glow))
    }
    colorBuf[k] = c0; colorBuf[k + 1] = c1; colorBuf[k + 2] = c2
  }
}
// elevation backdrop below the ground line
if (view.projection === 'elevation' && view.type !== 'perspective') {
  const gy = projectView(toView([center[0], center[1], groundZ]))[1]
  const earth = DUSK_MODE ? DC.earth : linColor(hex('#cfc7b8'))
  for (let y = Math.max(0, Math.ceil(gy)); y < RH; y++) {
    const t = smooth(0, 1, (y - gy) / (RH * 0.5))
    const c = [lut(earth[0] * (0.92 + 0.08 * t)), lut(earth[1] * (0.92 + 0.08 * t)), lut(earth[2] * (0.92 + 0.08 * t))]
    for (let x = 0; x < RW; x++) { const k = (y * RW + x) * 3; colorBuf[k] = c[0]; colorBuf[k + 1] = c[1]; colorBuf[k + 2] = c[2] }
  }
}

function drawTri(t) {
  let vs = [toView(t.a), toView(t.b), toView(t.c)]
  if (view.type === 'perspective') {
    const near = 0.18
    const inside = vs.map(v => v[2] >= near)
    if (!inside.some(Boolean)) return
    if (!inside.every(Boolean)) {
      const poly = []
      for (let i = 0; i < 3; i++) {
        const p = vs[i], q = vs[(i + 1) % 3]
        const pi = p[2] >= near, qi = q[2] >= near
        if (pi) poly.push(p)
        if (pi !== qi) { const tt = (near - p[2]) / (q[2] - p[2]); poly.push([p[0] + (q[0] - p[0]) * tt, p[1] + (q[1] - p[1]) * tt, near]) }
      }
      for (let i = 1; i + 1 < poly.length; i++) drawScreen(projectView(poly[0]), projectView(poly[i]), projectView(poly[i + 1]), t)
      return
    }
  }
  drawScreen(projectView(vs[0]), projectView(vs[1]), projectView(vs[2]), t)
}

function drawScreen(a, b, c, t) {
  if (!a || !b || !c) return
  const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])))
  const maxX = Math.min(RW - 1, Math.ceil(Math.max(a[0], b[0], c[0])))
  const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])))
  const maxY = Math.min(RH - 1, Math.ceil(Math.max(a[1], b[1], c[1])))
  if (minX > maxX || minY > maxY) return
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  if (Math.abs(area) < 1e-8) return
  const iza = 1 / a[2], izb = 1 / b[2], izc = 1 / c[2]
  const perPixel = t.kind === 'ground'
  const facade = !FLAT_MODE && !DUSK_MODE && (t.kind === 'building' || t.kind === 'context' || t.kind === 'special')
  const flat = perPixel ? null : shadeFlat(t)
  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5
      const w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area
      const w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area
      const w2 = 1 - w0 - w1
      if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue
      const iz = w0 * iza + w1 * izb + w2 * izc
      const k = y * RW + x
      if (iz <= zBuf[k]) continue
      zBuf[k] = iz
      idBuf[k] = t.id
      const o = k * 3
      if (perPixel) {
        const col = shadeAt(worldAt(px, py, 1 / iz), [0, 0, 1], t.color, 'ground')
        colorBuf[o] = col[0]; colorBuf[o + 1] = col[1]; colorBuf[o + 2] = col[2]
      } else if (facade) {
        const p = worldAt(px, py, 1 / iz)
        const h = Math.max(0, p[2] - groundZ)
        const ao = 0.72 + 0.28 * smooth(0, 16, h)
        const f = ((h % 3.4) + 3.4) % 3.4
        const band = Math.min(f, 3.4 - f) < 0.06 ? 0.98 : 1
        const u = Math.abs(t.n[0]) > Math.abs(t.n[1]) ? p[1] : p[0]
        const fu = ((u % 2.8) + 2.8) % 2.8
        const mull = Math.min(fu, 2.8 - fu) < 0.05 ? 0.978 : 1
        let m = ao * band * mull
        if (t.kind === 'special' && h > 10) m *= 0.95 + 0.08 * (0.5 + 0.5 * Math.sin((p[0] + p[1]) * 3.2 + p[2] * 0.05))
        colorBuf[o] = flat[0] * m; colorBuf[o + 1] = flat[1] * m; colorBuf[o + 2] = flat[2] * m
      } else {
        colorBuf[o] = flat[0]; colorBuf[o + 1] = flat[1]; colorBuf[o + 2] = flat[2]
      }
    }
  }
}

for (const t of tris) drawTri(t)

if (FLAT_MODE && view.projection === 'plan' && view.outlines !== false) drawPlanOutlines()

function drawPlanOutlines() {
  const col = [0.965, 0.945, 0.900]
  const blend = (x, y, a) => {
    if (x < 0 || y < 0 || x >= RW || y >= RH) return
    const k = (y * RW + x) * 3
    colorBuf[k] = colorBuf[k] * (1 - a) + col[0] * a
    colorBuf[k + 1] = colorBuf[k + 1] * (1 - a) + col[1] * a
    colorBuf[k + 2] = colorBuf[k + 2] * (1 - a) + col[2] * a
  }
  const line = (a, b, w = 1.2) => {
    if (!a || !b) return
    const n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])))
    if (n > 2500) return
    for (let i = 0; i <= n; i++) {
      const t = i / n
      const x = Math.round(a[0] + (b[0] - a[0]) * t), y = Math.round(a[1] + (b[1] - a[1]) * t)
      for (let dy = 0; dy < w; dy++) for (let dx = 0; dx < w; dx++) blend(x + dx, y + dy, 0.85)
    }
  }
  for (const s of solidsRaw) {
    const v = s.verts, idx = s.idx, zt = s.max[2]
    const edges = new Map()
    for (let k = 0; k < idx.length; k += 3) {
      const ia = idx[k], ib = idx[k + 1], ic = idx[k + 2]
      if (v[ia * 3 + 2] < zt - 0.12 || v[ib * 3 + 2] < zt - 0.12 || v[ic * 3 + 2] < zt - 0.12) continue
      const ids = [ia, ib, ic]
      for (let e = 0; e < 3; e++) {
        const p = ids[e], q = ids[(e + 1) % 3]
        const key = p < q ? `${p}-${q}` : `${q}-${p}`
        edges.set(key, (edges.get(key) || 0) + 1)
      }
    }
    for (const [key, count] of edges) {
      if (count !== 1) continue
      const [i, j] = key.split('-').map(Number)
      const a = project([v[i * 3], v[i * 3 + 1], zt + 0.03])
      const b = project([v[j * 3], v[j * 3 + 1], zt + 0.03])
      line(a, b, 1)
    }
  }
}

/* ------------------------- edge lines ------------------------- */
if (!FLAT_MODE && view.edges !== false) {
  const edge = new Uint8Array(RW * RH)
  for (let y = 1; y < RH - 1; y++) for (let x = 1; x < RW - 1; x++) {
    const k = y * RW + x
    const iz = zBuf[k]
    if (iz <= 0) continue
    const kr = k + 1, kd = k + RW
    if (idBuf[k] !== idBuf[kr] && Math.abs(iz - zBuf[kr]) > iz * 0.009) edge[k] = 1
    else if (idBuf[k] !== idBuf[kd] && Math.abs(iz - zBuf[kd]) > iz * 0.009) edge[k] = 1
  }
  for (let k = 0; k < RW * RH; k++) {
    if (!edge[k]) continue
    const o = k * 3
    colorBuf[o] *= 0.80; colorBuf[o + 1] *= 0.80; colorBuf[o + 2] *= 0.80
  }
}

/* ------------------------- ground lines (plan) ------------------------- */
if (view.projection === 'plan' && view.showBaseLines !== false) {
  const ccol = FLAT_MODE ? FLAT.baseLine : linColor(hex('#5a544c'))
  let drawn = 0
  const drawLine = (p, q) => {
    const a = projectView(toView([p[0], p[1], groundZ + 0.04]))
    const b = projectView(toView([q[0], q[1], groundZ + 0.04]))
    if (!a || !b) return
    const n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])))
    if (n > 3000) return
    for (let i = 0; i <= n; i++) {
      const tt = i / n
      const x = Math.round(a[0] + (b[0] - a[0]) * tt), y = Math.round(a[1] + (b[1] - a[1]) * tt)
      if (x < 0 || y < 0 || x >= RW || y >= RH) continue
      const k = y * RW + x
      if (1 / (a[2] + (b[2] - a[2]) * tt) < zBuf[k] - 1e-6) continue
      const o = k * 3
      colorBuf[o] = colorBuf[o] * 0.78 + ccol[0] * 0.22
      colorBuf[o + 1] = colorBuf[o + 1] * 0.78 + ccol[1] * 0.22
      colorBuf[o + 2] = colorBuf[o + 2] * 0.78 + ccol[2] * 0.22
    }
    drawn++
  }
  for (let i = 0; i < objs.count; i++) {
    const o = objs.get(i)
    const g = o.geometry()
    const li = o.attributes().layerIndex
    if (![2, 3, 6, 9].includes(li)) continue
    if (!g.constructor.name.endsWith('Curve')) continue
    const pts = []
    const dom = g.domain
    const t0 = dom?.[0] ?? 0, t1 = dom?.[1] ?? 1
    for (let k = 0; k <= 12; k++) {
      const p = g.pointAt(t0 + (t1 - t0) * k / 12)
      if (p && isFinite(p[0])) pts.push([p[0], p[1], p[2]])
    }
    for (let k = 0; k + 1 < pts.length; k++) drawLine(pts[k], pts[k + 1])
  }
  console.log('plan base curves drawn', drawn)
}

if (FLAT_MODE && view.projection === 'plan') drawPlanSymbols()

function blendPx(x, y, c, a) {
  if (x < 0 || y < 0 || x >= RW || y >= RH) return
  const k = (y * RW + x) * 3
  colorBuf[k] = colorBuf[k] * (1 - a) + c[0] * a
  colorBuf[k + 1] = colorBuf[k + 1] * (1 - a) + c[1] * a
  colorBuf[k + 2] = colorBuf[k + 2] * (1 - a) + c[2] * a
}
function fillEllipse(px, py, rx, ry, c, a = 1) {
  const x0 = Math.max(0, Math.floor(px - rx)), x1 = Math.min(RW - 1, Math.ceil(px + rx))
  const y0 = Math.max(0, Math.floor(py - ry)), y1 = Math.min(RH - 1, Math.ceil(py + ry))
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const dx = (x + 0.5 - px) / rx, dy = (y + 0.5 - py) / ry
    const d = dx * dx + dy * dy
    if (d <= 1) blendPx(x, y, c, a * (d > 0.86 ? 0.65 : 1))
  }
}
function drawPlanSymbols() {
  const s = pixelScale
  const shadow = [0.33, 0.32, 0.29]
  for (const t of view.trees ?? []) {
    const p = projectView(toView([t.x, t.y, groundZ + 0.02]))
    if (!p) continue
    const r = 1.35 * (t.scale ?? 1) * s
    fillEllipse(p[0] + 0.55 * s, p[1] - 0.45 * s, r * 1.05, r * 0.7, shadow, 0.18)
    fillEllipse(p[0], p[1], r, r, [0.25, 0.34, 0.24], 1)
    fillEllipse(p[0], p[1], r * 0.9, r * 0.9, [0.39, 0.51, 0.36], 1)
    fillEllipse(p[0] - r * 0.25, p[1] - r * 0.2, r * 0.42, r * 0.38, [0.46, 0.58, 0.41], 0.9)
  }
  for (const p0 of peopleDefaults) {
    const p = projectView(toView([p0.x, p0.y, (p0.z ?? groundZ) + 0.03]))
    if (!p) continue
    const k = (p0.height ?? 1.72) / 1.72
    fillEllipse(p[0] + 0.52 * s, p[1] - 0.40 * s, 0.38 * s, 0.25 * s, shadow, 0.20)
    fillEllipse(p[0], p[1], 0.36 * s * k, 0.235 * s * k, [0.16, 0.17, 0.16], 1)
    fillEllipse(p[0], p[1] - 0.05 * s, 0.16 * s * k, 0.16 * s * k, [0.12, 0.13, 0.12], 1)
  }
}
function writePNG(file, w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0
    rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3)
  }
  const idat = zlib.deflateSync(raw, { level: 8 })
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0 }
  const crc = buf => { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
  const chunk = (type, data) => {
    const b = Buffer.alloc(12 + data.length)
    b.writeUInt32BE(data.length, 0); b.write(type, 4, 'ascii'); data.copy(b, 8)
    b.writeUInt32BE(crc(Buffer.concat([Buffer.from(type, 'ascii'), data])), 8 + data.length)
    return b
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))])
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true })
  fs.writeFileSync(file, png)
}

const out = Buffer.alloc(W * H * 3)
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  let r = 0, g = 0, b = 0, n = 0
  for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
    const xx = Math.min(RW - 1, x * SS + sx), yy = Math.min(RH - 1, y * SS + sy)
    const k = (yy * RW + xx) * 3
    r += colorBuf[k]; g += colorBuf[k + 1]; b += colorBuf[k + 2]; n++
  }
  const k = (y * W + x) * 3
  const nx = x / W - 0.5, ny = y / H - 0.5
  const vig = 1 - 0.20 * (nx * nx * 1.5 + ny * ny)
  let rr = clamp(r / n * vig, 0, 1), gg = clamp(g / n * vig, 0, 1), bb = clamp(b / n * vig, 0, 1)
  const lum = 0.2126 * rr + 0.7152 * gg + 0.0722 * bb
  rr = clamp(lum + (rr - lum) * 1.07, 0, 1); gg = clamp(lum + (gg - lum) * 1.07, 0, 1); bb = clamp(lum + (bb - lum) * 1.07, 0, 1)
  out[k] = Math.round(rr * 255)
  out[k + 1] = Math.round(gg * 255)
  out[k + 2] = Math.round(bb * 255)
}
writePNG(outPath, W, H, out)

const anchors = (view.anchors ?? []).map(a => {
  const p = project([a.x, a.y, a.z])
  return { name: a.name, world: [a.x, a.y, a.z], screen: p ? [Math.round(p[0] / SS), Math.round(p[1] / SS)] : null }
})
const meta = {
  input, view: viewPath, output: outPath, width: W, height: H, supersample: SS,
  inputSha256: sha256(input), outputSha256: sha256(outPath), geometryHash,
  camera: { type: view.type ?? 'ortho', projection: view.type === 'perspective' ? 'perspective' : (view.projection ?? 'axo'), center, worldHeight: view.worldHeight ?? null, eye: cam.eye, target: view.target ?? null },
  sun: { azimuth: view.sun?.azimuth ?? 225, altitude: view.sun?.altitude ?? 38 },
  counts: { solids: solidsRaw.length, triangles: tris.length, people: peopleDefaults.length, trees: (view.trees ?? []).length },
  anchors,
  generatedAt: new Date().toISOString(),
}
fs.writeFileSync(outPath.replace(/\.png$/i, '.json'), JSON.stringify(meta, null, 2))
console.log(JSON.stringify(meta))
