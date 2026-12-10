// The private page at /admin: just a password box and the cones, newest,
// reported or hidden, with Hide / Show / Delete. Everything it shows comes
// from the API, which checks the password on every call.
export const ADMIN_HTML = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Hoop pine · admin</title><meta name="robots" content="noindex">
<style>
:root{--ink:#2b2340;--soft:#6b6380;--line:#eadfce;--bg:#fff8ef;--o:#ff6a13}
*{box-sizing:border-box}body{margin:0;font:16px/1.45 system-ui,sans-serif;color:var(--ink);background:var(--bg)}
header{position:sticky;top:0;background:var(--bg);border-bottom:1px solid var(--line);padding:12px 16px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;z-index:1}
h1{font-size:18px;margin:0 12px 0 0}button,input{font:inherit;border-radius:10px;border:1px solid var(--line);padding:9px 14px;background:#fff;min-height:44px}
button{cursor:pointer}button.on{background:var(--ink);color:#fff;border-color:var(--ink)}button.danger{color:#b3261e}
main{padding:16px;display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));max-width:1200px;margin:0 auto}
.card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:14px;display:grid;gap:8px}
.card.hidden{opacity:.6;border-style:dashed}.card img{width:100%;max-width:220px;border-radius:8px;border:1px solid var(--line)}
.meta{font-size:13px;color:var(--soft)}.tag{display:inline-block;font-size:12px;padding:2px 8px;border-radius:99px;background:#ffe6d5;color:#a8410a;margin-right:4px}
.msg{font-size:18px;white-space:pre-wrap;overflow-wrap:anywhere}.row{display:flex;gap:8px;flex-wrap:wrap}
#login{max-width:360px;margin:15vh auto;display:grid;gap:10px;padding:16px}.empty{grid-column:1/-1;color:var(--soft);text-align:center;padding:40px}
.today{max-width:1200px;margin:12px auto 0;padding:0 16px;display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(170px,1fr))}
.stat{background:#fff;border:1px solid var(--line);border-radius:12px;padding:10px 12px}.stat b{display:block;font-size:20px}.stat .bar{height:6px;border-radius:3px;background:#f1e6d8;margin-top:6px;overflow:hidden}.stat .bar i{display:block;height:100%;background:#22cf9c}
.stat.warn .bar i{background:#ffc21a}.stat.full .bar i{background:#d93a2b}.paused{grid-column:1/-1;background:#fde7e4;border:1px solid #f3b5ad;color:#8a1f15;border-radius:12px;padding:10px 12px;font-weight:600}
#pause.on{background:#d93a2b;color:#fff;border-color:#d93a2b}
</style></head><body>
<div id="login"><h1>Hoop pine admin</h1><input id="pw" type="password" placeholder="Admin password" autocomplete="current-password"><button id="go">Open</button><p class="meta" id="err"></p></div>
<div id="app" hidden>
<header><h1>Hoop pine</h1>
<button data-v="reported" class="on">Reported</button><button data-v="hidden">Hidden</button><button data-v="recent">Newest</button>
<span class="meta" id="count"></span><span style="flex:1"></span><button id="pause">Pause new cones</button><button id="out">Log out</button></header>
<section id="today" class="today"></section>
<main id="list"></main></div>
<script>
{
const $ = id => document.getElementById(id)
let token = localStorage.getItem('hp-admin') || '', view = 'reported'
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { ...(opts.headers || {}), authorization: 'Bearer ' + token, 'content-type': 'application/json' } })
  if (r.status === 401) { logout('That password is not right.'); throw new Error('auth') }
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText)
  return r.json()
}
function logout(msg) { token = ''; localStorage.removeItem('hp-admin'); $('app').hidden = true; $('login').hidden = false; $('err').textContent = msg || '' }
async function loadToday() {
  const t = await api('/api/admin/today')
  const c = t.counts, L = t.limits
  const rows = [
    ['New cones today', c.posts || 0, L.POSTS_PER_DAY],
    ['Note checks (AI)', c.ai_text || 0, L.TEXT_CHECKS],
    ['Drawing checks (AI)', c.ai_drawing || 0, L.DRAWING_CHECKS],
    ['Reports today', c.reports || 0, L.REPORTS_PER_DAY],
    ['Cones on the tree', t.totals.cones, L.MAX_CONES],
    ['Drawings stored', t.totals.drawings, L.MAX_DRAWINGS],
  ]
  $('today').innerHTML = (t.paused ? '<div class="paused">New cones are paused. People can still visit and read the tree.</div>' : '') + rows.map(([label, n, max]) => {
    const f = Math.min(1, n / max)
    return '<div class="stat ' + (f >= 1 ? 'full' : f > .7 ? 'warn' : '') + '">' + esc(label) + '<b>' + n + ' <span class="meta">of ' + max + '</span></b><div class="bar"><i style="width:' + (f * 100) + '%"></i></div></div>'
  }).join('')
  $('pause').textContent = t.paused ? 'Resume new cones' : 'Pause new cones'
  $('pause').classList.toggle('on', t.paused)
  $('pause').dataset.paused = t.paused ? '1' : ''
}
$('pause').onclick = async () => { await api('/api/admin/pause', { method: 'POST', body: JSON.stringify({ paused: !$('pause').dataset.paused }) }); loadToday() }
async function load() {
  loadToday().catch(() => {})
  const { cones } = await api('/api/admin/cones?view=' + view)
  $('count').textContent = cones.length + (cones.length === 1 ? ' cone' : ' cones')
  $('list').innerHTML = cones.length ? cones.map(c => \`<article class="card \${c.hidden ? 'hidden' : ''}" data-id="\${esc(c.id)}">
    <div>\${c.hidden ? '<span class="tag">Hidden: ' + esc(c.hiddenReason || 'by you') + '</span>' : ''}\${c.reports ? '<span class="tag">' + c.reports + ' reports</span>' : ''}</div>
    \${c.drawing ? '<img alt="Drawing" src="' + esc(c.drawing) + '">' : ''}
    \${c.message ? '<div class="msg">' + esc(c.message) + '</div>' : ''}
    <div class="meta">\${c.name ? 'From ' + esc(c.name) + ' · ' : ''}\${new Date(c.createdAt).toLocaleString('en-AU', { timeZone: 'Australia/Brisbane' })}</div>
    <div class="row"><button data-act="\${c.hidden ? 'show' : 'hide'}">\${c.hidden ? 'Show it' : 'Hide it'}</button><button class="danger" data-act="delete">Delete</button></div>
  </article>\`).join('') : '<p class="empty">Nothing here. All quiet on the tree.</p>'
}
$('list').addEventListener('click', async e => {
  const b = e.target.closest('button[data-act]'); if (!b) return
  const id = b.closest('[data-id]').dataset.id, act = b.dataset.act
  if (act === 'delete' && !confirmDelete(b)) return
  b.disabled = true
  try {
    if (act === 'delete') await api('/api/admin/cones/' + encodeURIComponent(id), { method: 'DELETE' })
    else await api('/api/admin/cones/' + encodeURIComponent(id), { method: 'POST', body: JSON.stringify({ hidden: act === 'hide' }) })
    await load()
  } catch (err) { b.disabled = false; b.textContent = 'Failed: ' + err.message }
})
function confirmDelete(b) { if (b.dataset.sure) return true; b.dataset.sure = 1; b.textContent = 'Tap again to delete for good'; return false }
for (const b of document.querySelectorAll('[data-v]')) b.onclick = () => { view = b.dataset.v; document.querySelectorAll('[data-v]').forEach(x => x.classList.toggle('on', x === b)); load() }
$('go').onclick = async () => { token = $('pw').value.trim(); try { await enter() } catch {} }
$('pw').onkeydown = e => { if (e.key === 'Enter') $('go').click() }
$('out').onclick = () => logout()
async function enter() { $('login').hidden = true; $('app').hidden = false; await load(); localStorage.setItem('hp-admin', token) }
if (token) enter().catch(() => {})
}
</script></body></html>`
