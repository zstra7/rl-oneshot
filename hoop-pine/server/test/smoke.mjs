// Runs every rule against a local server: npm run dev, then npm run smoke.
// Needs a fresh local database (rm -rf .wrangler && npm run migrate:local).
import assert from 'node:assert/strict'
const BASE = process.env.BASE || 'http://127.0.0.1:8787'
const ADMIN = process.env.ADMIN_TOKEN || 'test-admin'

function device(ip) {
  let cookie = ''
  return async (path, opts = {}) => {
    const r = await fetch(BASE + path, { ...opts, headers: { 'content-type': 'application/json', ...(cookie && { cookie }), ...(ip && { 'cf-connecting-ip': ip }), ...(opts.headers || {}) } })
    const set = r.headers.get('set-cookie'); if (set) cookie = set.split(';')[0]
    const body = r.headers.get('content-type')?.includes('json') ? await r.json() : null
    return { status: r.status, body, r }
  }
}
const spot = { x: 1.2, y: 9.5, z: -0.8, nx: 0, ny: 1, nz: 0, yaw: 0.4 }
// a 2x2 PNG
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR42mP8z8Dwn4GBgYGJgYEBAA8ZAQHbB7lfAAAAAElFTkSuQmCC'
let n = 0
const ok = (label) => console.log(`  ✓ ${++n}. ${label}`)

const A = device('10.0.0.1'), B = device('10.0.0.2'), C = device('10.0.0.3'), D = device('10.0.0.4'), E = device('10.0.0.3')

let r = await A('/api/cones')
assert.equal(r.status, 200); assert.equal(r.body.me.canPost, true); ok('a new visitor can post today')

r = await fetch(BASE + '/api/cones', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...spot, message: 'hi' }) })
assert.equal(r.status, 400); ok('a post without the device cookie is refused')

r = await A('/api/cones', { method: 'POST', body: JSON.stringify({ ...spot, color: 'pink', message: 'Thanks for the shade, old girl.', name: 'Nan' }) })
assert.equal(r.status, 201, JSON.stringify(r.body)); const coneA = r.body.cone; assert.equal(r.body.me.canPost, false); ok('posting a kind note works, and uses up the day')

r = await A('/api/cones', { method: 'POST', body: JSON.stringify({ ...spot, message: 'another' }) })
assert.equal(r.status, 429); assert.match(r.body.error, /tomorrow/); ok('a second cone the same day is refused, nicely')

r = await A('/api/cones'); assert.ok(r.body.me.mine.includes(coneA.id)); assert.equal(r.body.me.canPost, false); ok('the list knows which cone is mine')

r = await B('/api/cones'); r = await B('/api/cones', { method: 'POST', body: JSON.stringify({ ...spot, message: 'this tree was sh1t lol' }) })
assert.equal(r.status, 422); ok('swearing (even disguised) is refused')
r = await B('/api/cones', { method: 'POST', body: JSON.stringify({ ...spot, message: '' }) })
assert.equal(r.status, 400); ok('an empty cone is refused')
r = await B('/api/cones', { method: 'POST', body: JSON.stringify({ ...spot, x: 500, message: 'far' }) })
assert.equal(r.status, 400); ok('a spot off the tree is refused')
r = await B('/api/cones', { method: 'POST', body: JSON.stringify({ ...spot, drawing: 'data:text/html;base64,PGgxPg==' }) })
assert.equal(r.status, 400); ok('a "drawing" that is not a picture is refused')
r = await B('/api/cones', { method: 'POST', headers: { origin: 'https://evil.example' }, body: JSON.stringify({ ...spot, message: 'x' }) })
assert.equal(r.status, 403); ok('posts from other websites are refused')

r = await B('/api/cones', { method: 'POST', body: JSON.stringify({ ...spot, drawing: PNG, message: '' }) })
assert.equal(r.status, 201, JSON.stringify(r.body)); const coneB = r.body.cone; const codeB = r.body.takeBack.code; ok('a drawing on its own works')
r = await fetch(BASE + coneB.drawing); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/png'); ok('the drawing is served as a PNG')

r = await B('/api/cones/' + coneB.id, { method: 'DELETE', body: JSON.stringify({ code: 'wrong' }) })
assert.equal(r.status, 403); ok('taking back with the wrong code is refused')
r = await A('/api/cones/' + coneB.id, { method: 'DELETE', body: JSON.stringify({ code: codeB }) })
assert.equal(r.status, 403); ok("someone else can't take your cone back")
r = await B('/api/cones/' + coneB.id, { method: 'DELETE', body: JSON.stringify({ code: codeB }) })
assert.equal(r.status, 200); assert.equal(r.body.me.canPost, true); ok('taking your own back works, and gives the day back')
r = await fetch(BASE + coneB.drawing); assert.equal(r.status, 404); ok('its drawing goes too')

// Reports: three different devices, from at least two connections, hide it.
await C('/api/cones'); await D('/api/cones'); await E('/api/cones')
await C(`/api/cones/${coneA.id}/report`, { method: 'POST', body: '{}' })
await C(`/api/cones/${coneA.id}/report`, { method: 'POST', body: '{}' })
await D(`/api/cones/${coneA.id}/report`, { method: 'POST', body: '{}' })
r = await B('/api/cones'); assert.ok(r.body.cones.some(c => c.id === coneA.id)); ok('two reports (one person twice counts once) do not hide a note')
await E(`/api/cones/${coneA.id}/report`, { method: 'POST', body: '{}' })
r = await B('/api/cones'); assert.ok(!r.body.cones.some(c => c.id === coneA.id)); ok('a third person reporting hides it')
r = await A('/api/cones'); assert.ok(r.body.cones.find(c => c.id === coneA.id)?.pending); ok('the person who posted it still sees it, marked as held back')

// Admin
r = await fetch(BASE + '/api/admin/cones?view=hidden'); assert.equal(r.status, 401); ok('admin needs the password')
const adm = (path, opts = {}) => fetch(BASE + path, { ...opts, headers: { authorization: 'Bearer ' + ADMIN, 'content-type': 'application/json' } }).then(async x => ({ status: x.status, body: await x.json() }))
r = await adm('/api/admin/cones?view=reported'); assert.equal(r.body.cones[0].id, coneA.id); assert.equal(r.body.cones[0].reports, 3); ok('admin sees reported notes with their count')
r = await adm('/api/admin/cones/' + coneA.id, { method: 'POST', body: JSON.stringify({ hidden: false }) })
r = await B('/api/cones'); assert.ok(r.body.cones.some(c => c.id === coneA.id)); ok('admin can show it again')
r = await adm('/api/admin/cones/' + coneA.id, { method: 'DELETE' })
r = await B('/api/cones'); assert.ok(!r.body.cones.some(c => c.id === coneA.id)); ok('admin can delete it')
r = await fetch(BASE + '/admin'); assert.equal(r.status, 200); ok('the admin page loads')

// One connection: at most five cones a day, whatever the cookies say.
const shared = '10.0.9.9'
for (let i = 0; i < 5; i++) {
  const d = device(shared); await d('/api/cones')
  r = await d('/api/cones', { method: 'POST', body: JSON.stringify({ ...spot, message: 'family cone ' + i }) })
  assert.equal(r.status, 201, JSON.stringify(r.body))
}
const sixth = device(shared); await sixth('/api/cones')
r = await sixth('/api/cones', { method: 'POST', body: JSON.stringify({ ...spot, message: 'one more' }) })
assert.equal(r.status, 429); assert.match(r.body.error, /connection/); ok('a household can add five, the sixth is told to come back tomorrow')

// Budgets and the pause switch
let t = await adm('/api/admin/today'); assert.ok(t.body.counts.posts >= 6); ok('today\'s counters count new cones (' + t.body.counts.posts + ')')
await adm('/api/admin/pause', { method: 'POST', body: JSON.stringify({ paused: true }) })
const P = device('10.0.7.7'); await P('/api/cones')
r = await P('/api/cones', { method: 'POST', body: JSON.stringify({ ...spot, message: 'while paused' }) })
assert.equal(r.status, 503); assert.match(r.body.error, /resting/); ok('paused: no new cones, with a kind message')
r = await P('/api/cones'); assert.equal(r.status, 200); ok('paused: the tree can still be visited')
await adm('/api/admin/pause', { method: 'POST', body: JSON.stringify({ paused: false }) })
r = await P('/api/cones', { method: 'POST', body: JSON.stringify({ ...spot, message: 'after the pause' }) })
assert.equal(r.status, 201); ok('resumed: cones again')

// One address hammering the API is slowed down.
const H = device('10.0.6.6'); let limited = false
for (let i = 0; i < 80 && !limited; i++) { r = await H('/api/config'); if (r.status === 429) limited = true }
assert.ok(limited); ok('one address making 60+ calls a minute is told to slow down')

r = await fetch(BASE + '/'); assert.equal(r.status, 200); assert.match(await r.text(), /Our Hoop Pine/); ok('the page itself is served')
console.log(`\nAll ${n} checks passed.`)
