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

import { mulberry32 } from './rng.js'

const KEY = 'hoop-pine-cones-v1'
export const MAX_CONES = 1000
export const MAX_MESSAGE = 280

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

export async function listCones() {
  ensure()
  await wait(latency())
  return { cones: db.cones.map(c => ({ ...c })), total: db.cones.length }
}

export async function addCone(input) {
  ensure()
  await wait(latency() + 300)
  const message = String(input.message || '').trim().slice(0, MAX_MESSAGE)
  const drawing = typeof input.drawing === 'string' && input.drawing.startsWith('data:image/') ? input.drawing : null
  if (!message && !drawing) throw new Error('Write a note or draw something first.')
  if (db.cones.length >= MAX_CONES) throw new Error('The tree is full of cones!')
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
  return { ...cone }
}

export function resetMock() { try { localStorage.removeItem(KEY) } catch {} db = null }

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
