import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { mulberry32, hash3 } from './rng.js'

// A stylised hoop pine (Araucaria cunninghamii): a tall straight trunk
// banded with the "hoops" that give it its name, branches in whorls that
// reach out level and turn up at the ends, and the foliage held in dense
// tufts toward the branch tips. Built procedurally, merged into three
// meshes, and flat shaded with vertex colours.

export const TREE_HEIGHT = 21

const BARK_A = new THREE.Color('#9b7258')
const BARK_B = new THREE.Color('#7a5643')
const BRANCH = new THREE.Color('#8a6450')
const LEAVES = ['#2f8f5b', '#3aa564', '#4fb96b', '#68c46d', '#2c7d58', '#7fd17a'].map(c => new THREE.Color(c))

function colorize(geo, fn) {
  const pos = geo.attributes.position
  const nor = geo.attributes.normal
  const col = new Float32Array(pos.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    fn(c, pos.getX(i), pos.getY(i), pos.getZ(i), nor.getY(i), i)
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return geo
}

function clean(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k)
  return g
}

// A tapered limb between two points.
function limb(a, b, r0, r1, sides = 6) {
  const dir = new THREE.Vector3().subVectors(b, a)
  const len = dir.length()
  const g = new THREE.CylinderGeometry(r1, r0, len, sides, 1, false)
  g.translate(0, len / 2, 0)
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
  g.applyQuaternion(q)
  g.translate(a.x, a.y, a.z)
  return colorize(clean(g), (c, x, y, z, ny) => c.copy(BRANCH).multiplyScalar(0.85 + 0.25 * Math.max(0, ny)))
}

// A tuft: a lumpy, flattened blob of foliage.
function tuft(center, r, rand, tint) {
  let g = clean(new THREE.IcosahedronGeometry(r, 1))
  const pos = g.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    const n = 0.78 + hash3(x + center.x, y + center.y, z + center.z) * 0.38
    pos.setXYZ(i, x * n, y * n * 0.62, z * n)
  }
  g.computeVertexNormals()
  g.rotateY(rand() * Math.PI)
  g.translate(center.x, center.y, center.z)
  const base = LEAVES[Math.floor(rand() * LEAVES.length)].clone().lerp(tint, 0.15)
  const top = base.clone().lerp(new THREE.Color('#d9f59a'), 0.35)
  const under = base.clone().multiplyScalar(0.55)
  colorize(g, (c, x, y, z, ny) => {
    if (ny > 0.35) c.copy(base).lerp(top, (ny - 0.35) / 0.65)
    else c.copy(under).lerp(base, (ny + 1) / 1.35)
  })
  return g
}

export function buildTree(seed = 1953) {
  const rand = mulberry32(seed)
  const barks = []
  const limbs = []
  const leaves = []
  const anchors = [] // spots a cone could sit, for the mock API's sample data

  // Trunk, with the hoops.
  const trunk = new THREE.CylinderGeometry(0.22, 0.78, TREE_HEIGHT, 12, 60, false)
  trunk.translate(0, TREE_HEIGHT / 2, 0)
  {
    const p = trunk.attributes.position
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i)
      const ring = 1 + 0.06 * Math.sin(y * 9.5) + 0.03 * Math.sin(y * 2.1)
      const flare = y < 1.4 ? 1 + (1.4 - y) ** 2 * 0.35 : 1
      p.setX(i, p.getX(i) * ring * flare)
      p.setZ(i, p.getZ(i) * ring * flare)
    }
  }
  const tr = clean(trunk)
  tr.computeVertexNormals()
  colorize(tr, (c, x, y, z) => {
    const band = Math.floor(y * 3.0) % 2
    c.copy(band ? BARK_A : BARK_B)
    c.multiplyScalar(0.92 + hash3(0, Math.floor(y * 3), 0) * 0.16)
  })
  barks.push(tr)

  // Whorls of branches.
  const tint = new THREE.Color('#ffd27a')
  let y = 4.6
  let turn = 0
  while (y < TREE_HEIGHT - 1.2) {
    const h = (y - 5) / (TREE_HEIGHT - 6)
    const count = 4 + (rand() < 0.5 ? 1 : 0)
    const reach = 1.4 + 3.6 * Math.pow(1 - h, 0.8) * (0.75 + rand() * 0.5)
    turn += 0.9 + rand() * 0.6
    for (let k = 0; k < count; k++) {
      if (rand() < 0.12) continue // a gap, as real crowns have
      const a = turn + (k / count) * Math.PI * 2 + (rand() - 0.5) * 0.5
      const dir = new THREE.Vector3(Math.cos(a), 0.05 + rand() * 0.15, Math.sin(a)).normalize()
      const trunkR = 0.78 - h * 0.5
      const p0 = new THREE.Vector3(Math.cos(a) * trunkR * 0.7, y, Math.sin(a) * trunkR * 0.7)
      const p1 = p0.clone().addScaledVector(dir, reach * 0.7)
      const up = dir.clone(); up.y += 0.9; up.normalize()
      const p2 = p1.clone().addScaledVector(up, reach * 0.4)
      const r0 = 0.13 * (1 - h * 0.5)
      limbs.push(limb(p0, p1, r0, r0 * 0.7, 6), limb(p1, p2, r0 * 0.7, r0 * 0.35, 6))

      // Hoop pine foliage sits in dense pom-poms at the upturned tips.
      const tipR = (0.75 + reach * 0.12) * (0.85 + rand() * 0.3) * (1 - h * 0.3)
      const clumps = [[1.0, 0, 0, 0], [0.62, 0.55, -0.15, 0.1], [0.58, -0.5, -0.1, -0.2]]
      if (reach > 2.4) clumps.push([0.55, 0, -0.35, 0])
      const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize()
      for (const [k, sOff, uOff, fOff] of clumps) {
        if (k < 1 && rand() < 0.25) continue
        const r = tipR * k
        const at = p2.clone().addScaledVector(side, sOff * tipR).addScaledVector(dir, fOff * tipR - (k < 1 ? 0.3 * tipR : 0))
        at.y += uOff * tipR + r * 0.2
        leaves.push(tuft(at, r, rand, tint))
        anchors.push({ p: at.clone().add(new THREE.Vector3(0, r * 0.6, 0)), n: new THREE.Vector3(0, 1, 0) })
      }
      // and a smaller tuft partway along longer branches
      if (reach > 2.2) {
        const at = p1.clone(); const r = tipR * 0.5; at.y += r * 0.3
        leaves.push(tuft(at, r, rand, tint))
        anchors.push({ p: at.clone().add(new THREE.Vector3(0, r * 0.6, 0)), n: new THREE.Vector3(0, 1, 0) })
      }
      anchors.push({ p: p1.clone().add(new THREE.Vector3(0, r0 * 0.8, 0)), n: new THREE.Vector3(0, 1, 0) })
    }
    y += 1.3 + rand() * 0.45
  }

  // The crown at the top.
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4
    const at = new THREE.Vector3(Math.cos(a) * (i ? 0.7 : 0), TREE_HEIGHT - 0.6 + (i ? 0 : 0.7), Math.sin(a) * (i ? 0.7 : 0))
    const r = i ? 0.6 : 0.75
    leaves.push(tuft(at, r, rand, tint))
    anchors.push({ p: at.clone().add(new THREE.Vector3(0, r * 0.62, 0)), n: new THREE.Vector3(0, 1, 0) })
  }

  const barkMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 })
  const leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8 })

  const group = new THREE.Group()
  const barkMesh = new THREE.Mesh(mergeGeometries(barks.concat(limbs)), barkMat)
  const leafMesh = new THREE.Mesh(mergeGeometries(leaves), leafMat)
  for (const m of [barkMesh, leafMesh]) { m.castShadow = true; m.receiveShadow = true; group.add(m) }
  group.userData.pickables = [barkMesh, leafMesh]
  return { group, anchors }
}
