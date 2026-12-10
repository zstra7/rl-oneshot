import * as THREE from 'three'

// The Australian white ibis, Milton's bin chicken.
//
// What makes it read as an ibis, and each is built in here:
// - In flight the neck is stretched straight out and the legs trail behind.
// - It flaps in bursts and glides between them, wings held in a shallow V.
// - The wing is jointed: the hand lags the arm on each beat and tucks on the
//   upstroke, so the beat ripples out along the wing.
// - It comes in to land on a curve from outside the tree, flares (body up,
//   wings swept forward, quick deep backbeats, legs swung forward), settles,
//   and folds its wings along its back.
// - On the grass it walks with a bob and probes the ground with that bill.
//   In the tree it stands, looks about, preens, and now and then stretches.
//
// All motion is on smooth curves (a looping circuit round the tree, and
// Hermite curves in and out of it), and every pose blends with springs, so
// nothing snaps.

const S = 2.1 // model scale
const HIP_Y = -0.07
const STAND = (0.4 + 0.07 + 0.015) * S // body centre above the ground when standing
const SPEED = 5.2

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.7, ...extra })
const WHITE = mat('#f7f5f0'), BLACK = mat('#1c1a20'), SKIN = mat('#2a2328'), EYE = mat('#3a1d14', { roughness: 0.2 })
const WING_W = mat('#fbfaf6', { side: THREE.DoubleSide, emissive: '#fff4ea', emissiveIntensity: 0.28, roughness: 0.9 }), WING_B = mat('#1c1a20', { side: THREE.DoubleSide })
const blob = new THREE.IcosahedronGeometry(1, 2)

function mesh(geo, m, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const o = new THREE.Mesh(geo, m)
  o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true
  return o
}
// A flat wing panel in the XZ plane from a 2D outline (x = span, y = toward the back).
function panel(pts, m) {
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.014, bevelEnabled: false })
  g.translate(0, 0, -0.007)
  g.rotateX(-Math.PI / 2)
  return mesh(g, m)
}

const damp = (x, target, k, dt) => x + (target - x) * (1 - Math.exp(-k * dt))
const dampAngle = (x, target, k, dt) => { let d = target - x; d = Math.atan2(Math.sin(d), Math.cos(d)); return x + d * (1 - Math.exp(-k * dt)) }
const lerp = (a, b, t) => a + (b - a) * t
const smooth = t => t * t * (3 - 2 * t)

function build() {
  const g = new THREE.Group()         // position + heading
  const pose = new THREE.Group()      // pitch, roll, bob
  g.add(pose)
  pose.rotation.order = 'YXZ'
  const body = new THREE.Group(); pose.add(body)
  body.add(mesh(blob, WHITE, 0, 0, 0, 0.16, 0.15, 0.3))
  body.add(mesh(blob, WHITE, 0, 0.02, 0.2, 0.11, 0.11, 0.14))       // chest
  // the black plumes over the tail
  for (const [x, r] of [[-0.05, 0.25], [0, 0.15], [0.05, -0.2]]) {
    const p = mesh(new THREE.ConeGeometry(0.035, 0.2, 5), BLACK, x, 0.04, -0.3)
    p.rotation.set(-Math.PI / 2 - 0.3, r, 0); body.add(p)
  }
  body.add(mesh(blob, WHITE, 0, -0.01, -0.3, 0.09, 0.04, 0.1))     // tail

  // Neck: three joints, then the head. Each segment points along its own +y.
  const L = 0.13
  const neck = []
  let parent = body
  const base = new THREE.Group(); base.position.set(0, 0.05, 0.27); body.add(base)
  parent = base
  for (let i = 0; i < 3; i++) {
    const j = new THREE.Group()
    if (i > 0) j.position.y = L
    parent.add(j)
    j.add(mesh(new THREE.CylinderGeometry(0.03 - i * 0.004, 0.04 - i * 0.004, L + 0.02, 7), i === 0 ? WHITE : SKIN, 0, L / 2, 0))
    neck.push(j); parent = j
  }
  const head = new THREE.Group(); head.position.y = L; parent.add(head)
  head.add(mesh(blob, SKIN, 0, 0.03, 0, 0.045, 0.06, 0.05))
  head.add(mesh(blob, EYE, 0.035, 0.04, -0.01, 0.012, 0.012, 0.012), mesh(blob, EYE, -0.035, 0.04, -0.01, 0.012, 0.012, 0.012))
  const bill = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.07, 0), new THREE.Vector3(0, 0.27, 0), new THREE.Vector3(0, 0.4, 0.17))
  head.add(mesh(new THREE.TubeGeometry(bill, 12, 0.014, 6), SKIN))
  head.add(mesh(blob, SKIN, 0, 0.09, 0, 0.022, 0.03, 0.022))         // bill base

  // Wings: an arm and a hand, black along the tips.
  const wings = []
  for (const s of [-1, 1]) {
    const arm = new THREE.Group(); arm.rotation.order = 'ZYX'
    arm.position.set(s * 0.12, 0.07, 0.1); body.add(arm)
    const flip = s < 0 ? -1 : 1
    const A = [[0, -0.05], [0.12, -0.07], [0.26, -0.06], [0.37, -0.045], [0.37, 0.2], [0.28, 0.23], [0.16, 0.26], [0.05, 0.25], [0, 0.2]].map(([x, y]) => [x * flip, y])
    arm.add(panel(A, WING_W))
    const hand = new THREE.Group(); hand.rotation.order = 'ZYX'; hand.position.x = s * 0.36; arm.add(hand)
    hand.add(panel([[0, -0.045], [0.18, -0.025], [0.18, 0.16], [0.08, 0.19], [0, 0.2]].map(([x, y]) => [x * flip, y]), WING_W))
    // black primaries, spread a little like fingers
    hand.add(panel([[0.17, -0.026], [0.3, 0.0], [0.4, 0.035], [0.36, 0.06], [0.39, 0.085], [0.33, 0.1], [0.35, 0.13], [0.28, 0.13], [0.29, 0.165], [0.17, 0.165]].map(([x, y]) => [x * flip, y]), WING_B))
    wings.push({ s, arm, hand })
  }

  // Legs: hip, tibia, ankle (the joint that bends backward), tarsus, toes.
  const legs = []
  for (const s of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(s * 0.05, HIP_Y, 0.0); body.add(hip)
    hip.add(mesh(new THREE.CylinderGeometry(0.02, 0.026, 0.2, 6), SKIN, 0, -0.1, 0))
    const ankle = new THREE.Group(); ankle.position.y = -0.2; hip.add(ankle)
    ankle.add(mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.22, 5), SKIN, 0, -0.11, 0))
    const foot = new THREE.Group(); foot.position.y = -0.22; ankle.add(foot)
    for (const a of [-0.5, 0, 0.5]) {
      const toe = mesh(new THREE.BoxGeometry(0.012, 0.01, 0.09), SKIN, Math.sin(a) * 0.03, -0.005, 0.04)
      toe.rotation.y = a; foot.add(toe)
    }
    legs.push({ s, hip, ankle, foot })
  }
  g.scale.setScalar(S)
  return { g, pose, body, base, neck, head, wings, legs }
}

// Neck poses: [base, mid, top, head] pitch angles, plus base yaw.
const NECK = {
  fly: [1.5, 0.03, 0.03, 0.05, 0],
  stand: [0.3, -0.5, 0.55, 0.95, 0],
  alert: [0.05, -0.15, 0.25, 1.05, 0],
  probe: [2.05, 0.35, 0.3, 0.35, 0],
  preen: [-0.2, -1.1, -0.9, 1.2, 1.4],
  flare: [0.9, 0.2, 0.1, 0.5, 0],
}

export class Ibis {
  constructor(scene, perches, pickables, rand) {
    Object.assign(this, build())
    scene.add(this.g)
    this.rand = rand
    this.perches = this.validPerches(perches, pickables)
    // the circuit round the tree
    this.theta = 0
    this.circuit = { r: 8.6, y: 12.5, ph: 0 }
    this.pos = this.circuitAt(this.theta)
    this.vel = this.circuitVel(this.theta)
    this.mode = 'cruise'
    this.timer = 4 + rand() * 4
    this.landing = null
    // animation state, all sprung
    this.flapPhase = 0; this.flapAmp = 0.8; this.flapFreq = 3.3; this.glide = 0; this.flapClock = 0
    this.fold = 0; this.legTrail = 1; this.legReach = 0; this.crouch = 0
    this.pitch = 0; this.roll = 0; this.yaw = 0; this.flare = 0
    this.neckNow = NECK.fly.slice(); this.neckWant = 'fly'
    this.walkPhase = 0; this.walking = 0; this.headYaw = 0
    this.lastVel = this.vel.clone()
  }

  validPerches(anchors, pickables) {
    const ray = new THREE.Raycaster()
    const ok = []
    for (const a of anchors) {
      const p = a.p
      const r = Math.hypot(p.x, p.z)
      if (r < 2.6 || p.y < 6 || p.y > 19.5) continue
      const out = new THREE.Vector3(p.x, 0, p.z).normalize()
      const pre = this.preFor(p, out, false)
      const from = p.clone().add(new THREE.Vector3(0, 0.9, 0))
      const dir = pre.clone().sub(from); const len = dir.length()
      ray.set(from, dir.normalize()); ray.far = len
      if (ray.intersectObjects(pickables, false).length) continue
      ray.set(p.clone().add(new THREE.Vector3(0, 0.1, 0)), new THREE.Vector3(0, 1, 0)); ray.far = 2.2
      if (ray.intersectObjects(pickables, false).length) continue
      ok.push(p.clone())
    }
    return ok.length ? ok : anchors.map(a => a.p.clone())
  }

  circuitAt(th, out = new THREE.Vector3()) {
    const c = this.circuit
    const r = c.r + 1.1 * Math.sin(th * 1.3 + c.ph)
    const y = c.y + 2.6 * Math.sin(th * 0.7 + c.ph * 0.5)
    return out.set(Math.cos(th) * r, y, Math.sin(th) * r)
  }
  circuitVel(th) {
    const a = this.circuitAt(th), b = this.circuitAt(th + 0.001)
    return b.sub(a).normalize().multiplyScalar(SPEED)
  }
  dTheta(th) { // radians per second to fly the circuit at SPEED
    const a = this.circuitAt(th), b = this.circuitAt(th + 0.001)
    return SPEED / (a.distanceTo(b) / 0.001)
  }

  preFor(target, out, ground) {
    const tangent = new THREE.Vector3(-out.z, 0, out.x) // the way the circuit goes
    return target.clone().addScaledVector(out, ground ? 3.2 : 2.6).add(new THREE.Vector3(0, ground ? 1.6 : 1.1, 0)).addScaledVector(tangent, -1.6)
  }

  // A Hermite path from p0 (velocity v0) to p1 (velocity v1) over T seconds.
  path(p0, v0, p1, v1, T, kind) {
    return { p0: p0.clone(), v0: v0.clone().multiplyScalar(T), p1: p1.clone(), v1: v1.clone().multiplyScalar(T), T, t: 0, kind }
  }
  pathAt(h, u, out) {
    const u2 = u * u, u3 = u2 * u
    const a = 2 * u3 - 3 * u2 + 1, b = u3 - 2 * u2 + u, c = -2 * u3 + 3 * u2, d = u3 - u2
    return out.set(0, 0, 0).addScaledVector(h.p0, a).addScaledVector(h.v0, b).addScaledVector(h.p1, c).addScaledVector(h.v1, d)
  }

  chooseLanding() {
    const ground = this.forceGround ?? this.rand() < 0.4
    let target
    if (ground) {
      const a = this.rand() * Math.PI * 2, r = 3.4 + this.rand() * 2.8
      target = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r)
    } else {
      target = this.perches[Math.floor(this.rand() * this.perches.length)].clone()
      target.y += 0.12 // stand on the tuft, not in it
    }
    const out = new THREE.Vector3(target.x, 0, target.z).normalize()
    this.landing = { target, out, ground, pre: this.preFor(target, out, ground), angle: Math.atan2(target.z, target.x) }
  }

  startApproach() {
    const L = this.landing
    // Into the pre-point along a curve, then the final flare onto the spot.
    const inDir = L.target.clone().sub(L.pre).normalize()
    const T1 = Math.max(1.2, this.pos.distanceTo(L.pre) / (SPEED * 0.9))
    this.seg = [
      this.path(this.pos, this.vel, L.pre, inDir.clone().multiplyScalar(3.6), T1, 'approach'),
      this.path(L.pre, inDir.clone().multiplyScalar(3.6), L.target.clone().add(new THREE.Vector3(0, STAND, 0)), new THREE.Vector3(0, -0.5, 0).addScaledVector(inDir, 0.3), 1.6, 'flare'),
    ]
    this.mode = 'path'
  }

  takeOff(startled = false) {
    if (this.mode !== 'perched' && this.mode !== 'ground') return false
    this.mode = 'crouch'; this.timer = startled ? 0.15 : 0.35
    return true
  }
  launch() {
    // Leave outward and up, and join the circuit a little ahead.
    const here = Math.atan2(this.pos.z, this.pos.x)
    this.circuit = { r: 8 + this.rand() * 1.6, y: 10 + this.rand() * 5, ph: this.rand() * 6 }
    const th = here + 0.9 + this.rand() * 0.5
    const out = new THREE.Vector3(this.pos.x, 0, this.pos.z).normalize()
    const v0 = out.multiplyScalar(2.2).add(new THREE.Vector3(0, 3.2, 0)).add(new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)).multiplyScalar(1.2))
    const p1 = this.circuitAt(th)
    this.seg = [this.path(this.pos, v0, p1, this.circuitVel(th), Math.max(2.2, this.pos.distanceTo(p1) / 3.6), 'climb')]
    this.joinTheta = th
    this.mode = 'path'
    this.burst = 1.4 // a few hard beats to get up
  }

  // ------------------------------------------------------------
  tick(dt, t) {
    const prevPos = this.pos.clone()
    let flying = true, wantFlap = true, flareTarget = 0, legTrail = 1, legReach = 0
    let neck = 'fly', bodyPitchExtra = 0
    this.burst = Math.max(0, (this.burst || 0) - dt)

    if (this.mode === 'cruise') {
      this.theta += this.dTheta(this.theta) * dt
      this.circuitAt(this.theta, this.pos)
      this.timer -= dt
      if (this.timer < 0 && !this.landing) this.chooseLanding()
      if (this.landing) {
        let d = this.landing.angle - this.theta
        d = ((d % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
        if (d > 0.9 && d < 1.6) this.startApproach()
      }
      // flap in bursts, glide between
      this.flapClock -= dt
      if (this.flapClock < 0) { this.glide = this.glide ? 0 : 1; this.flapClock = this.glide ? 1.2 + this.rand() * 1.6 : 1.6 + this.rand() * 1.4 }
      wantFlap = !this.glide || this.vel.y > 0.6
    } else if (this.mode === 'path') {
      const h = this.seg[0]
      h.t += dt
      let u = Math.min(1, h.t / h.T)
      this.pathAt(h, u, this.pos)
      if (h.kind === 'flare') {
        flareTarget = smooth(Math.min(1, u * 1.4))
        legReach = smooth(Math.max(0, (u - 0.35) / 0.5))
        legTrail = 1 - smooth(Math.min(1, u * 2))
        neck = 'flare'
      } else if (h.kind === 'approach') {
        wantFlap = u < 0.35 || this.vel.y > 0.4
        legTrail = 1
      } else if (h.kind === 'climb') {
        legTrail = smooth(Math.min(1, u * 3))
      }
      if (u >= 1) {
        this.seg.shift()
        if (h.kind === 'flare') { this.touchdown(); flying = false }
        else if (h.kind === 'climb') { this.mode = 'cruise'; this.theta = this.joinTheta; this.timer = 7 + this.rand() * 8; this.landing = null }
      }
    }

    if (this.mode === 'settle' || this.mode === 'perched' || this.mode === 'ground' || this.mode === 'crouch') {
      flying = false
      this.groundTick(dt, t)
      neck = this.neckWant
      legTrail = 0; legReach = 0
      if (this.mode === 'crouch') {
        this.timer -= dt
        this.crouch = damp(this.crouch, 1, 18, dt)
        neck = 'alert'
        if (this.timer < 0) { this.crouch = 0; this.launch() }
      }
    }

    // velocity from the motion itself, so it is always what the eye sees
    if (dt > 0) {
      const v = this.pos.clone().sub(prevPos).divideScalar(dt)
      this.acc = v.clone().sub(this.vel).divideScalar(dt)
      if (flying) this.vel.lerp(v, 0.5); else this.vel.set(0, 0, 0)
    }

    // ---- orientation ----
    if (flying) {
      const hs = Math.hypot(this.vel.x, this.vel.z)
      if (hs > 0.3) this.yaw = dampAngle(this.yaw, Math.atan2(this.vel.x, this.vel.z), 8, dt)
      const climb = Math.atan2(this.vel.y, Math.max(hs, 0.5))
      // bank into the turn: lateral acceleration against gravity
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw))
      const lat = this.acc ? this.acc.dot(right) : 0
      const bank = Math.max(-0.75, Math.min(0.75, Math.atan2(lat, 9.8)))
      this.roll = damp(this.roll, bank, 4, dt)
      this.flare = damp(this.flare, flareTarget, 6, dt)
      this.pitch = damp(this.pitch, -climb * 0.7 - this.flare * 0.75, 5, dt)
    } else {
      this.roll = damp(this.roll, 0, 8, dt)
      this.flare = damp(this.flare, 0, 5, dt)
      this.pitch = damp(this.pitch, -0.22 + bodyPitchExtra + (this.neckWant === 'probe' ? 0.25 : 0), 6, dt)
    }

    // ---- wings ----
    const settling = this.mode === 'settle'
    const wantFold = flying ? 0 : (settling && this.timer > 0.45 ? 0.35 : 1)
    this.fold = damp(this.fold, wantFold, flying ? 10 : 3.2, dt)
    const flaring = this.flare > 0.2
    const freq = flaring ? 4.6 : this.burst > 0 ? 4.2 : 3.2
    this.flapFreq = damp(this.flapFreq, freq, 5, dt)
    const amp = !flying ? (settling ? 0.5 : 0) : flaring ? 1.05 : this.burst > 0 ? 1.0 : wantFlap ? 0.72 : 0
    this.flapAmp = damp(this.flapAmp, amp, 3.5, dt)
    this.flapPhase += dt * Math.PI * 2 * this.flapFreq
    const ph = this.flapPhase
    // a quicker downstroke than upstroke
    const stroke = Math.sin(ph + 0.45 * Math.sin(ph))
    const glideSet = 0.1 // shallow V while gliding
    const armZ = glideSet + this.flapAmp * stroke * 0.85
    const handZ = 0.05 + this.flapAmp * Math.sin(ph - 0.9) * 0.55
    const handTuck = this.flapAmp * Math.max(0, Math.cos(ph - 0.3)) * 0.45 // hand sweeps back on the upstroke
    const forward = this.flare * 0.5 + this.flapAmp * Math.max(0, -Math.cos(ph)) * 0.12
    const stretch = this.stretch || 0
    for (const w of this.wings) {
      const s = w.s
      const fz = lerp(armZ, 1.5, this.fold), fy = lerp(-forward + 0.05, 1.42, this.fold)
      const sz = lerp(fz, 1.1, stretch), sy = lerp(fy, -0.1, stretch)
      w.arm.rotation.set(lerp(0.05, -0.15, this.fold), s * sy, s * sz)
      w.hand.rotation.set(0, s * lerp(handTuck, 0.12, this.fold), s * lerp(lerp(handZ, 0.3, this.fold), 0.15, stretch))
    }

    // ---- legs ----
    this.legTrail = damp(this.legTrail, legTrail, 6, dt)
    this.legReach = damp(this.legReach, legReach, 7, dt)
    for (const [i, l] of this.legs.entries()) {
      const step = this.walkPhase + i * Math.PI
      const walkHip = this.walking * Math.sin(step) * 0.42
      const walkLift = this.walking * Math.max(0, -Math.cos(step)) * 0.7
      let hip = -0.35 + walkHip - this.crouch * 0.4
      let ankle = 0.35 + walkLift + this.crouch * 0.9
      hip = lerp(hip, 1.55, this.legTrail); ankle = lerp(ankle, 0.0, this.legTrail)
      hip = lerp(hip, -0.75, this.legReach); ankle = lerp(ankle, 0.5, this.legReach)
      l.hip.rotation.x = hip; l.ankle.rotation.x = ankle
      l.foot.rotation.x = lerp(-hip - ankle, 0.4, this.legTrail)
    }

    // ---- neck ----
    const target = NECK[neck] || NECK.stand
    const k = neck === 'probe' ? 9 : 5
    for (let i = 0; i < 5; i++) this.neckNow[i] = damp(this.neckNow[i], target[i] * (i === 4 ? (this.preenSide || 1) : 1), k, dt)
    const bob = this.walking * Math.sin(this.walkPhase * 2) * 0.12
    this.base.rotation.set(this.neckNow[0] + bob, this.neckNow[4] + this.headYaw * 0.4, 0)
    this.neck[1].rotation.x = this.neckNow[1] - bob * 0.5
    this.neck[2].rotation.x = this.neckNow[2]
    this.head.rotation.set(this.neckNow[3], this.headYaw * 0.6, 0)
    if (this.mode !== 'ground' && this.mode !== 'perched') this.headYaw = damp(this.headYaw, 0, 4, dt)

    // ---- place it ----
    const bodyBob = flying ? -0.06 * this.flapAmp * Math.sin(ph) : -this.crouch * 0.12 - Math.abs(Math.sin(this.walkPhase)) * 0.02 * this.walking
    this.g.position.copy(this.pos)
    this.g.rotation.set(0, this.yaw, 0)
    this.pose.rotation.set(this.pitch, 0, -this.roll)
    this.pose.position.y = bodyBob / S
  }

  touchdown() {
    const L = this.landing
    this.pos.copy(L.target).add(new THREE.Vector3(0, STAND, 0))
    this.ground = L.ground
    this.mode = 'settle'; this.timer = 0.9
    this.crouch = 0.8 // knees take the landing
    this.landing = null
    this.neckWant = 'alert'
  }

  groundTick(dt, t) {
    this.crouch = this.mode === 'crouch' ? this.crouch : damp(this.crouch, 0, 5, dt)
    if (this.mode === 'settle') {
      this.timer -= dt
      if (this.timer < 0) { this.mode = this.ground ? 'ground' : 'perched'; this.stay = this.ground ? 14 + this.rand() * 8 : 10 + this.rand() * 8; this.act = null }
      return
    }
    if (this.mode === 'crouch') return
    this.stay -= dt
    if (this.stay < 0) { this.takeOff(); return }
    // pick something to do
    if (!this.act || this.act.t < 0) {
      const r = this.rand()
      if (this.ground) {
        if (r < 0.45) {
          const a = this.rand() * Math.PI * 2, d = 0.8 + this.rand() * 1.6
          const goal = new THREE.Vector3(this.pos.x + Math.cos(a) * d, 0, this.pos.z + Math.sin(a) * d)
          const gr = Math.hypot(goal.x, goal.z)
          if (gr > 6.6) goal.multiplyScalar(6.6 / gr)
          if (gr < 2.2) goal.multiplyScalar(2.2 / gr)
          this.act = { kind: 'walk', goal, t: 6 }
        } else if (r < 0.85) this.act = { kind: 'probe', t: 1.8 + this.rand() * 2 }
        else this.act = { kind: 'look', t: 1.5 + this.rand() * 1.5, look: (this.rand() - 0.5) * 2 }
      } else {
        if (r < 0.35) this.act = { kind: 'preen', t: 2 + this.rand() * 2 }
        else if (r < 0.5) this.act = { kind: 'stretch', t: 1.6 }
        else this.act = { kind: 'look', t: 1.5 + this.rand() * 2, look: (this.rand() - 0.5) * 2.2 }
        this.preenSide = this.rand() < 0.5 ? -1 : 1
      }
    }
    const a = this.act
    a.t -= dt
    this.neckWant = 'stand'
    let walking = 0
    this.stretch = damp(this.stretch || 0, a.kind === 'stretch' && a.t > 0.3 && a.t < 1.4 ? 1 : 0, 6, dt)
    if (a.kind === 'walk') {
      const d = a.goal.clone().sub(this.pos).setY(0)
      if (d.length() < 0.1) a.t = -1
      else {
        this.yaw = dampAngle(this.yaw, Math.atan2(d.x, d.z), 4, dt)
        const sp = 0.55
        this.pos.x += Math.sin(this.yaw) * sp * dt; this.pos.z += Math.cos(this.yaw) * sp * dt
        walking = 1
      }
    } else if (a.kind === 'probe') {
      // jab, jab, jab
      this.neckWant = Math.sin(t * 7) > -0.2 ? 'probe' : 'stand'
    } else if (a.kind === 'preen') {
      this.neckWant = 'preen'
    } else if (a.kind === 'look') {
      this.neckWant = 'alert'
      this.headYaw = damp(this.headYaw, a.look, 3, dt)
    }
    this.walking = damp(this.walking, walking, 6, dt)
    this.walkPhase += dt * 7 * this.walking
  }
}
