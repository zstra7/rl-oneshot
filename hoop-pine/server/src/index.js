// The hoop pine's server: one Cloudflare Worker that serves the page and a
// small API.
//
//   GET    /api/cones              the tree (cached ~20 s) + what this device may do today
//   POST   /api/cones              add a cone (one per device per Brisbane day)
//   DELETE /api/cones/:id          take your own cone back, within 10 minutes
//   POST   /api/cones/:id/report   report a note; three people hide it
//   GET    /api/drawings/:key      a drawing (PNG, cached for good)
//   GET    /api/config             the Turnstile site key
//   /admin, /api/admin/*           your private page (ADMIN_TOKEN)

import { hasBadWords, textVerdict, drawingVerdict } from './moderate.js'
import { ADMIN_HTML } from './admin.js'
import { SITE } from './site.gen.js'
import { LIMITS, spend, used, paused, setPaused, today } from './budget.js'

const COLORS = new Set(['orange', 'pink', 'sun', 'mint', 'sky', 'grape'])
const MAX_MESSAGE = 280, MAX_NAME = 40, MAX_DRAWING = 150_000
const PER_DEVICE = 1, PER_IP = 5           // per Brisbane day
const TAKE_BACK_MS = 10 * 60 * 1000
const HIDE_AT_REPORTS = 3
const LIST_TTL = 20
const BRISBANE = 10 * 3600 * 1000          // UTC+10, no daylight saving

// ---------- small helpers ----------
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
})
const fail = (status, error, extra = {}) => json({ error, ...extra }, status)

function brisbaneDay(now = Date.now()) { return new Date(now + BRISBANE).toISOString().slice(0, 10) }
function nextBrisbaneMidnight(now = Date.now()) {
  const d = new Date(now + BRISBANE)
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) - BRISBANE).toISOString()
}
async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
}
const randomId = (bytes = 16) => [...crypto.getRandomValues(new Uint8Array(bytes))].map(b => b.toString(16).padStart(2, '0')).join('')
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f​-‏‪-‮⁦-⁩]/g, '').trim().slice(0, max)

// The device id comes in an x-device header (the page keeps it in
// localStorage), so it works when the page is on another site (Vercel): Safari
// blocks cookies between sites. A cookie still works on the same site.
function deviceOf(req) {
  const h = req.headers.get('x-device')
  if (h && /^[a-f0-9]{32}$/.test(h)) return h
  const m = /(?:^|;\s*)hp_dev=([a-f0-9]{32})/.exec(req.headers.get('cookie') || '')
  return m ? m[1] : null
}
const allowedOrigins = env => (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean)
function cors(res, origin) {
  const r = new Response(res.body, res)
  r.headers.set('access-control-allow-origin', origin)
  r.headers.set('vary', 'origin')
  r.headers.set('access-control-allow-headers', 'content-type, x-device')
  r.headers.set('access-control-allow-methods', 'GET, POST, DELETE, OPTIONS')
  r.headers.set('access-control-max-age', '86400')
  return r
}
function deviceCookie(id) {
  return `hp_dev=${id}; Path=/; Max-Age=${60 * 60 * 24 * 730}; HttpOnly; Secure; SameSite=Lax`
}
async function ipHash(req, env, day) {
  const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || 'local'
  return sha256(`${ip}|${day}|${env.IP_SALT || 'dev-salt'}`)
}
function sameText(a, b) { // constant time
  if (!a || !b || a.length !== b.length) return false
  let x = 0
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return x === 0
}

const publicCone = r => ({
  id: r.id, x: r.x, y: r.y, z: r.z, nx: r.nx, ny: r.ny, nz: r.nz, yaw: r.yaw,
  color: r.color, message: r.message, name: r.name,
  drawing: r.drawing_key ? `/api/drawings/${r.drawing_key}` : null,
  createdAt: r.created_at,
})

async function quota(env, device, ip, day) {
  const r = await env.DB.prepare(
    'SELECT (SELECT COUNT(*) FROM cones WHERE day = ?1 AND device = ?2) AS d, (SELECT COUNT(*) FROM cones WHERE day = ?1 AND ip_hash = ?3) AS i',
  ).bind(day, device || '-', ip).first()
  const canPost = r.d < PER_DEVICE && r.i < PER_IP
  return { canPost, nextAt: canPost ? null : nextBrisbaneMidnight(), reason: r.d >= PER_DEVICE ? 'device' : r.i >= PER_IP ? 'network' : null }
}

const LIST_KEY = 'https://hoop-pine.cache/api/cones-v1'
async function bustList() { try { await caches.default.delete(LIST_KEY) } catch {} }

// ---------- routes ----------
async function listCones(req, env, device) {
  let publicList
  const cached = await caches.default.match(LIST_KEY).catch(() => null)
  if (cached) publicList = await cached.json()
  else {
    const { results } = await env.DB.prepare('SELECT * FROM cones WHERE hidden = 0 ORDER BY created_at').all()
    publicList = results.map(publicCone)
    await caches.default.put(LIST_KEY, new Response(JSON.stringify(publicList), {
      headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${LIST_TTL}` },
    })).catch(() => {})
  }
  const day = brisbaneDay()
  let mine = [], ownHidden = []
  if (device) {
    const { results } = await env.DB.prepare('SELECT * FROM cones WHERE device = ? ORDER BY created_at').bind(device).all()
    mine = results.map(r => r.id)
    ownHidden = results.filter(r => r.hidden).map(r => ({ ...publicCone(r), pending: true }))
  }
  const me = await quota(env, device, await ipHash(req, env, day), day)
  const cones = ownHidden.length ? publicList.concat(ownHidden) : publicList
  return json({ cones, total: cones.length, me: { ...me, mine } })
}

async function verifyTurnstile(env, token, req) {
  if (env.DEV_SKIP_TURNSTILE === '1') return true
  if (!env.TURNSTILE_SECRET || !token) return false
  const form = new FormData()
  form.append('secret', env.TURNSTILE_SECRET)
  form.append('response', token)
  const ip = req.headers.get('cf-connecting-ip'); if (ip) form.append('remoteip', ip)
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form })
    return (await r.json()).success === true
  } catch { return false }
}

function decodeDrawing(dataUrl) {
  if (typeof dataUrl !== 'string') return null
  const m = /^data:image\/(png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl)
  if (!m) return { error: 'That drawing could not be read.' }
  const bin = atob(m[2])
  if (bin.length > MAX_DRAWING) return { error: 'That drawing is too big.' }
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  const png = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
  const webp = bin.slice(0, 4) === 'RIFF' && bin.slice(8, 12) === 'WEBP'
  if (!png && !webp) return { error: 'That drawing could not be read.' }
  return { bytes, b64: m[2], type: png ? 'image/png' : 'image/webp', ext: png ? 'png' : 'webp' }
}

async function addCone(req, env, device) {
  if (!device) return fail(400, 'Please reload the page and try again.')
  if (Number(req.headers.get('content-length') || 0) > 260_000) return fail(413, 'That is too big to send.')
  let b
  try { b = await req.json() } catch { return fail(400, 'Something went wrong sending that.') }

  const nums = ['x', 'y', 'z', 'nx', 'ny', 'nz', 'yaw'].map(k => Number(b[k]))
  if (nums.some(n => !Number.isFinite(n))) return fail(400, 'That spot on the tree did not come through.')
  const [x, y, z, nx, ny, nz, yaw] = nums
  if (Math.hypot(x, z) > 14 || y < -1 || y > 25) return fail(400, 'That spot is not on the tree.')
  const color = COLORS.has(b.color) ? b.color : 'orange'
  const message = clean(b.message, MAX_MESSAGE)
  const name = clean(b.name, MAX_NAME)
  const drawing = b.drawing ? decodeDrawing(b.drawing) : null
  if (drawing?.error) return fail(400, drawing.error)
  if (!message && !drawing) return fail(400, 'Write a note or draw something first.')

  if (await paused(env)) return fail(503, 'The tree is resting for a little while. Please come back later.')
  const counts = await env.DB.prepare('SELECT COUNT(*) AS cones, SUM(drawing_key IS NOT NULL) AS drawings FROM cones').first()
  if (counts.cones >= LIMITS.MAX_CONES) return fail(503, 'The tree is full of cones! Thank you for coming.')
  if (drawing && (counts.drawings || 0) >= LIMITS.MAX_DRAWINGS) return fail(503, 'The tree has all the drawings it can hold. A note would be lovely instead.')
  if (await used(env, 'posts') >= LIMITS.POSTS_PER_DAY) return fail(503, "The tree has had a very big day. Please come back tomorrow.")

  const day = brisbaneDay()
  const ip = await ipHash(req, env, day)
  const q = await quota(env, device, ip, day)
  if (!q.canPost) {
    return fail(429, q.reason === 'device'
      ? "You've already added today's cone. You can add another tomorrow."
      : 'Lots of cones have come from this connection today. Try again tomorrow.', { me: q })
  }
  if (!(await verifyTurnstile(env, b.turnstile, req))) return fail(403, "We couldn't check you're a person. Please try again.")

  // Moderation: refuse unkind words outright; hold a doubtful drawing back.
  if (hasBadWords(message) || hasBadWords(name)) return fail(422, "Let's keep it kind. Try some different words?")
  const words = [name && `From ${name}.`, message].filter(Boolean).join(' ')
  if (words && await spend(env, 'ai_text', LIMITS.TEXT_CHECKS)) {
    const tv = await textVerdict(env, words)
    if (!tv.ok) return fail(422, "Let's keep it kind. Try some different words?")
  }
  let hidden = 0, hiddenReason = null
  if (drawing) {
    if (await spend(env, 'ai_drawing', LIMITS.DRAWING_CHECKS)) {
      const dv = await drawingVerdict(env, drawing.b64)
      if (!dv.ok) { hidden = 1; hiddenReason = 'drawing check' }
    } else { hidden = 1; hiddenReason = 'waiting for you (daily drawing checks used up)' }
  }
  await spend(env, 'posts', Infinity)

  const id = 'c' + Date.now().toString(36) + randomId(4)
  let drawingKey = null
  if (drawing) {
    drawingKey = `${id}.${drawing.ext}`
    await env.DRAWINGS.put(drawingKey, drawing.bytes, { httpMetadata: { contentType: drawing.type } })
  }
  const code = randomId(16)
  const createdAt = new Date().toISOString()
  await env.DB.prepare(`INSERT INTO cones (id,x,y,z,nx,ny,nz,yaw,color,message,name,drawing_key,created_at,day,device,ip_hash,delete_hash,hidden,hidden_reason)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(id, x, y, z, nx, ny, nz, yaw, color, message, name, drawingKey, createdAt, day, device, ip, await sha256(code), hidden, hiddenReason).run()
  await bustList()
  const row = { id, x, y, z, nx, ny, nz, yaw, color, message, name, drawing_key: drawingKey, created_at: createdAt }
  return json({
    cone: { ...publicCone(row), mine: true, pending: !!hidden },
    takeBack: { code, until: new Date(Date.now() + TAKE_BACK_MS).toISOString() },
    me: await quota(env, device, ip, day),
  }, 201)
}

async function takeBack(req, env, device, id) {
  let b = {}
  try { b = await req.json() } catch {}
  const row = await env.DB.prepare('SELECT * FROM cones WHERE id = ?').bind(id).first()
  if (!row) return fail(404, 'That cone has already gone.')
  if (row.device !== device || !b.code || !sameText(await sha256(String(b.code)), row.delete_hash)) return fail(403, "That isn't your cone to take back.")
  if (Date.now() - Date.parse(row.created_at) > TAKE_BACK_MS) return fail(403, 'It has been on the tree a while now, so it stays.')
  await env.DB.prepare('DELETE FROM cones WHERE id = ?').bind(id).run()
  await env.DB.prepare('DELETE FROM reports WHERE cone_id = ?').bind(id).run()
  if (row.drawing_key) await forgetDrawing(req, env, row.drawing_key)
  await bustList()
  const day = brisbaneDay()
  return json({ ok: true, me: await quota(env, device, await ipHash(req, env, day), day) })
}

async function report(req, env, device, id) {
  if (!device) return fail(400, 'Please reload the page and try again.')
  const day = brisbaneDay()
  const ip = await ipHash(req, env, day)
  const today = await env.DB.prepare("SELECT COUNT(*) AS n FROM reports WHERE device = ? AND created_at >= ?").bind(device, new Date(Date.now() - 86400e3).toISOString()).first()
  if (today.n >= 20) return json({ ok: true }) // quietly ignore a report spree
  if (!(await spend(env, 'reports', LIMITS.REPORTS_PER_DAY))) return json({ ok: true })
  const r = await env.DB.prepare('INSERT OR IGNORE INTO reports (cone_id, device, ip_hash, created_at) VALUES (?,?,?,?)')
    .bind(id, device, ip, new Date().toISOString()).run()
  if (r.meta.changes) {
    const c = await env.DB.prepare('SELECT COUNT(*) AS n, COUNT(DISTINCT ip_hash) AS ips FROM reports WHERE cone_id = ?').bind(id).first()
    await env.DB.prepare('UPDATE cones SET reports = ? WHERE id = ?').bind(c.n, id).run()
    if (c.n >= HIDE_AT_REPORTS && c.ips >= 2) {
      await env.DB.prepare("UPDATE cones SET hidden = 1, hidden_reason = 'reports' WHERE id = ? AND hidden = 0").bind(id).run()
      await bustList()
    }
  }
  return json({ ok: true })
}

async function forgetDrawing(req, env, key) {
  await env.DRAWINGS.delete(key)
  await caches.default.delete(new Request(new URL(req.url).origin + '/api/drawings/' + key)).catch(() => {})
}

async function drawingFile(req, env, key, ctx) {
  if (!/^c[a-z0-9]{8,20}\.(png|webp)$/.test(key)) return new Response('Not found', { status: 404 })
  // Served from Cloudflare's edge cache, so asking for a drawing over and
  // over doesn't read R2 over and over.
  const cacheKey = new Request(new URL(req.url).origin + '/api/drawings/' + key)
  const hit = await caches.default.match(cacheKey).catch(() => null)
  if (hit) return hit
  // R2 is the one paid service here (reads are billed past 10M a month), so a
  // drawing is only fetched from it if the database says it exists. Made-up
  // names cost a free D1 read, never an R2 one.
  const known = await env.DB.prepare('SELECT 1 FROM cones WHERE drawing_key = ?').bind(key).first()
  if (!known) return new Response('Not found', { status: 404, headers: { 'cache-control': 'public, max-age=300' } })
  const obj = await env.DRAWINGS.get(key)
  if (!obj) return new Response('Not found', { status: 404, headers: { 'cache-control': 'public, max-age=300' } })
  const res = new Response(obj.body, { headers: { 'content-type': obj.httpMetadata?.contentType || 'image/png', 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } })
  ctx.waitUntil(caches.default.put(cacheKey, res.clone()).catch(() => {}))
  return res
}

// ---------- admin ----------
function isAdmin(req, env) {
  const m = /^Bearer (.+)$/.exec(req.headers.get('authorization') || '')
  return !!env.ADMIN_TOKEN && !!m && sameText(m[1], env.ADMIN_TOKEN)
}
async function admin(req, env, url, path) {
  if (!isAdmin(req, env)) return fail(401, 'Not allowed.')
  if (path === '/api/admin/cones' && req.method === 'GET') {
    const view = url.searchParams.get('view')
    const where = view === 'hidden' ? 'hidden = 1' : view === 'reported' ? 'reports > 0' : '1 = 1'
    const { results } = await env.DB.prepare(`SELECT * FROM cones WHERE ${where} ORDER BY created_at DESC LIMIT 200`).all()
    return json({ cones: results.map(r => ({ ...publicCone(r), hidden: !!r.hidden, hiddenReason: r.hidden_reason, reports: r.reports })) })
  }
  if (path === '/api/admin/today' && req.method === 'GET') return json(await today(env))
  if (path === '/api/admin/pause' && req.method === 'POST') {
    const b = await req.json().catch(() => ({}))
    await setPaused(env, !!b.paused)
    return json(await today(env))
  }
  // Try the moderation on some words or a drawing without posting anything.
  if (path === '/api/admin/check' && req.method === 'POST') {
    const b = await req.json().catch(() => ({}))
    const text = clean(b.text, MAX_MESSAGE)
    const out = { words: text ? (hasBadWords(text) ? 'refused' : 'ok') : null }
    if (text && await spend(env, 'ai_text', LIMITS.TEXT_CHECKS)) out.guard = await textVerdict(env, text)
    if (b.drawing && !(await spend(env, 'ai_drawing', LIMITS.DRAWING_CHECKS))) out.drawing = { error: 'daily drawing checks used up' }
    else if (b.drawing) { const d = decodeDrawing(b.drawing); out.drawing = d?.error ? d : await drawingVerdict(env, d.b64, b.model || undefined) }
    return json(out)
  }
  const m = /^\/api\/admin\/cones\/([\w-]+)$/.exec(path)
  if (m && req.method === 'POST') {
    const b = await req.json().catch(() => ({}))
    await env.DB.prepare('UPDATE cones SET hidden = ?, hidden_reason = ? WHERE id = ?').bind(b.hidden ? 1 : 0, b.hidden ? 'by you' : null, m[1]).run()
    await bustList()
    return json({ ok: true })
  }
  if (m && req.method === 'DELETE') {
    const row = await env.DB.prepare('SELECT drawing_key FROM cones WHERE id = ?').bind(m[1]).first()
    await env.DB.prepare('DELETE FROM cones WHERE id = ?').bind(m[1]).run()
    await env.DB.prepare('DELETE FROM reports WHERE cone_id = ?').bind(m[1]).run()
    if (row?.drawing_key) await forgetDrawing(req, env, row.drawing_key)
    await bustList()
    return json({ ok: true })
  }
  return fail(404, 'Not found.')
}

function serveSite(path) {
  const f = SITE[path === '/' ? '/index.html' : path]
  if (!f) return new Response('Not found', { status: 404 })
  const hashed = path.startsWith('/assets/')
  return new Response(f.body, { headers: {
    'content-type': f.type,
    'cache-control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
    'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin',
  } })
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url)
    const path = url.pathname
    if (!path.startsWith('/api/') && path !== '/admin' && env.SITE_URL) return Response.redirect(env.SITE_URL, 302)
    if (path === '/admin') return new Response(ADMIN_HTML, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } })
    if (!path.startsWith('/api/')) return serveSite(path)

    // Each address may make so many API calls a minute (the page itself makes
    // two or three per visit).
    if (env.LIMITER) {
      const ip = req.headers.get('cf-connecting-ip') || 'local'
      // Cloudflare counts these roughly, per data centre: measured live, a
      // burst gets through ~150 before it bites. The daily caps are the real
      // spending limit; this just slows a flood.
      const { success } = await env.LIMITER.limit({ key: ip }).catch(() => ({ success: true }))
      if (!success) return fail(429, 'Slow down a little, then try again.')
    }

    // Every visitor's device gets a random id, kept in a cookie.
    let device = deviceOf(req)
    const fresh = !device
    if (fresh) device = randomId(16)

    // Only this site's own pages (and the ones in ALLOWED_ORIGINS) may write.
    const origin = req.headers.get('origin')
    const crossOk = origin && origin !== url.origin && allowedOrigins(env).includes(origin)
    if (req.method === 'OPTIONS') return crossOk && !path.startsWith('/api/admin/') ? cors(new Response(null, { status: 204 }), origin) : new Response(null, { status: 403 })
    if (req.method !== 'GET' && !path.startsWith('/api/admin/') && origin && origin !== url.origin && !crossOk) return fail(403, 'Not allowed.')

    let res
    try {
      if (path === '/api/config') res = json({ turnstileSiteKey: env.TURNSTILE_SITE_KEY || null })
      else if (path === '/api/cones' && req.method === 'GET') res = await listCones(req, env, fresh ? null : device)
      else if (path === '/api/cones' && req.method === 'POST') res = await addCone(req, env, fresh ? null : device)
      else if (path.startsWith('/api/drawings/')) return drawingFile(req, env, path.slice('/api/drawings/'.length), ctx)
      else if (path.startsWith('/api/admin/')) res = await admin(req, env, url, path)
      else {
        const m = /^\/api\/cones\/([\w-]+)(\/report)?$/.exec(path)
        if (m && m[2] && req.method === 'POST') res = await report(req, env, fresh ? null : device, m[1])
        else if (m && !m[2] && req.method === 'DELETE') res = await takeBack(req, env, fresh ? null : device, m[1])
        else res = fail(404, 'Not found.')
      }
    } catch (e) {
      console.error(e)
      res = fail(500, 'Something went wrong on our side. Please try again.')
    }
    if (fresh && path === '/api/cones' && req.method === 'GET') {
      // Hand a new visitor their device id, for the page to keep.
      const body = await res.json()
      res = json({ ...body, device }, res.status)
      res.headers.append('set-cookie', deviceCookie(device))
    }
    return crossOk ? cors(res, origin) : res
  },
}
