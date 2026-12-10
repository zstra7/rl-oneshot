import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { buildTree, TREE_HEIGHT } from './tree.js'
import { buildWorld } from './scene.js'
import { ConeField, CONE_COLORS, coneGeometries, coneQuaternion, colorHex } from './cones.js'
import * as api from './api.js'
import { DrawPad, INKS } from './drawpad.js'
import { makeConfetti } from './confetti.js'
import { warmTurnstile } from './turnstile.js'
import { buildCritters } from './critters.js'
import { sunPosition, miltonTime, describeCode, fetchWeather, hashOverride, brisbaneAt } from './milton.js'

const $ = id => document.getElementById(id)
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

// ---------- 3D ----------
const canvas = $('gl')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.05

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 900)
const world = buildWorld(scene)
const { group: tree, anchors } = buildTree()
scene.add(tree)
const pickables = tree.userData.pickables
// Sample cones only go where they can be seen: nothing right above them.
const openAnchors = (() => {
  tree.updateMatrixWorld(true)
  const r = new THREE.Raycaster(); r.far = 3
  const up = new THREE.Vector3(0, 1, 0)
  return anchors.filter(a => { r.set(a.p.clone().add(new THREE.Vector3(0, 0.05, 0)), up); return r.intersectObjects(pickables, false).length === 0 })
})()
const critters = buildCritters(scene, openAnchors, pickables)
tree.scale.setScalar(0.001)

const field = new ConeField(scene, 3000)

const controls = new OrbitControls(camera, canvas)
controls.enableDamping = true
controls.enablePan = true
controls.panSpeed = 0.8
controls.screenSpacePanning = true
controls.minDistance = 6
controls.maxDistance = 52
controls.maxPolarAngle = Math.PI * 0.56
controls.minPolarAngle = 0.15
controls.rotateSpeed = 0.7
controls.autoRotate = !reduced
controls.autoRotateSpeed = 0.55
controls.target.set(0, TREE_HEIGHT * 0.46, 0)

function homeDistance() {
  const a = innerWidth / innerHeight
  return a < 0.8 ? 43 : 38
}
camera.position.set(0, TREE_HEIGHT * 0.62, homeDistance())

// Ghost cone, for choosing a spot.
const ghost = (() => {
  const { bodyGeo, stripeGeo } = coneGeometries()
  const g = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({ color: colorHex('orange'), roughness: 0.4, emissive: '#ff5a00', emissiveIntensity: 0.25 })
  g.add(new THREE.Mesh(bodyGeo, mat), new THREE.Mesh(stripeGeo, new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff', emissiveIntensity: 0.4 })))
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.44, 40), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false }))
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01
  g.add(ring)
  g.userData = { mat, ring }
  g.visible = false
  scene.add(g)
  return g
})()
const ghostSpot = { x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, yaw: 0, at: 0 }

// Pulsing ring around the cone being read.
const halo = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.68, 48), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false, depthTest: false }))
halo.visible = false
halo.renderOrder = 10
scene.add(halo)

// ---------- camera moves ----------
let fly = null
const viewRay = new THREE.Raycaster()
// Look at a spot from wherever the branches don't get in the way:
// outward from the trunk first, then swinging round and up.
function clearView(p, dist) {
  let out = new THREE.Vector3(p.x, 0, p.z)
  if (out.lengthSq() < 0.5) out = camera.position.clone().sub(controls.target).setY(0)
  const yaw0 = Math.atan2(out.z, out.x)
  const tries = []
  for (const lift of [0.35, 0.75, 1.2]) for (const dy of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, Math.PI]) tries.push([yaw0 + dy, lift])
  for (const [yaw, lift] of tries) {
    const dir = new THREE.Vector3(Math.cos(yaw), lift, Math.sin(yaw)).normalize()
    const from = p.clone().addScaledVector(dir, dist)
    viewRay.set(p.clone().addScaledVector(dir, 0.5), dir)
    viewRay.far = dist
    if (viewRay.intersectObjects(pickables, false).length === 0) return from
  }
  return p.clone().add(new THREE.Vector3(Math.cos(yaw0), 0.35, Math.sin(yaw0)).normalize().multiplyScalar(dist))
}
function flyTo(point, dist = 9, dur = 1100) {
  const p = new THREE.Vector3(point.x, point.y + 0.3, point.z)
  const toPos = clearView(p, dist)
  fly = { t0: performance.now(), dur: reduced ? 1 : dur, fromPos: camera.position.clone(), toPos, fromT: controls.target.clone(), toT: p }
}
const HOME_T = new THREE.Vector3(0, TREE_HEIGHT * 0.46, 0)
function homePos() {
  const dir = camera.position.clone().sub(controls.target).setY(0)
  if (dir.lengthSq() < 0.01) dir.set(0, 0, 1)
  return HOME_T.clone().addScaledVector(dir.normalize(), homeDistance()).setY(TREE_HEIGHT * 0.62)
}
function flyHome() {
  const dir = camera.position.clone().sub(controls.target).setY(0).normalize()
  const t = new THREE.Vector3(0, TREE_HEIGHT * 0.46, 0)
  fly = { t0: performance.now(), dur: reduced ? 1 : 1200, fromPos: camera.position.clone(), toPos: t.clone().addScaledVector(dir, homeDistance()).setY(TREE_HEIGHT * 0.62), fromT: controls.target.clone(), toT: t }
}
const ease = t => 1 - Math.pow(1 - t, 3)

// The sheet covers the bottom of the screen; shift the picture up so the
// cone being talked about sits in the middle of what is left.
let viewShift = 0, viewShiftTarget = 0
function setSheetShift(el) {
  viewShiftTarget = el ? el.querySelector('.sheet-inner').getBoundingClientRect().height * 0.5 : 0
}

function resize() {
  const w = innerWidth, h = innerHeight
  renderer.setSize(w, h, false)
  camera.aspect = w / h
  applyShift()
}
function applyShift() {
  const w = innerWidth, h = innerHeight
  if (Math.abs(viewShift) < 0.5) camera.clearViewOffset()
  else camera.setViewOffset(w, h, 0, viewShift, w, h)
  camera.updateProjectionMatrix()
}
addEventListener('resize', resize)
resize()

// Idle spin comes back on its own after a while.
let spinTimer = 0
let state = 'intro' // intro | idle | place | compose | view
// Panning stays near the tree: the point you orbit can wander a little way
// out from the trunk and up and down it, no further.
const PAN_R = 7, PAN_Y = [1, TREE_HEIGHT]
controls.addEventListener('change', () => {
  const t = controls.target
  const r = Math.hypot(t.x, t.z)
  let dx = 0, dz = 0
  if (r > PAN_R) { dx = t.x * (PAN_R / r - 1); dz = t.z * (PAN_R / r - 1) }
  const dy = Math.min(PAN_Y[1], Math.max(PAN_Y[0], t.y)) - t.y
  if (!fly && (dx || dy || dz)) { t.x += dx; t.y += dy; t.z += dz; camera.position.x += dx; camera.position.y += dy; camera.position.z += dz }
  resetBtn.classList.toggle('show', state === 'idle' && !fly && (camera.position.distanceTo(homePos()) > 4 || controls.target.distanceTo(HOME_T) > 1.5))
})
controls.addEventListener('start', () => {
  controls.autoRotate = false
  clearTimeout(spinTimer)
  fly = null
})
controls.addEventListener('end', () => {
  clearTimeout(spinTimer)
  spinTimer = setTimeout(() => { if (state === 'idle' && !reduced) controls.autoRotate = true }, 7000)
})

// ---------- loop ----------
let grow = null
const clock = new THREE.Clock()
let lastFrame = performance.now()
function frame(now) {
  const t = clock.getElapsedTime()
  if (fly) {
    const k = Math.min(1, (now - fly.t0) / fly.dur), e = ease(k)
    camera.position.lerpVectors(fly.fromPos, fly.toPos, e)
    controls.target.lerpVectors(fly.fromT, fly.toT, e)
    if (k >= 1) fly = null
  }
  if (grow) {
    const k = Math.min(1, (now - grow) / 1500)
    const c1 = 1.5, c3 = c1 + 1
    const s = k <= 0 ? 0.001 : 1 + c3 * (k - 1) ** 3 + c1 * (k - 1) ** 2
    tree.scale.set(Math.max(0.001, 0.6 + 0.4 * s), Math.max(0.001, s), Math.max(0.001, 0.6 + 0.4 * s))
    if (k >= 1) { grow = null; tree.scale.setScalar(1) }
  }
  if (Math.abs(viewShift - viewShiftTarget) > 0.5) { viewShift += (viewShiftTarget - viewShift) * 0.12; applyShift() }
  if (ghost.visible) {
    const k = Math.min(1, (now - ghostSpot.at) / 600)
    const bob = Math.sin(t * 4) * 0.06
    const drop = (1 - ease(k)) * 2.2
    ghost.position.set(ghostSpot.x, ghostSpot.y + drop + (state === 'place' ? 0.25 + bob : 0), ghostSpot.z)
    const s = 0.4 + 0.6 * ease(k)
    ghost.scale.setScalar(s)
    ghost.userData.ring.scale.setScalar(1 + 0.15 * Math.sin(t * 5))
  }
  if (halo.visible) {
    halo.quaternion.copy(camera.quaternion)
    halo.scale.setScalar(1.1 + 0.18 * Math.sin(t * 4))
    halo.material.opacity = 0.55 + 0.35 * Math.sin(t * 4)
  }
  field.tick(now)
  const dt = Math.min(0.1, (now - lastFrame) / 1000); lastFrame = now
  world.tick(t, dt)
  field.stripes.material.emissiveIntensity = 0.35 + 0.9 * (1 - Math.min(1, Math.max(0, (world.atmosphere.el + 6) / 12)))
  critters.tick(now)
  controls.update()
  renderer.render(scene, camera)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

const resetBtn = $('resetView')
resetBtn.addEventListener('click', () => {
  flyHome()
  resetBtn.classList.remove('show')
  controls.dispatchEvent({ type: 'end' })
})

// ---------- Milton, right now ----------
// The sky follows the real time of day in Milton (where the sun actually is)
// and the live weather there. Add #rain, #storm, #night, #dusk... to the
// address to preview a look.
let weather = null
function updateSky(first) {
  const o = hashOverride()
  const when = o.hour != null ? brisbaneAt(o.hour) : new Date()
  const { el, az } = sunPosition(when)
  const code = o.code ?? weather?.code
  const d = describeCode(code)
  const cloud = o.code != null
    ? ({ clear: 0.05, partly: 0.4, cloudy: 0.9, fog: 0.7, rain: 0.9, storm: 1 })[d.kind]
    : (weather?.cloud ?? 0.2)
  const target = {
    el, az, cloud,
    rain: d.kind === 'rain' ? Math.max(0.55, Math.min(1, (weather?.rain ?? 1) / 2 + 0.5)) : d.kind === 'storm' ? 1 : 0,
    storm: d.kind === 'storm' ? 1 : 0,
    fog: d.kind === 'fog' ? 1 : 0,
    wind: weather?.wind ?? (d.kind === 'storm' ? 30 : 8),
  }
  world.setAtmosphere(target)
  if (first) Object.assign(world.atmosphere, target)
  const parts = ['Milton', miltonTime(when)]
  if (weather && o.code == null) parts.push(`${Math.round(weather.temp)}°${d.label ? ', ' + d.label : ''}`)
  else if (o.code != null) parts.push(d.label)
  $('wx').textContent = parts.join(' · ')
}
updateSky(true)
setInterval(() => updateSky(false), 30000)
addEventListener('hashchange', () => updateSky(false))
async function refreshWeather() {
  const w = await fetchWeather()
  if (w) { weather = w; updateSky(false) }
}
refreshWeather()
setInterval(refreshWeather, 15 * 60 * 1000)

// ---------- data ----------
api.configureSeed(n => api.sampleCones(openAnchors, n))
let cones = []
const countEl = $('count')
function showCount(bump) {
  const n = cones.length
  countEl.innerHTML = n === 0 ? 'Be the first to add a cone' : `<b>${n}</b> ${n === 1 ? 'cone' : 'cones'} of love`
  if (bump) { countEl.classList.remove('bump'); void countEl.offsetWidth; countEl.classList.add('bump') }
}

const enterBtn = $('enter')
// What this device may do today: one cone per Brisbane day.
let me = { canPost: true, nextAt: null, mine: [] }
function setMe(next) {
  if (next) me = { ...me, ...next }
  const add = $('addBtn')
  const tomorrow = $('tomorrow')
  if (me.canPost) {
    add.innerHTML = '<svg><use href="#cone"/></svg>Add a cone'
    tomorrow.hidden = true
  } else {
    add.innerHTML = '<svg><use href="#cone"/></svg>See my cone'
    tomorrow.textContent = "You can add another cone tomorrow"
    tomorrow.hidden = false
  }
}
function myLatest() {
  let best = -1
  field.items.forEach((it, i) => { if (it.cone.mine && (best < 0 || it.cone.createdAt > field.items[best].cone.createdAt)) best = i })
  return best
}

api.listCones().then(r => {
  cones = r.cones
  setMe(r.me)
  enterBtn.disabled = false
  enterBtn.innerHTML = '<svg><use href="#cone"/></svg><span>Visit the tree</span>'
  showCount()
}).catch(() => {
  enterBtn.textContent = 'Could not load. Tap to try again'
  enterBtn.disabled = false
  enterBtn.onclick = () => location.reload()
})

enterBtn.addEventListener('click', () => {
  if (!cones) return
  $('splash').classList.add('gone')
  setTimeout(() => $('splash').remove(), 800)
  grow = performance.now()
  const now = performance.now()
  // Cones pop on from the ground up once the tree has grown.
  cones.forEach(c => field.add(c, { now, delay: reduced ? 0 : 1100 + c.y * 70 + Math.random() * 300 }))
  state = 'idle'
})

// ---------- tapping the 3D view ----------
const raycaster = new THREE.Raycaster()
const ndc = new THREE.Vector2()
function hitTree(cx, cy) {
  const r = canvas.getBoundingClientRect()
  ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1)
  raycaster.setFromCamera(ndc, camera)
  const hit = raycaster.intersectObjects(pickables, false)[0]
  if (!hit) return null
  const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
  return { p: hit.point, n }
}

let down = null
canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, multi: !e.isPrimary } })
canvas.addEventListener('pointerup', e => {
  if (!down || e.pointerId !== down.id) return
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y)
  const quick = performance.now() - down.t < 450
  down = null
  if (moved > 10 || !quick) return
  onTap(e.clientX, e.clientY)
})
// Desktop: the ghost follows the mouse while choosing a spot.
canvas.addEventListener('pointermove', e => {
  if (state !== 'place' || e.pointerType !== 'mouse' || e.buttons) return
  const h = hitTree(e.clientX, e.clientY)
  if (h) setGhost(h, false)
})

function setGhost(h, drop) {
  // On the steep side of the trunk the cone sits a little proud, as if jammed on.
  const steep = 1 - Math.abs(h.n.y)
  ghostSpot.x = h.p.x + h.n.x * 0.16 * steep; ghostSpot.y = h.p.y; ghostSpot.z = h.p.z + h.n.z * 0.16 * steep
  ghostSpot.nx = h.n.x; ghostSpot.ny = h.n.y; ghostSpot.nz = h.n.z
  if (drop || !ghost.visible) { ghostSpot.yaw = Math.random() * Math.PI * 2; ghostSpot.at = performance.now() }
  ghost.quaternion.copy(coneQuaternion(h.n.x, h.n.y, h.n.z, ghostSpot.yaw))
  ghost.visible = true
}

function onTap(x, y) {
  if (state === 'place') {
    const h = hitTree(x, y)
    if (!h) {
      const hint = $('hint')
      $('hintText').textContent = 'Try tapping right on a branch'
      hint.classList.remove('shake'); void hint.offsetWidth; hint.classList.add('shake')
      return
    }
    setGhost(h, true)
    openCompose()
    return
  }
  if (state === 'idle' || state === 'view') {
    const i = field.pick(x, y, camera, canvas.getBoundingClientRect(), pickables)
    if (i >= 0) return openViewer(i)
    const r = canvas.getBoundingClientRect()
    ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1)
    raycaster.setFromCamera(ndc, camera)
    const bird = critters.poke(raycaster)
    if (bird === 'ibis') toast('Off goes the bin chicken!')
    if (bird === 'can') toast(['Clunk!', 'Tinny!', 'Someone pick that up.', 'Empty, sadly.'][Math.floor(Math.random() * 4)])
    if (!bird && state === 'view') closeViewer()
  }
}

// ---------- UI: place + compose ----------
const dock = $('dock'), top = $('top'), hint = $('hint')
function showSheet(el, on) {
  if (on) {
    el.hidden = false
    requestAnimationFrame(() => requestAnimationFrame(() => { el.classList.add('open'); setSheetShift(el) }))
  } else {
    el.classList.remove('open')
    setSheetShift(null)
    setTimeout(() => { if (!el.classList.contains('open')) el.hidden = true }, 500)
  }
}

function startPlacing() {
  closeViewer(true)
  state = 'place'
  controls.autoRotate = false
  dock.classList.add('away')
  $('hintText').textContent = 'Tap a spot on the tree for your cone'
  hint.hidden = false
  showSheet($('compose'), false)
  ghost.userData.mat.color.set(colorHex(draft.color))
}
function stopPlacing() {
  hint.hidden = true
  ghost.visible = false
  state = 'idle'
  dock.classList.remove('away')
  top.classList.remove('away')
  flyHome()
  controls.dispatchEvent({ type: 'end' })
}
$('addBtn').addEventListener('click', () => {
  if (me.canPost) return startPlacing()
  const i = myLatest()
  if (i >= 0) openViewer(i)
  else toast("You've added today's cone. You can add another tomorrow.")
})
$('cancelPlace').addEventListener('click', stopPlacing)

const draft = { color: 'orange', mode: 'write' }
function openCompose() {
  if (api.MODE === 'live') warmTurnstile()
  state = 'compose'
  hint.hidden = true
  top.classList.add('away')
  showSheet($('compose'), true)
  flyTo(ghostSpot, 9)
  updateSubmit()
}
$('moveBtn').addEventListener('click', () => {
  state = 'place'
  showSheet($('compose'), false)
  top.classList.remove('away')
  $('hintText').textContent = 'Tap a new spot on the tree'
  hint.hidden = false
  flyHome()
})
$('nevermind').addEventListener('click', () => { showSheet($('compose'), false); stopPlacing() })
$('compose').addEventListener('click', e => e.stopPropagation())

// Write / Draw tabs.
const pad = new DrawPad($('pad'))
for (const b of document.querySelectorAll('.seg button')) {
  b.addEventListener('click', () => {
    draft.mode = b.dataset.mode
    for (const o of document.querySelectorAll('.seg button')) o.setAttribute('aria-selected', String(o === b))
    $('writePane').hidden = draft.mode !== 'write'
    $('drawPane').hidden = draft.mode !== 'draw'
    $('compose').classList.toggle('drawing', draft.mode === 'draw')
    if (draft.mode === 'draw') pad.resize()
    $('compose').querySelector('.sheet-body').scrollTo({ top: 0 })
    requestAnimationFrame(() => setSheetShift($('compose')))
  })
}
const inks = $('inks')
inks.innerHTML = INKS.map((c, i) => `<button class="ink" style="background:${c}" aria-label="Crayon colour ${i + 1}" aria-pressed="${i === 0}" data-ink="${c}"></button>`).join('')
inks.addEventListener('click', e => {
  const b = e.target.closest('.ink'); if (!b) return
  pad.ink = b.dataset.ink
  for (const o of inks.children) o.setAttribute('aria-pressed', String(o === b))
})
$('undoDraw').addEventListener('click', () => pad.undo())
$('clearDraw').addEventListener('click', () => pad.clear())
pad.onchange = () => { $('pad').parentElement.classList.toggle('inked', !pad.empty); updateSubmit() }

const msg = $('message')
msg.addEventListener('input', () => { $('chars').textContent = msg.value.length; updateSubmit() })
msg.addEventListener('focus', () => setTimeout(() => msg.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300))

const sw = $('swatches')
sw.innerHTML = CONE_COLORS.map(c => `<button class="swatch" aria-label="${c.name} cone" aria-pressed="${c.id === draft.color}" data-c="${c.id}"><svg style="color:${c.hex}"><use href="#cone"/></svg></button>`).join('')
sw.addEventListener('click', e => {
  const b = e.target.closest('.swatch'); if (!b) return
  draft.color = b.dataset.c
  for (const o of sw.children) o.setAttribute('aria-pressed', String(o === b))
  ghost.userData.mat.color.set(colorHex(draft.color))
  ghostSpot.at = performance.now() - 250 // a little hop to show the new colour
})

const submit = $('submit')
function updateSubmit() { submit.disabled = !(msg.value.trim() || !pad.empty) }

submit.addEventListener('click', async () => {
  if (submit.disabled) return
  submit.disabled = true
  submit.classList.add('busy')
  submit.querySelector('span').textContent = 'Popping it on'
  try {
    const res = await api.addCone({ ...ghostSpot, color: draft.color, message: msg.value, drawing: pad.empty ? null : pad.toDataURL(), name: $('name').value })
    const cone = { ...res.cone, mine: true }
    setMe(res.me)
    cones.push(cone)
    ghost.visible = false
    showSheet($('compose'), false)
    field.add(cone, { drop: true })
    field.body.computeBoundingSphere()
    // Confetti from where the cone lands, once the camera has settled.
    setTimeout(() => {
      const v = new THREE.Vector3(cone.x, cone.y + 0.4, cone.z).project(camera)
      burst((v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight)
    }, 450)
    setTimeout(() => toast(cone.pending ? "Thank you! Others will see it once it's been checked." : 'Your cone is on the tree. Thank you!'), 600)
    setTimeout(() => { if (state === 'idle') flyTo(cone, 15, 1600) }, 1900)
    top.classList.remove('away')
    showCount(true)
    msg.value = ''; $('chars').textContent = '0'; pad.clear()
    state = 'idle'
    dock.classList.remove('away')
    controls.dispatchEvent({ type: 'end' })
  } catch (err) {
    toast(err.message || 'That did not work. Please try again.')
    submit.disabled = false
    if (err.me) {
      // Already posted today (perhaps on another tab): put the cone away.
      setMe(err.me)
      if (!err.me.canPost) { showSheet($('compose'), false); stopPlacing() }
    }
  } finally {
    submit.classList.remove('busy')
    submit.querySelector('span').textContent = 'Pop it on the tree'
  }
})

// ---------- UI: reading notes ----------
let viewing = -1
const note = $('note')
const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]))
function ago(iso) {
  const s = (Date.now() - new Date(iso)) / 1000
  if (s < 60) return 'just now'
  const units = [[60, 'minute'], [3600, 'hour'], [86400, 'day'], [604800, 'week'], [2629800, 'month'], [31557600, 'year']]
  let u = units[0]
  for (const x of units) if (s >= x[0]) u = x
  const n = Math.floor(s / u[0])
  return `${n} ${u[1]}${n > 1 ? 's' : ''} ago`
}
function renderNote(i, swap) {
  const c = field.items[i].cone
  note.classList.toggle('swap', !!swap)
  note.innerHTML = `
    ${c.drawing ? `<img alt="A drawing left on the tree" src="${esc(c.drawing)}">` : ''}
    ${c.message ? `<p class="msg">${esc(c.message)}</p>` : ''}
    <div class="meta"><svg style="color:${colorHex(c.color)}"><use href="#cone"/></svg>
      <span>${c.name ? 'From ' + esc(c.name) : 'From a friend'} · ${ago(c.createdAt)}</span>
      ${c.mine ? '<span class="mine">Yours</span>' : ''}</div>
    ${c.pending ? '<span class="pending">Only you can see this until it has been checked.</span>' : ''}`
  renderActions(c)
  if (swap) { void note.offsetWidth; note.classList.remove('swap') }
  $('noteIndex').textContent = `${i + 1} of ${field.items.length}`
  const img = note.querySelector('img')
  if (img) img.onload = () => setSheetShift($('viewer'))
  requestAnimationFrame(() => setSheetShift($('viewer')))
}
// Under a note: take your own back (for 10 minutes), or report someone else's.
const actions = $('noteActions')
function renderActions(c) {
  if (c.mine) {
    actions.innerHTML = api.canTakeBack(c.id) ? '<button class="link" data-act="takeback">Take it back</button>' : ''
  } else actions.innerHTML = '<button class="link" data-act="report">Report this note</button>'
}
actions.addEventListener('click', async e => {
  const b = e.target.closest('button[data-act]'); if (!b) return
  const it = field.items[viewing]; if (!it) return
  const c = it.cone
  const act = b.dataset.act
  if (act === 'report') {
    actions.innerHTML = '<span class="ask">Report this note as unkind?</span><button class="pill small" data-act="report-yes">Yes, report</button><button class="pill small" data-act="cancel">No</button>'
  } else if (act === 'cancel') renderActions(c)
  else if (act === 'report-yes') {
    actions.innerHTML = '<span class="ask">Sending…</span>'
    try { await api.reportCone(c.id); actions.innerHTML = "<span class=\"ask\">Thanks. We'll take a look.</span>" }
    catch (err) { toast(err.message); renderActions(c) }
  } else if (act === 'takeback') {
    actions.innerHTML = '<span class="ask">Take your cone off the tree?</span><button class="pill small" data-act="takeback-yes">Yes</button><button class="pill small" data-act="cancel">No</button>'
  } else if (act === 'takeback-yes') {
    try {
      const r = await api.takeBack(c.id)
      const i = field.indexOf(c.id)
      closeViewer()
      field.remove(i)
      cones = cones.filter(x => x.id !== c.id)
      showCount(true)
      setMe(r.me)
      toast('Your cone is off the tree. You can add a new one.')
    } catch (err) { toast(err.message); renderActions(c) }
  }
})

function openViewer(i) {
  const was = state === 'view'
  viewing = i
  state = 'view'
  controls.autoRotate = false
  dock.classList.add('away')
  renderNote(i, was)
  if (!was) showSheet($('viewer'), true)
  const it = field.items[i]
  field.wiggle(i)
  halo.position.copy(it.pos).add(new THREE.Vector3(0, 0.35, 0))
  halo.visible = true
  flyTo(it.pos, 9.5)
}
function closeViewer(quiet) {
  if (state !== 'view') return
  halo.visible = false
  showSheet($('viewer'), false)
  state = 'idle'
  dock.classList.remove('away')
  if (!quiet) { flyHome(); controls.dispatchEvent({ type: 'end' }) }
}
$('closeViewer').addEventListener('click', () => closeViewer())
$('prevNote').addEventListener('click', () => openViewer((viewing - 1 + field.items.length) % field.items.length))
$('nextNote').addEventListener('click', () => openViewer((viewing + 1) % field.items.length))
$('readBtn').addEventListener('click', () => {
  if (!field.items.length) return toast('No notes yet. Add the first cone!')
  openViewer(Math.floor(Math.random() * field.items.length))
})
addEventListener('keydown', e => {
  if (state !== 'view') return
  if (e.key === 'Escape') closeViewer()
  if (e.key === 'ArrowRight') $('nextNote').click()
  if (e.key === 'ArrowLeft') $('prevNote').click()
})
addEventListener('keydown', e => {
  if (e.key !== 'Escape') return
  if (state === 'place') stopPlacing()
  else if (state === 'compose') $('nevermind').click()
})

// Swipe the note card sideways to flip through.
let sx = null
note.addEventListener('touchstart', e => { sx = e.touches[0].clientX }, { passive: true })
note.addEventListener('touchend', e => {
  if (sx == null) return
  const dx = e.changedTouches[0].clientX - sx; sx = null
  if (Math.abs(dx) > 50) (dx < 0 ? $('nextNote') : $('prevNote')).click()
})

// ---------- bits ----------
const burst = makeConfetti($('confetti'))
let toastTimer = 0
function toast(text) {
  const el = $('toast')
  el.textContent = text
  el.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.classList.remove('show'), 2800)
}

// For poking at it from the console.
window.__hoop = { api, field, cones: () => cones, critters, camera, controls }
