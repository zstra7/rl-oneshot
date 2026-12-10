import * as THREE from 'three'
import { mulberry32 } from './rng.js'

// Golden-hour sky, a grassy island for the tree to stand on, warm light,
// and a drift of little sparkles in the air.

export function buildWorld(scene) {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(400, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color('#6fb3ff') },
        mid: { value: new THREE.Color('#ffd9c2') },
        low: { value: new THREE.Color('#ffb59e') },
      },
      vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 low; varying vec3 vP;
        void main(){ float h = normalize(vP).y;
          vec3 c = h > 0.0 ? mix(mid, top, smoothstep(0.0, 0.55, h)) : mix(mid, low, smoothstep(0.0, -0.25, h));
          gl_FragColor = vec4(c, 1.0); }`,
    }),
  )
  scene.add(sky)
  scene.fog = new THREE.Fog('#ffd6c4', 60, 160)

  scene.add(new THREE.HemisphereLight('#cfe6ff', '#e0a27a', 1.25))
  const sun = new THREE.DirectionalLight('#fff0d6', 2.4)
  sun.position.set(14, 30, 12)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  const s = sun.shadow.camera
  s.left = -14; s.right = 14; s.top = 24; s.bottom = -6; s.near = 5; s.far = 80
  sun.shadow.bias = -0.0008
  sun.shadow.normalBias = 0.04
  sun.target.position.set(0, 9, 0)
  scene.add(sun, sun.target)

  // The island.
  const rand = mulberry32(7)
  const top = new THREE.CylinderGeometry(9, 8.2, 1.4, 36, 1).toNonIndexed()
  {
    const p = top.attributes.position
    const col = new Float32Array(p.count * 3)
    const grass = new THREE.Color('#8fd36b'), grass2 = new THREE.Color('#a9e07a'), dirt = new THREE.Color('#c8875c')
    for (let i = 0; i < p.count; i += 3) {
      const yAvg = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3
      const c = yAvg > 0.69 ? (rand() < 0.5 ? grass : grass2) : dirt.clone().multiplyScalar(0.9 + rand() * 0.15)
      for (let k = 0; k < 3; k++) { col[(i + k) * 3] = c.r; col[(i + k) * 3 + 1] = c.g; col[(i + k) * 3 + 2] = c.b }
    }
    top.setAttribute('color', new THREE.BufferAttribute(col, 3))
    top.computeVertexNormals()
  }
  const island = new THREE.Mesh(top, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 }))
  island.position.y = -0.7
  island.receiveShadow = true
  scene.add(island)

  // Flowers in the grass.
  const petals = ['#ff7eb6', '#ffd23f', '#ffffff', '#b18cff', '#ff9248']
  const flowerGeo = new THREE.IcosahedronGeometry(0.13, 0)
  const flowers = new THREE.InstancedMesh(flowerGeo, new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.6 }), 90)
  const m = new THREE.Matrix4(), c = new THREE.Color()
  for (let i = 0; i < 90; i++) {
    const a = rand() * Math.PI * 2, r = 1.6 + Math.sqrt(rand()) * 6.9
    m.makeTranslation(Math.cos(a) * r, 0.08, Math.sin(a) * r)
    flowers.setMatrixAt(i, m)
    flowers.setColorAt(i, c.set(petals[i % petals.length]))
  }
  scene.add(flowers)

  // Sparkles drifting up through the crown.
  const N = 70
  const pts = new Float32Array(N * 3), seeds = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    pts[i * 3] = (rand() - 0.5) * 16; pts[i * 3 + 1] = rand() * 24; pts[i * 3 + 2] = (rand() - 0.5) * 16
    seeds[i] = rand() * 10
  }
  const pg = new THREE.BufferGeometry()
  pg.setAttribute('position', new THREE.BufferAttribute(pts, 3))
  pg.setAttribute('seed', new THREE.BufferAttribute(seeds, 1))
  const sparkleMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { t: { value: 0 }, px: { value: Math.min(devicePixelRatio, 2) } },
    vertexShader: `attribute float seed; uniform float t; uniform float px; varying float vA;
      void main(){ vec3 p = position; p.y = mod(p.y + t*0.35 + seed, 24.0);
        p.x += sin(t*0.5 + seed*3.0)*0.6; p.z += cos(t*0.4 + seed*2.0)*0.6;
        vA = (0.5 + 0.5*sin(t*2.0 + seed*7.0)) * smoothstep(0.0, 3.0, p.y) * smoothstep(24.0, 18.0, p.y);
        vec4 mv = modelViewMatrix*vec4(p,1.0); gl_PointSize = px*90.0/ -mv.z; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord-0.5);
      float a = smoothstep(0.5, 0.0, d) * vA; gl_FragColor = vec4(1.0, 0.93, 0.7, a*0.9); }`,
  })
  scene.add(new THREE.Points(pg, sparkleMat))

  return { tick: t => { sparkleMat.uniforms.t.value = t } }
}
