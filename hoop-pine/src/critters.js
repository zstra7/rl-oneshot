import * as THREE from 'three'
import { mulberry32 } from './rng.js'
import { Ibis } from './ibis.js'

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

// A tin you can tap: it jumps, tumbles, bounces twice and settles back.
class Can {
  constructor(scene, mesh) {
    this.mesh = mesh
    this.rest = mesh.position.clone()
    this.restQ = mesh.quaternion.clone()
    this.y = 0; this.vy = 0; this.spin = 0; this.angle = 0
    this.axis = new THREE.Vector3(1, 0, 0)
    this.air = false; this.settle = 1
    // a bigger, unseen target, so a finger can find it
    const hit = new THREE.Mesh(new THREE.SphereGeometry(0.75, 8, 6), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }))
    hit.position.copy(this.rest); hit.userData.can = this
    scene.add(hit)
    this.hit = hit
    this._q = new THREE.Quaternion()
  }
  jump() {
    this.vy = 6 + Math.random() * 2.5
    this.spin = (Math.random() < 0.5 ? -1 : 1) * (9 + Math.random() * 6)
    this.axis.set(Math.random() - 0.5, Math.random() * 0.4, Math.random() - 0.5).normalize()
    this.air = true; this.settle = 0
  }
  tick(dt) {
    if (this.air) {
      this.vy -= 18 * dt
      this.y += this.vy * dt
      this.angle += this.spin * dt
      if (this.y <= 0) {
        this.y = 0
        if (this.vy < -2.2) { this.vy = -this.vy * 0.36; this.spin *= 0.45 }
        else { this.air = false; this.vy = 0 }
      }
      this._q.setFromAxisAngle(this.axis, this.angle)
      this.mesh.quaternion.copy(this.restQ).premultiply(this._q)
    } else if (this.settle < 1) {
      this.settle = Math.min(1, this.settle + dt * 3)
      this.mesh.quaternion.slerp(this.restQ, Math.min(1, dt * 10))
      if (this.settle >= 1) { this.mesh.quaternion.copy(this.restQ); this.angle = 0 }
    } else return
    const squash = !this.air && this.settle < 0.3 ? 1 - Math.sin(this.settle / 0.3 * Math.PI) * 0.15 : 1
    this.mesh.position.set(this.rest.x, this.rest.y + this.y, this.rest.z)
    this.mesh.scale.copy(this.baseScale).multiply(new THREE.Vector3(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash)))
  }
}

function buildCans(scene, rand) {
  const tex = canTexture()
  const side = new THREE.MeshStandardMaterial({ map: tex, metalness: 0.55, roughness: 0.35 })
  const lid = new THREE.MeshStandardMaterial({ color: '#d9dadc', metalness: 0.8, roughness: 0.3 })
  const geo = new THREE.CylinderGeometry(0.2, 0.2, 0.68, 20)
  const spots = [[2.6, 1.2, 'up'], [-3.1, 2.4, 'side'], [1.2, -3.4, 'crushed'], [-2.0, -2.2, 'side'], [4.6, -1.0, 'up']]
  const cans = []
  for (const [x, z, how] of spots) {
    const can = new THREE.Mesh(geo, [side, lid, lid])
    can.castShadow = true; can.receiveShadow = true
    const yaw = rand() * Math.PI * 2
    if (how === 'up') { can.position.set(x, 0.34, z); can.rotation.y = yaw }
    else if (how === 'side') { can.position.set(x, 0.2, z); can.rotation.set(Math.PI / 2, 0, yaw, 'YXZ') }
    else { can.scale.set(1.15, 0.45, 0.8); can.position.set(x, 0.15, z); can.rotation.set(0.15, yaw, 0.1) }
    scene.add(can)
    const c = new Can(scene, can)
    c.baseScale = can.scale.clone()
    cans.push(c)
  }
  return cans
}

export function buildCritters(scene, perches, pickables) {
  const rand = mulberry32(4059) // Milton's postcode
  const cans = buildCans(scene, rand)
  const magpies = Array.from({ length: 3 }, (_, i) => new Magpie(scene, rand, i * 1.7))
  const ibis = new Ibis(scene, perches, pickables, rand)
  let last = performance.now()
  return {
    tick(now) {
      const dt = Math.min(0.05, (now - last) / 1000); last = now
      const t = now / 1000
      for (const m of magpies) m.tick(dt, t)
      ibis.tick(dt, t)
      for (const c of cans) c.tick(dt)
    },
    // A tap on a bird or a tin: magpies hop off, the ibis takes off, tins jump.
    poke(raycaster) {
      const hitIbis = raycaster.intersectObject(ibis.g, true)[0]
      if (hitIbis) return ibis.takeOff(true) ? 'ibis' : 'flying'
      for (const m of magpies) if (raycaster.intersectObject(m.g, true).length) { m.startle(); return 'magpie' }
      const hits = raycaster.intersectObjects(cans.map(c => c.hit), false)
      if (hits.length) {
        const can = hits[0].object.userData.can
        can.jump()
        // the magpies nearby don't love it
        for (const m of magpies) if (m.pos.distanceTo(new THREE.Vector2(can.rest.x, can.rest.z)) < 2.6) m.startle()
        return 'can'
      }
      return null
    },
    objects: () => [ibis.g, ...magpies.map(m => m.g)],
    ibis,
  }
}
