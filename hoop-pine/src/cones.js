import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Every cone on the tree is one instance of two InstancedMeshes: the
// coloured body and the white reflective stripes. Two draw calls whether
// there are 5 cones or 5,000.

export const CONE_COLORS = [
  { id: 'orange', hex: '#ff6a13', name: 'Classic' },
  { id: 'pink', hex: '#ff4f9a', name: 'Pink' },
  { id: 'sun', hex: '#ffc21a', name: 'Sunny' },
  { id: 'mint', hex: '#22cf9c', name: 'Mint' },
  { id: 'sky', hex: '#3a9dff', name: 'Sky' },
  { id: 'grape', hex: '#9466ff', name: 'Grape' },
]
export const colorHex = id => (CONE_COLORS.find(c => c.id === id) || CONE_COLORS[0]).hex

export const CONE_SCALE = 1.0
const H = 0.62

export function coneGeometries() {
  const base = new THREE.BoxGeometry(0.5, 0.07, 0.5)
  base.translate(0, 0.035, 0)
  const body = new THREE.CylinderGeometry(0.035, 0.2, H, 16, 1, true)
  body.translate(0, 0.07 + H / 2, 0)
  const tip = new THREE.CylinderGeometry(0.0, 0.035, 0.03, 16)
  tip.translate(0, 0.07 + H + 0.015, 0)
  const bodyGeo = mergeGeometries([base.toNonIndexed(), body.toNonIndexed(), tip.toNonIndexed()].map(g => { g.deleteAttribute('uv'); return g }))
  const band = (y0, y1) => {
    const r = y => 0.2 - (0.2 - 0.035) * ((y - 0.07) / H)
    const g = new THREE.CylinderGeometry(r(y1) * 1.04, r(y0) * 1.04, y1 - y0, 16, 1, true)
    g.translate(0, (y0 + y1) / 2, 0)
    g.deleteAttribute('uv')
    return g.toNonIndexed()
  }
  const stripeGeo = mergeGeometries([band(0.27, 0.36), band(0.47, 0.54)])
  return { bodyGeo, stripeGeo }
}

const UP = new THREE.Vector3(0, 1, 0)
// How a cone stands at a spot: mostly upright, leaning a little with the surface.
export function coneQuaternion(nx, ny, nz, yaw) {
  const n = new THREE.Vector3(nx, ny, nz)
  const up = n.multiplyScalar(0.35).add(new THREE.Vector3(0, 0.65, 0)).normalize()
  const q = new THREE.Quaternion().setFromUnitVectors(UP, up)
  return q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, yaw))
}

const easeOutBack = t => { const c1 = 2.2, c3 = c1 + 1; return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2 }

export class ConeField {
  constructor(scene, capacity = 1000) {
    const { bodyGeo, stripeGeo } = coneGeometries()
    this.capacity = capacity
    this.body = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.0, emissive: '#ff3a00', emissiveIntensity: 0.06 }), capacity)
    this.stripes = new THREE.InstancedMesh(stripeGeo, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.25, emissive: '#ffffff', emissiveIntensity: 0.35 }), capacity)
    for (const m of [this.body, this.stripes]) {
      m.count = 0
      m.castShadow = true
      m.frustumCulled = false
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      scene.add(m)
    }
    this.body.setColorAt(0, new THREE.Color())
    this.items = [] // { cone, pos, quat, born, delay, wiggle }
    this._m = new THREE.Matrix4()
    this._s = new THREE.Vector3()
    this._p = new THREE.Vector3()
    this._q = new THREE.Quaternion()
    this._c = new THREE.Color()
  }

  add(cone, { delay = 0, now = performance.now(), drop = false } = {}) {
    if (this.items.length >= this.capacity) return
    const i = this.items.length
    const item = {
      cone,
      pos: new THREE.Vector3(cone.x, cone.y, cone.z),
      quat: coneQuaternion(cone.nx, cone.ny, cone.nz, cone.yaw),
      born: now + delay,
      drop,
      wiggle: -1e9,
    }
    this.items.push(item)
    this.body.count = this.stripes.count = this.items.length
    this.body.setColorAt(i, this._c.set(colorHex(cone.color)))
    this.body.instanceColor.needsUpdate = true
    this._write(i, now)
  }

  wiggle(i, now = performance.now()) { if (this.items[i]) this.items[i].wiggle = now }

  _write(i, now) {
    const it = this.items[i]
    const age = (now - it.born) / (it.drop ? 900 : 520)
    let s = age <= 0 ? 0.0001 : age >= 1 ? 1 : Math.max(0.0001, easeOutBack(age))
    this._p.copy(it.pos)
    if (it.drop && age < 1) {
      const fall = Math.max(0, 1 - age * 1.6)
      this._p.y += fall * fall * 4
      s = age <= 0 ? 0.0001 : Math.max(0.0001, Math.min(1.25, 0.6 + age))
      if (age > 0.62) s = 1 + Math.sin((age - 0.62) / 0.38 * Math.PI) * 0.25 * (1 - age)
    }
    this._q.copy(it.quat)
    const w = (now - it.wiggle) / 900
    let sx = s, sy = s
    if (w >= 0 && w < 1) {
      const k = Math.sin(w * Math.PI * 6) * (1 - w)
      sy = s * (1 + k * 0.22); sx = s * (1 - k * 0.12)
    }
    this._s.set(sx * CONE_SCALE, sy * CONE_SCALE, sx * CONE_SCALE)
    this._m.compose(this._p, this._q, this._s)
    this.body.setMatrixAt(i, this._m)
    this.stripes.setMatrixAt(i, this._m)
    return (age < 1) || (w >= 0 && w < 1)
  }

  tick(now) {
    let dirty = false
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i]
      const live = now - it.born < 1000 || now - it.wiggle < 1000
      if (live) { this._write(i, now); dirty = true }
    }
    if (dirty) { this.body.instanceMatrix.needsUpdate = true; this.stripes.instanceMatrix.needsUpdate = true }
  }

  // Generous, finger-sized picking: the nearest cone on screen within a radius,
  // skipping any hidden behind the tree.
  pick(clientX, clientY, camera, rect, occluders, radius = 38) {
    const v = new THREE.Vector3()
    const cands = []
    for (let i = 0; i < this.items.length; i++) {
      v.copy(this.items[i].pos); v.y += 0.35
      v.project(camera)
      if (v.z > 1) continue
      const sx = rect.left + (v.x + 1) / 2 * rect.width
      const sy = rect.top + (1 - v.y) / 2 * rect.height
      const d = Math.hypot(sx - clientX, sy - clientY)
      if (d < radius) cands.push({ i, d })
    }
    cands.sort((a, b) => a.d - b.d)
    const ray = new THREE.Raycaster()
    for (const c of cands.slice(0, 6)) {
      const target = this.items[c.i].pos.clone(); target.y += 0.35
      const from = camera.position
      const dir = target.clone().sub(from)
      const dist = dir.length()
      ray.set(from, dir.normalize())
      ray.far = dist - 0.4
      if (ray.intersectObjects(occluders, false).length === 0) return c.i
    }
    return -1
  }

  indexOf(id) { return this.items.findIndex(it => it.cone.id === id) }

  // Take a cone off: the last instance moves into its slot.
  remove(i, now = performance.now()) {
    const last = this.items.length - 1
    if (i < 0 || i > last) return
    if (i !== last) {
      this.items[i] = this.items[last]
      this.body.setColorAt(i, this._c.set(colorHex(this.items[i].cone.color)))
    }
    this.items.pop()
    this.body.count = this.stripes.count = this.items.length
    if (i < this.items.length) this._write(i, now)
    this.body.instanceColor.needsUpdate = true
    this.body.instanceMatrix.needsUpdate = true; this.stripes.instanceMatrix.needsUpdate = true
  }
}
