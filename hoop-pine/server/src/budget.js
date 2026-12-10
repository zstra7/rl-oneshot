// Hard limits, so nobody can run up a bill.
//
// Everything that could ever cost money is counted per UTC day (when
// Cloudflare's free allowances reset) and stops well short of the free
// allowance, on any plan:
//
//   Workers AI  10,000 neurons/day free. We spend at most ~DRAWING_CHECKS
//               image checks (~50 neurons each, estimated) and TEXT_CHECKS
//               text checks (~3 each). Past those, text falls back to the
//               word filter alone and drawings are held for you to review.
//   R2          10 GB and 1M writes/month free. At most MAX_DRAWINGS drawings
//               ever, 150 KB each (under 0.5 GB), and drawings are served
//               from the edge cache so reads barely touch R2.
//   D1          5 GB / 5M reads / 100k writes a day free. At most MAX_CONES
//               cones, POSTS_PER_DAY a day; the tree list is cached.
//   Workers     100k requests/day free. Each address is rate limited.
//
// And a pause switch on your admin page stops all new cones at once.

export const LIMITS = {
  POSTS_PER_DAY: 400,
  REPORTS_PER_DAY: 500,
  TEXT_CHECKS: 500,
  DRAWING_CHECKS: 100,
  MAX_CONES: 5000,
  MAX_DRAWINGS: 3000,
}

export const utcDay = () => new Date().toISOString().slice(0, 10)

export async function used(env, key, day = utcDay()) {
  const r = await env.DB.prepare('SELECT n FROM usage WHERE day = ? AND key = ?').bind(day, key).first()
  return r?.n ?? 0
}

// Count one more, and say whether it was still within the limit.
export async function spend(env, key, limit, day = utcDay()) {
  const r = await env.DB.prepare(
    'INSERT INTO usage (day, key, n) VALUES (?1, ?2, 1) ON CONFLICT(day, key) DO UPDATE SET n = n + 1 RETURNING n',
  ).bind(day, key).first()
  return r.n <= limit
}

export async function paused(env) {
  const r = await env.DB.prepare("SELECT value FROM settings WHERE key = 'paused'").first()
  return r?.value === '1'
}
export async function setPaused(env, on) {
  await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('paused', ?1) ON CONFLICT(key) DO UPDATE SET value = ?1").bind(on ? '1' : '0').run()
}

export async function today(env) {
  const day = utcDay()
  const { results } = await env.DB.prepare('SELECT key, n FROM usage WHERE day = ?').bind(day).all()
  const counts = Object.fromEntries(results.map(r => [r.key, r.n]))
  const totals = await env.DB.prepare('SELECT COUNT(*) AS cones, SUM(drawing_key IS NOT NULL) AS drawings FROM cones').first()
  return { day, counts, totals: { cones: totals.cones, drawings: totals.drawings || 0 }, limits: LIMITS, paused: await paused(env) }
}
