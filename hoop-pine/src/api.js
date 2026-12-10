// The API the page talks to. Two backends with the same shape:
//
//   live  the Cloudflare Worker in ../server (built with VITE_API=live)
//   mock  in memory, mirrored to localStorage, with fake latency: the default,
//         and what the published preview runs on
//
//   listCones()        -> { cones, total, me }
//   addCone(input)     -> { cone, takeBack: { until }, me }
//   takeBack(id)       -> { me }
//   reportCone(id)     -> { ok }
//
// Cone = { id, x, y, z, nx, ny, nz, yaw, color, message, drawing, name,
//          createdAt, mine?, pending? }
//   drawing  a URL (or a data URL in the mock), or null
//   pending  your own cone, held back until it's been looked at
// me = { canPost, nextAt, mine: [ids] }: one cone per device per Brisbane day.

import { mulberry32 } from './rng.js'
import { turnstileToken } from './turnstile.js'

export const MODE = import.meta.env.VITE_API === 'live' ? 'live' : 'mock'
export const MAX_MESSAGE = 280
export const TAKE_BACK_MS = 10 * 60 * 1000

// Take-back codes for this device's recent cones.
const TB_KEY = 'hoop-pine-takeback-v1'
function loadTB() { try { return JSON.parse(localStorage.getItem(TB_KEY)) || {} } catch { return {} } }
function saveTB(m) { try { localStorage.setItem(TB_KEY, JSON.stringify(m)) } catch {} }
export function canTakeBack(id) {
  const t = loadTB()[id]
  return !!t && Date.parse(t.until) > Date.now()
}

// ---------------- live ----------------
// Where the API is: the same site by default, or the Cloudflare Worker's
// address when the page is hosted elsewhere (Vercel), set at build time.
export const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '')
export const apiUrl = path => (path && path.startsWith('/api/') ? API_BASE + path : path)

// This device's id: handed out by the server on the first visit, kept here,
// and sent with every call (one cone per device per day).
const DEV_KEY = 'hoop-pine-device-v1'
let deviceId = null
try { deviceId = localStorage.getItem(DEV_KEY) } catch {}

class ApiError extends Error { constructor(msg, me) { super(msg); this.me = me } }
async function call(path, opts = {}) {
  let r
  try {
    r = await fetch(API_BASE + path, { credentials: API_BASE ? 'omit' : 'same-origin', ...opts, headers: { 'content-type': 'application/json', ...(deviceId && { 'x-device': deviceId }), ...(opts.headers || {}) } })
  } catch { throw new ApiError("We couldn't reach the tree. Check your connection and try again.") }
  const body = await r.json().catch(() => ({}))
  if (body.device && !deviceId) { deviceId = body.device; try { localStorage.setItem(DEV_KEY, deviceId) } catch {} }
  if (!r.ok) throw new ApiError(body.error || 'That did not work. Please try again.', body.me)
  return body
}
const live = {
  async listCones() {
    const r = await call('/api/cones')
    const mine = new Set(r.me?.mine || [])
    for (const c of r.cones) { if (mine.has(c.id)) c.mine = true; c.drawing = apiUrl(c.drawing) }
    return r
  },
  async addCone(input) {
    const turnstile = await turnstileToken()
    const r = await call('/api/cones', { method: 'POST', body: JSON.stringify({ ...input, turnstile }) })
    r.cone.drawing = apiUrl(r.cone.drawing)
    const tb = loadTB(); tb[r.cone.id] = r.takeBack; saveTB(tb)
    return r
  },
  async takeBack(id) {
    const tb = loadTB()
    const r = await call('/api/cones/' + encodeURIComponent(id), { method: 'DELETE', body: JSON.stringify({ code: tb[id]?.code }) })
    delete tb[id]; saveTB(tb)
    return r
  },
  async reportCone(id) { return call('/api/cones/' + encodeURIComponent(id) + '/report', { method: 'POST', body: '{}' }) },
}

// ---------------- mock ----------------
// Mock API. Same shape a real backend would have:
//
//   GET  /cones            -> { cones: Cone[], total }
//   POST /cones  {Cone in} -> Cone
//
// Cone = { id, x, y, z, nx, ny, nz, yaw, color, message, drawing, name, createdAt }
//   x..nz   where on the tree, and the surface's facing (world units)
//   drawing a small WebP/PNG data URL, or null
//
// Here it lives in memory, mirrored to localStorage so your own cones survive
// a reload, with a little fake network latency so loading states are real.

const KEY = 'hoop-pine-cones-v1'
export const MAX_CONES = 3000

const wait = ms => new Promise(r => setTimeout(r, ms))
const latency = () => 250 + Math.random() * 450

let db = null
let seeder = null

function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) return JSON.parse(raw) } catch {}
  return null
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)) } catch { /* full or blocked: memory only */ }
}

// The "server" fills itself with sample cones the first time it runs.
export function configureSeed(fn) { seeder = fn }

function ensure() {
  if (db) return
  const params = new URLSearchParams(location.search)
  const want = Math.min(MAX_CONES, Number(params.get('seed') ?? 140))
  const stored = params.has('seed') ? null : load()
  db = stored && stored.v === 1 ? stored : { v: 1, cones: seeder ? seeder(want) : [] }
  save()
}

async function mockList() {
  ensure()
  await wait(latency())
  return { cones: db.cones.map(c => ({ ...c })), total: db.cones.length, me: mockMe() }
}

async function mockAdd(input) {
  ensure()
  await wait(latency() + 300)
  const message = String(input.message || '').trim().slice(0, MAX_MESSAGE)
  const drawing = typeof input.drawing === 'string' && input.drawing.startsWith('data:image/') ? input.drawing : null
  if (!message && !drawing) throw new Error('Write a note or draw something first.')
  if (db.cones.length >= MAX_CONES) throw new Error('The tree is full of cones!')
  if (!mockMe().canPost) throw new ApiError("You've already added today's cone. You can add another tomorrow.", mockMe())
  const cone = {
    id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    x: +input.x, y: +input.y, z: +input.z,
    nx: +input.nx, ny: +input.ny, nz: +input.nz,
    yaw: +input.yaw || 0,
    color: input.color || 'orange',
    message,
    drawing,
    name: String(input.name || '').trim().slice(0, 40),
    createdAt: new Date().toISOString(),
    mine: true,
  }
  db.cones.push(cone)
  save()
  const takeBack = { code: 'mock', until: new Date(Date.now() + TAKE_BACK_MS).toISOString() }
  const tb = loadTB(); tb[cone.id] = takeBack; saveTB(tb)
  return { cone: { ...cone }, takeBack, me: mockMe() }
}

function brisbaneDay() { return new Date(Date.now() + 10 * 3600e3).toISOString().slice(0, 10) }
// The mock keeps the one-a-day rule too (add #unlimited to the address to skip it while testing).
function mockMe() {
  const today = brisbaneDay()
  const unlimited = /unlimited/.test(location.hash)
  const todays = db.cones.filter(c => c.mine && new Date(Date.parse(c.createdAt) + 10 * 3600e3).toISOString().slice(0, 10) === today)
  const d = new Date(Date.now() + 10 * 3600e3)
  const nextAt = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - 10 * 3600e3).toISOString()
  const canPost = unlimited || todays.length === 0
  return { canPost, nextAt: canPost ? null : nextAt, mine: db.cones.filter(c => c.mine).map(c => c.id) }
}
async function mockTakeBack(id) {
  ensure(); await wait(latency())
  db.cones = db.cones.filter(c => c.id !== id); save()
  const tb = loadTB(); delete tb[id]; saveTB(tb)
  return { ok: true, me: mockMe() }
}
async function mockReport() { await wait(latency()); return { ok: true } }

export function resetMock() { try { localStorage.removeItem(KEY) } catch {} db = null }


const impl = MODE === 'live' ? live : { listCones: mockList, addCone: mockAdd, takeBack: mockTakeBack, reportCone: mockReport }
export const listCones = (...a) => impl.listCones(...a)
export const addCone = (...a) => impl.addCone(...a)
export const takeBack = (...a) => impl.takeBack(...a)
export const reportCone = (...a) => impl.reportCone(...a)

// ---- sample data -------------------------------------------------------

const NOTES = [
  'Thank you for all the shade.',
  'You were the tallest thing on our street. Still are, in my head.',
  'I proposed under you in 2009. She said yes!',
  'Best climbing tree. Sorry about the broken branch, that was me.',
  'Goodbye old friend.',
  'The cockatoos miss you.',
  'Every Christmas we put lights on your lowest branches.',
  'You made our house easy to find. "The one with the big pine."',
  'Rest easy, big girl.',
  'Our kids learned to count your hoops.',
  'Picnics under you every summer.',
  'You were here before all of us.',
  'Coned with love.',
  'Hoop hoop hooray!',
  'I used to read under you after school.',
  'The magpies had a nest up top every spring.',
  'Not the same without you.',
  'Thank you for the pine cones (the real ones).',
  'Wish they could have saved you.',
  'Standing tall, forever.',
  'For the tree that held the swing.',
  'Our dog thought you were hers.',
  'We waved at you every morning on the way to school.',
  'A cone for a legend.',
  'You looked after us. Now we remember you.',
  'Plant another one!',
  'Big love from number 14.',
  'I will miss your shadow on my bedroom wall.',
  'Sunset was always better behind you.',
  'One cone for every year we lived here.',
]
const NAMES = ['Nan', 'Pete', 'The Nguyens', 'Maddie, 7', 'Grandpa Joe', 'Aunty Sue', 'Lou', 'Kai', 'Sam & Jess', 'Mrs Patel',
  'Dev', 'Bea', 'The kids at 22', 'Rosie', 'Uncle Bill', 'Tash', '', '', '', 'Ollie', 'Mei', 'Fatima', 'Jack (age 9)', 'Coral', 'Harrison']
const COLORS = ['orange', 'orange', 'orange', 'orange', 'pink', 'sun', 'mint', 'sky', 'grape']

// A few doodles, drawn as SVG paths and turned into data URLs.
const DOODLES = [
  '<path d="M60 150 Q60 90 100 60 Q140 90 140 150 Z" fill="#3aa564"/><rect x="92" y="150" width="16" height="30" fill="#8a5a3c"/>',
  '<path d="M100 160 C40 110 50 50 100 85 C150 50 160 110 100 160 Z" fill="#ff4f9a"/>',
  '<circle cx="100" cy="100" r="40" fill="#ffc21a"/><g stroke="#ffc21a" stroke-width="8" stroke-linecap="round"><path d="M100 30v-15M100 185v-15M30 100H15M185 100h-15M52 52 41 41M148 148l11 11M148 52l11-11M52 148l-11 11"/></g>',
  '<path d="M70 175 L100 40 L130 175 Z" fill="#ff6a13"/><rect x="55" y="172" width="90" height="12" fill="#ff6a13"/><path d="M85 110h30M79 140h42" stroke="#fff" stroke-width="10"/>',
  '<path d="M40 120 q30 -50 60 0 q30 50 60 0" fill="none" stroke="#3a9dff" stroke-width="10" stroke-linecap="round"/><circle cx="70" cy="70" r="10" fill="#2b2340"/><circle cx="130" cy="70" r="10" fill="#2b2340"/>',
]
const doodleUrl = body => 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#fffaf0"/>${body}</svg>`)

export function sampleCones(anchors, n, seed = 42) {
  const rand = mulberry32(seed)
  const pool = anchors.slice()
  const out = []
  const now = Date.now()
  for (let i = 0; i < n && pool.length; i++) {
    const a = pool.splice(Math.floor(rand() * pool.length), 1)[0]
    if (pool.length === 0) pool.push(...anchors.map(b => ({ p: b.p.clone().add({ x: (rand() - .5) * .5, y: 0, z: (rand() - .5) * .5 }), n: b.n })))
    const doodle = rand() < 0.14
    out.push({
      id: 's' + i,
      x: a.p.x, y: a.p.y, z: a.p.z, nx: a.n.x, ny: a.n.y, nz: a.n.z,
      yaw: rand() * Math.PI * 2,
      color: COLORS[Math.floor(rand() * COLORS.length)],
      message: doodle && rand() < 0.5 ? '' : NOTES[Math.floor(rand() * NOTES.length)],
      drawing: doodle ? doodleUrl(DOODLES[Math.floor(rand() * DOODLES.length)]) : null,
      name: NAMES[Math.floor(rand() * NAMES.length)],
      createdAt: new Date(now - rand() * 1000 * 60 * 60 * 24 * 20).toISOString(),
    })
  }
  return out
}
