import * as THREE from 'three'
import { mulberry32 } from './rng.js'

// The locals: magpies strutting about under the tree, an ibis that does
// laps of it and drops in on the branches, and a few empty XXXX tins.
// Milton, Brisbane.

const ISLAND_R = 7.6
const TRUNK_CLEAR = 1.7
const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.75, ...extra })
const BLACK = mat('#1d1b22'), WHITE = mat('#f6f4ef'), GREY = mat('#c9c4bb'), EYE = mat('#ffcf6b', { roughness: 0.3 })

function part(geo, m, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const mesh = new THREE.Mesh(geo, m)
  mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz)
  mesh.castShadow = true
  return mesh
}
const blob = new THREE.IcosahedronGeometry(1, 1)
const stick = new THREE.CylinderGeometry(1, 1, 1, 5)
const pointy = new THREE.ConeGeometry(1, 1, 6)

// ---------------- magpies ----------------
function makeMagpie() {
  const g = new THREE.Group()
  const body = new THREE.Group(); g.add(body)
  body.position.y = 0.26
  body.add(part(blob, BLACK, 0, 0, 0, 0.13, 0.12, 0.2))                 // body
  body.add(part(blob, WHITE, 0.075, 0.03, -0.02, 0.06, 0.06, 0.13))     // wing bars
  body.add(part(blob, WHITE, -0.075, 0.03, -0.02, 0.06, 0.06, 0.13))
  const tail = part(new THREE.BoxGeometry(1, 1, 1), BLACK, 0, 0.02, -0.25, 0.1, 0.03, 0.16)
  tail.rotation.x = -0.25; body.add(tail)
  body.add(part(new THREE.BoxGeometry(1, 1, 1), WHITE, 0, 0.0, -0.19, 0.1, 0.03, 0.05)) // white rump
  const head = new THREE.Group(); head.position.set(0, 0.11, 0.17); body.add(head)
  head.add(part(blob, BLACK, 0, 0, 0, 0.085, 0.085, 0.09))
  head.add(part(blob, WHITE, 0, 0.02, -0.06, 0.08, 0.07, 0.05))          // white nape
  const beak = part(pointy, GREY, 0, -0.01, 0.12, 0.025, 0.1, 0.025)
  beak.rotation.x = Math.PI / 2; head.add(beak)
  head.add(part(blob, EYE, 0.05, 0.02, 0.045, 0.014, 0.014, 0.014), part(blob, EYE, -0.05, 0.02, 0.045, 0.014, 0.014, 0.014))
  const legs = []
  for (const s of [-1, 1]) {
    const leg = new THREE.Group(); leg.position.set(s * 0.045, 0.2, 0.01); g.add(leg)
    leg.add(part(stick, BLACK, 0, -0.1, 0, 0.011, 0.2, 0.011))
    leg.add(part(new THREE.BoxGeometry(1, 1, 1), BLACK, 0, -0.2, 0.03, 0.03, 0.01, 0.07))
    legs.push(leg)
  }
  g.scale.setScalar(2.2)
  return { g, body, head, legs }
}

function randomGroundPoint(rand) {
  const a = rand() * Math.PI * 2, r = TRUNK_CLEAR + 0.4 + Math.sqrt(rand()) * (ISLAND_R - TRUNK_CLEAR - 0.6)
  return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r)
}

class Magpie {
  constructor(scene, rand, i) {
    this.rand = rand
    Object.assign(this, makeMagpie())
    scene.add(this.g)
    const p = randomGroundPoint(rand)
    this.pos = p; this.heading = rand() * 6.28
    this.g.position.set(p.x, 0, p.y)
    this.state = 'idle'; this.timer = rand() * 2; this.phase = i
    this.hop = 0
  }
  pick() {
    const r = this.rand()
    if (r < 0.55) { this.state = 'walk'; this.target = randomGroundPoint(this.rand); this.timer = 9 }
    else if (r < 0.85) { this.state = 'peck'; this.timer = 1.2 + this.rand() * 1.8 }
    else { this.state = 'look'; this.timer = 1.5 + this.rand() * 2 }
  }
  startle() { if (this.hop <= 0) { this.hop = 0.7; this.state = 'walk'; this.target = randomGroundPoint(this.rand); this.timer = 9 } }
  tick(dt, t) {
    this.timer -= dt
    let walking = false, headPitch = 0, headYaw = 0
    if (this.state === 'walk') {
      const d = this.target.clone().sub(this.pos)
      if (d.length() < 0.15 || this.timer < 0) this.pick()
      else {
        const want = Math.atan2(d.x, d.y)
        let dh = want - this.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh))
        this.heading += Math.sign(dh) * Math.min(Math.abs(dh), dt * 4)
        const speed = this.hop > 0 ? 2.8 : 1.0
        this.pos.x += Math.sin(this.heading) * speed * dt
        this.pos.y += Math.cos(this.heading) * speed * dt
        // keep clear of the trunk
        const r = this.pos.length()
        if (r < TRUNK_CLEAR) this.pos.multiplyScalar(TRUNK_CLEAR / r)
        walking = true
      }
    } else if (this.state === 'peck') {
      headPitch = Math.max(0, Math.sin(t * 9 + this.phase)) * 1.0 + 0.3
      if (this.timer < 0) this.pick()
    } else {
      headYaw = Math.sin(t * 1.7 + this.phase) * 0.8
      if (this.timer < 0) this.pick()
    }
    // A magpie's walk: a strut with the head going back and forth.
    const step = t * 9 + this.phase
    this.legs[0].rotation.x = walking ? Math.sin(step) * 0.6 : 0
    this.legs[1].rotation.x = walking ? -Math.sin(step) * 0.6 : 0
    this.body.position.y = 0.26 + (walking ? Math.abs(Math.sin(step)) * 0.025 : 0)
    this.head.position.z = 0.17 + (walking ? Math.sin(step * 2) * 0.025 : 0)
    this.head.rotation.x = headPitch
    this.head.rotation.y = headYaw
    this.body.rotation.x = headPitch * 0.25
    let y = 0
    if (this.hop > 0) { this.hop -= dt; y = Math.sin(Math.max(0, this.hop) / 0.7 * Math.PI) * 0.6 }
    this.g.position.set(this.pos.x, y, this.pos.y)
    this.g.rotation.y = this.heading
  }
}

// ---------------- the ibis ----------------
function makeIbis() {
  const g = new THREE.Group()
  const body = new THREE.Group(); g.add(body)
  body.add(part(blob, WHITE, 0, 0, 0, 0.2, 0.17, 0.34))
  const tail = part(blob, BLACK, 0, 0.02, -0.33, 0.1, 0.05, 0.12); body.add(tail)
  // Neck and head: bare and black, the long downcurved bill.
  const neck = new THREE.Group(); neck.position.set(0, 0.08, 0.26); body.add(neck)
  const neckMesh = part(stick, BLACK, 0, 0.14, 0.05, 0.035, 0.3, 0.035); neckMesh.rotation.x = 0.35; neck.add(neckMesh)
  const head = new THREE.Group(); head.position.set(0, 0.28, 0.11); neck.add(head)
  head.add(part(blob, BLACK, 0, 0, 0, 0.06, 0.06, 0.075))
  head.add(part(blob, EYE, 0.04, 0.02, 0.03, 0.011, 0.011, 0.011), part(blob, EYE, -0.04, 0.02, 0.03, 0.011, 0.011, 0.011))
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0.05), new THREE.Vector3(0, 0.0, 0.25), new THREE.Vector3(0, -0.2, 0.36))
  head.add(part(new THREE.TubeGeometry(curve, 8, 0.016, 5), BLACK))
  const wings = []
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(s * 0.15, 0.06, 0); body.add(pivot)
    const w = part(new THREE.BoxGeometry(1, 1, 1), WHITE, s * 0.32, 0, 0, 0.64, 0.025, 0.3)
    pivot.add(w)
    pivot.add(part(new THREE.BoxGeometry(1, 1, 1), BLACK, s * 0.56, -0.005, -0.06, 0.18, 0.03, 0.22)) // black tips
    wings.push(pivot)
  }
  const legs = new THREE.Group(); g.add(legs)
  for (const s of [-1, 1]) legs.add(part(stick, BLACK, s * 0.06, -0.33, 0, 0.014, 0.42, 0.014))
  g.scale.setScalar(2.1)
  return { g, body, neck, head, wings, legs }
}

const IBIS_STAND = 1.14 // body height above whatever it stands on

class Ibis {
  constructor(scene, perches, rand) {
    Object.assign(this, makeIbis())
    scene.add(this.g)
    this.rand = rand
    this.perches = perches
    this.pos = new THREE.Vector3(8, 12, 0)
    this.vel = new THREE.Vector3(0, 0, 4)
    this.state = 'circle'; this.timer = 6
    this.circleR = 8; this.circleY = 13
    this.bank = 0
    this._q = new THREE.Quaternion(); this._m = new THREE.Matrix4()
  }
  takeOff() {
    if (this.state !== 'perched') return
    this.state = 'circle'; this.timer = 7 + this.rand() * 8
    this.circleR = 7 + this.rand() * 2.5; this.circleY = 7 + this.rand() * 12
    this.vel.set(0, 3, 0).add(new THREE.Vector3(this.pos.x, 0, this.pos.z).normalize().multiplyScalar(2))
  }
  chooseLanding() {
    const ground = this.rand() < 0.3
    if (ground) {
      const p = randomGroundPoint(this.rand)
      this.target = new THREE.Vector3(p.x, IBIS_STAND, p.y)
    } else {
      const a = this.perches[Math.floor(this.rand() * this.perches.length)]
      this.target = a.p.clone(); this.target.y += IBIS_STAND - 0.1
    }
    const out = new THREE.Vector3(this.target.x, 0, this.target.z)
    if (out.lengthSq() < 0.01) out.set(1, 0, 0)
    out.normalize()
    this.approach = this.target.clone().addScaledVector(out, 3.5).add(new THREE.Vector3(0, 2, 0))
    this.state = 'approach'
  }
  tick(dt, t) {
    let desired, flap = true
    if (this.state === 'circle') {
      const flat = new THREE.Vector3(this.pos.x, 0, this.pos.z)
      const r = flat.length() || 1
      const tangent = new THREE.Vector3(-this.pos.z, 0, this.pos.x).divideScalar(r)
      desired = tangent.multiplyScalar(5)
        .addScaledVector(flat.normalize(), (this.circleR - r) * 0.8)
        .add(new THREE.Vector3(0, (this.circleY - this.pos.y) * 0.8, 0))
      this.timer -= dt
      if (this.timer < 0) this.chooseLanding()
    } else if (this.state === 'approach' || this.state === 'land') {
      const goal = this.state === 'approach' ? this.approach : this.target
      const d = goal.clone().sub(this.pos)
      const dist = d.length()
      if (this.state === 'approach' && dist < 1.2) this.state = 'land'
      if (this.state === 'land' && dist < 0.08) { this.state = 'perched'; this.timer = 5 + this.rand() * 8; this.vel.set(0, 0, 0) }
      const speed = this.state === 'land' ? Math.max(0.6, Math.min(4, dist * 1.4)) : 5
      desired = d.normalize().multiplyScalar(speed)
      flap = this.state === 'approach' || dist > 1.5
    }
    if (this.state === 'perched') {
      this.timer -= dt
      this.pos.copy(this.target)
      this.wings[0].rotation.z = this.wings[1].rotation.z = 0
      for (const w of this.wings) w.scale.set(0.45, 1, 1)
      const preen = Math.max(0, Math.sin(t * 1.3))
      this.neck.rotation.x = preen * 0.9
      this.legs.visible = true
      this.body.rotation.x = 0
      this.g.position.copy(this.pos)
      if (this.timer < 0) this.takeOff()
      return
    }
    for (const w of this.wings) w.scale.set(1, 1, 1)
    this.neck.rotation.x = 0.9 // neck out straight in flight
    this.legs.visible = this.state === 'land'
    const k = this.state === 'land' ? 5 : 1.6
    this.vel.lerp(desired, Math.min(1, k * dt))
    this.pos.addScaledVector(this.vel, dt)
    if (this.pos.y < IBIS_STAND) this.pos.y = IBIS_STAND
    // Face along the flight, banked into turns.
    const fwd = this.vel.clone()
    if (fwd.lengthSq() > 0.01) {
      const yaw = Math.atan2(fwd.x, fwd.z)
      const prevYaw = this.yaw ?? yaw
      let dy = yaw - prevYaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy))
      this.yaw = yaw
      this.bank += ((-dy / Math.max(dt, 1e-3)) * 0.35 - this.bank) * Math.min(1, dt * 3)
      const pitch = -Math.atan2(fwd.y, Math.hypot(fwd.x, fwd.z)) * 0.6
      this.g.rotation.set(0, 0, 0)
      this.g.rotation.order = 'YXZ'
      this.g.rotation.y = yaw; this.g.rotation.x = pitch; this.g.rotation.z = Math.max(-0.7, Math.min(0.7, this.bank))
    }
    const beat = flap ? Math.sin(t * (this.state === 'land' ? 14 : 9)) * 0.75 : -0.12
    this.wings[0].rotation.z = beat; this.wings[1].rotation.z = -beat
    this.g.position.copy(this.pos)
  }
}

// ---------------- XXXX tins ----------------
function canTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128
  const x = c.getContext('2d')
  const gr = x.createLinearGradient(0, 0, 0, 128)
  gr.addColorStop(0, '#f6c635'); gr.addColorStop(0.5, '#ffe27a'); gr.addColorStop(1, '#e3a91a')
  x.fillStyle = gr; x.fillRect(0, 0, 256, 128)
  x.fillStyle = '#c8102e'; x.fillRect(0, 14, 256, 8); x.fillRect(0, 106, 256, 8)
  x.font = '900 52px Impact, "Arial Black", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'
  x.lineWidth = 6; x.strokeStyle = '#fff'
  for (const cx of [64, 192]) { x.strokeText('XXXX', cx, 66); x.fillText('XXXX', cx, 66) }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function buildCans(scene, rand) {
  const tex = canTexture()
  const side = new THREE.MeshStandardMaterial({ map: tex, metalness: 0.55, roughness: 0.35 })
  const lid = new THREE.MeshStandardMaterial({ color: '#d9dadc', metalness: 0.8, roughness: 0.3 })
  const geo = new THREE.CylinderGeometry(0.2, 0.2, 0.68, 20)
  const spots = [[2.6, 1.2, 'up'], [-3.1, 2.4, 'side'], [1.2, -3.4, 'crushed'], [-2.0, -2.2, 'side'], [4.6, -1.0, 'up']]
  for (const [x, z, how] of spots) {
    const can = new THREE.Mesh(geo, [side, lid, lid])
    can.castShadow = true; can.receiveShadow = true
    const yaw = rand() * Math.PI * 2
    if (how === 'up') { can.position.set(x, 0.34, z); can.rotation.y = yaw }
    else if (how === 'side') { can.position.set(x, 0.2, z); can.rotation.set(Math.PI / 2, 0, yaw, 'YXZ') }
    else { can.scale.set(1.15, 0.45, 0.8); can.position.set(x, 0.15, z); can.rotation.set(0.15, yaw, 0.1) }
    scene.add(can)
  }
}

export function buildCritters(scene, perches) {
  const rand = mulberry32(4059) // Milton's postcode
  buildCans(scene, rand)
  const magpies = Array.from({ length: 5 }, (_, i) => new Magpie(scene, rand, i * 1.7))
  const ibis = new Ibis(scene, perches, rand)
  let last = performance.now()
  return {
    tick(now) {
      const dt = Math.min(0.05, (now - last) / 1000); last = now
      const t = now / 1000
      for (const m of magpies) m.tick(dt, t)
      ibis.tick(dt, t)
    },
    // A tap on a bird: magpies hop off, the ibis takes off.
    poke(raycaster) {
      const hitIbis = raycaster.intersectObject(ibis.g, true)[0]
      if (hitIbis) { ibis.takeOff(); return 'ibis' }
      for (const m of magpies) if (raycaster.intersectObject(m.g, true).length) { m.startle(); return 'magpie' }
      return null
    },
    objects: () => [ibis.g, ...magpies.map(m => m.g)],
  }
}
