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
        sunDir: { value: new THREE.Vector3(0, 1, 0) },
        sunGlow: { value: new THREE.Color('#ffe0b0') },
        glow: { value: 0.5 },
      },
      vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 low; uniform vec3 sunDir; uniform vec3 sunGlow; uniform float glow; varying vec3 vP;
        void main(){ vec3 d = normalize(vP); float h = d.y;
          vec3 c = h > 0.0 ? mix(mid, top, smoothstep(0.0, 0.55, h)) : mix(mid, low, smoothstep(0.0, -0.25, h));
          float s = max(dot(d, normalize(sunDir)), 0.0);
          c += sunGlow * (pow(s, 6.0) * 0.35 + pow(s, 60.0) * 0.5) * glow;
          gl_FragColor = vec4(c, 1.0); }`,
    }),
  )
  scene.add(sky)
  scene.fog = new THREE.Fog('#ffd6c4', 60, 160)

  const hemi = new THREE.HemisphereLight('#cfe6ff', '#e0a27a', 1.25)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight('#fff0d6', 2.4)
  sun.position.set(14, 30, 12)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  const s = sun.shadow.camera
  s.left = -14; s.right = 14; s.top = 24; s.bottom = -6; s.near = 1; s.far = 90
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

  const atmos = buildAtmosphere(scene, { sky, hemi, sun, sparkleMat })
  return {
    tick: (t, dt) => { sparkleMat.uniforms.t.value = t; atmos.tick(t, dt) },
    setAtmosphere: atmos.set,
    addFairyLights: atmos.addFairyLights,
    atmosphere: atmos.now,
  }
}

// ---------------- time of day and weather ----------------

const C = h => new THREE.Color(h)
// [sun elevation in degrees, top, middle, low]
const SKY_KEYS = [
  [-14, C('#0a1230'), C('#1b2650'), C('#121a36')],
  [-5, C('#2b3577'), C('#c3708a'), C('#ff8f73')],
  [2, C('#5b78c9'), C('#ffb896'), C('#ff9a7a')],
  [9, C('#6fb3ff'), C('#ffd9c2'), C('#ffb59e')],
  [24, C('#4b9cf0'), C('#bfe2ff'), C('#d7eeff')],
]
const GREY_DAY = [C('#8e9aaa'), C('#c9ced6'), C('#b9bfc8')]
const GREY_RAIN = [C('#5c6574'), C('#8f97a3'), C('#7f8794')]

function skyAt(el) {
  const k = SKY_KEYS
  if (el <= k[0][0]) return [k[0][1], k[0][2], k[0][3]].map(c => c.clone())
  for (let i = 1; i < k.length; i++) {
    if (el <= k[i][0]) {
      const t = (el - k[i - 1][0]) / (k[i][0] - k[i - 1][0])
      return [1, 2, 3].map(j => k[i - 1][j].clone().lerp(k[i][j], t))
    }
  }
  const l = k[k.length - 1]; return [l[1].clone(), l[2].clone(), l[3].clone()]
}

function buildAtmosphere(scene, { sky, hemi, sun, sparkleMat }) {
  const rand = mulberry32(11)
  const lampMats = []
  // Stars
  const sp = new Float32Array(600 * 3)
  for (let i = 0; i < 600; i++) {
    const u = rand() * 2 - 1, a = rand() * Math.PI * 2, y = Math.abs(u) * 0.95 + 0.05
    const r = Math.sqrt(1 - y * y)
    sp.set([Math.cos(a) * r * 300, y * 300, Math.sin(a) * r * 300], i * 3)
  }
  const starGeo = new THREE.BufferGeometry(); starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3))
  const starMat = new THREE.PointsMaterial({ color: '#fffbe8', size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false })
  scene.add(new THREE.Points(starGeo, starMat))

  // Sun and moon discs
  const disc = (color, r) => new THREE.Mesh(new THREE.CircleGeometry(r, 32), new THREE.MeshBasicMaterial({ color, fog: false, transparent: true, depthWrite: false }))
  const sunDisc = disc('#fff4d6', 12), moon = disc('#f4f1ff', 7)
  scene.add(sunDisc, moon)

  // Clouds: puffy low-poly heaps drifting round.
  const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 1, transparent: true, opacity: 0.95, fog: false })
  const clouds = []
  for (let i = 0; i < 14; i++) {
    const g = new THREE.Group()
    const n = 4 + Math.floor(rand() * 4)
    for (let k = 0; k < n; k++) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(3.6 + rand() * 3.6, 1), cloudMat)
      m.position.set((k - n / 2) * 4.2 + rand() * 1.5, rand() * 2.4, (rand() - 0.5) * 3)
      m.scale.y = 0.65
      g.add(m)
    }
    const a = rand() * Math.PI * 2, r = 75 + rand() * 60
    g.userData = { a, r, y: 26 + rand() * 30, speed: 0.004 + rand() * 0.006, rank: rand() }
    g.lookAt(0, g.userData.y, 0)
    scene.add(g)
    clouds.push(g)
  }

  // Rain: streaks falling through a column round the tree.
  const RN = 1400
  const rp = new Float32Array(RN * 2 * 3), rs = new Float32Array(RN * 2)
  for (let i = 0; i < RN; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 22, y = rand() * 34
    const x = Math.cos(a) * r, z = Math.sin(a) * r
    rp.set([x, y, z, x, y, z], i * 6)
    rs[i * 2] = 0; rs[i * 2 + 1] = 1
  }
  const rg = new THREE.BufferGeometry()
  rg.setAttribute('position', new THREE.BufferAttribute(rp, 3))
  rg.setAttribute('end', new THREE.BufferAttribute(rs, 1))
  const rainMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { t: { value: 0 }, amount: { value: 0 }, wind: { value: 0.3 } },
    vertexShader: `attribute float end; uniform float t; uniform float wind; varying float vE;
      void main(){ vec3 p = position; p.y = mod(p.y - t*22.0, 34.0) - 2.0; p.x += wind*(34.0 - p.y)*0.08;
        p.y += end * 0.9; p.x -= end * wind * 0.07; vE = end;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.0); }`,
    fragmentShader: `uniform float amount; varying float vE; void main(){ gl_FragColor = vec4(0.85,0.9,1.0, amount*0.55*(0.3+vE)); }`,
  })
  const rain = new THREE.LineSegments(rg, rainMat)
  rain.frustumCulled = false
  scene.add(rain)

  // Night lights: warm uplights in the grass aimed up the trunk, and soft
  // warm points in the crown. Off (intensity 0) by day.
  const uplights = []
  for (const a of [0.6, 2.7, 4.8]) {
    const l = new THREE.SpotLight('#ffc27a', 0, 40, 0.55, 0.6, 1.1)
    l.position.set(Math.cos(a) * 3.2, 0.3, Math.sin(a) * 3.2)
    l.target.position.set(0, 11, 0)
    l.userData.full = 130
    scene.add(l, l.target)
    // the lamp itself, a little glowing puck in the grass
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.16, 12), new THREE.MeshStandardMaterial({ color: '#3b3640', emissive: '#ffc27a', emissiveIntensity: 0 }))
    lamp.position.set(l.position.x, 0.08, l.position.z)
    scene.add(lamp)
    lampMats.push(lamp.material)
    uplights.push(l)
  }
  const crownGlow = []
  for (const [y, r] of [[7, 0], [12, 0], [17, 0]]) {
    const l = new THREE.PointLight('#ffd39a', 0, 14, 1.2)
    l.position.set(r, y, 0)
    l.userData.full = 26
    scene.add(l)
    crownGlow.push(l)
  }
  let nightAmount = 0

  // What we are heading for, and where we are; everything eases between.
  const target = { el: 8, az: 290, cloud: 0.15, rain: 0, storm: 0, fog: 0, wind: 8 }
  const now = { ...target }
  let flash = 0, nextFlash = 3

  const dirOf = (el, az) => {
    const e = el * Math.PI / 180, a = az * Math.PI / 180
    return new THREE.Vector3(Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a))
  }

  function apply(t) {
    const el = now.el
    const day = THREE.MathUtils.smoothstep(el, -8, 6)      // 0 at night, 1 by day
    const low = 1 - THREE.MathUtils.smoothstep(el, 4, 22)    // warm low sun
    let [top, mid, lowC] = skyAt(el)
    const grey = now.rain > 0.1 || now.storm > 0.1 ? GREY_RAIN : GREY_DAY
    const g = Math.min(1, now.cloud * 0.8 + now.rain * 0.4 + now.storm * 0.4) * (0.35 + 0.65 * day)
    const nightGrey = grey.map(c => c.clone().multiplyScalar(0.12 + 0.88 * day))
    top.lerp(nightGrey[0], g); mid.lerp(nightGrey[1], g); lowC.lerp(nightGrey[2], g)
    if (now.fog > 0) { mid.lerp(C('#d9dbe0').multiplyScalar(0.2 + 0.8 * day), now.fog * 0.7); top.lerp(mid, now.fog * 0.6) }
    if (flash > 0) { const f = flash * 0.9; top.lerp(C('#e8ecff'), f); mid.lerp(C('#ffffff'), f) }
    const u = sky.material.uniforms
    u.top.value.copy(top); u.mid.value.copy(mid); u.low.value.copy(lowC)
    scene.fog.color.copy(mid)
    scene.fog.near = 60 - now.fog * 30 - now.rain * 20
    scene.fog.far = 160 - now.fog * 85 - now.rain * 50

    const sd = dirOf(el, now.az)
    u.sunDir.value.copy(sd)
    u.sunGlow.value.copy(C('#ffd9a8').lerp(C('#fff6e8'), 1 - low))
    u.glow.value = Math.max(0, 1 - now.cloud * 0.9) * THREE.MathUtils.smoothstep(el, -6, 2)

    // the light that casts shadows: the sun by day, the moon by night
    const moonDir = dirOf(42, (now.az + 180) % 360)
    const useSun = el > -3
    const ld = useSun ? dirOf(Math.max(el, 6), now.az) : moonDir
    sun.position.copy(ld).multiplyScalar(40).add(sun.target.position)
    const clear = 1 - Math.min(0.85, now.cloud * 0.75 + now.rain * 0.3)
    sun.intensity = useSun ? (0.25 + 2.3 * THREE.MathUtils.smoothstep(el, -3, 10)) * clear : 1.0 * (1 - now.cloud * 0.45)
    sun.color.copy(useSun ? C('#ffd6a8').lerp(C('#fff6e6'), 1 - low) : C('#a9b8ff'))
    const night = 1 - day
    hemi.intensity = 0.38 + 0.9 * day + 0.75 * night + flash * 2
    hemi.color.copy(top).lerp(C('#ffffff'), 0.35).lerp(C('#9fb2ff'), night * 0.6)
    // At night the tree is lit like a memorial: warm lamps at its foot
    // washing up the trunk, a glow in the crown, and fairy lights.
    for (const l of uplights) l.intensity = night * l.userData.full
    for (const l of crownGlow) l.intensity = night * l.userData.full
    nightAmount = night
    hemi.groundColor.copy(C('#e0a27a').multiplyScalar(0.3 + 0.7 * day))

    starMat.opacity = (1 - day) * (1 - Math.min(1, now.cloud * 1.2)) * 0.95
    sunDisc.position.copy(sd).multiplyScalar(290); sunDisc.lookAt(0, 0, 0)
    sunDisc.material.opacity = THREE.MathUtils.smoothstep(el, -2, 1) * (1 - Math.min(1, now.cloud * 1.15))
    sunDisc.material.color.copy(C('#ffb36b').lerp(C('#fff4d6'), 1 - low))
    moon.position.copy(moonDir).multiplyScalar(290); moon.lookAt(0, 0, 0)
    moon.material.opacity = (1 - day) * (1 - Math.min(1, now.cloud * 1.1))

    const cc = C('#ffffff').lerp(C('#ffc9b0'), low * day * 0.7).lerp(grey[1], Math.min(1, now.rain + now.storm)).multiplyScalar(0.18 + 0.82 * day)
    cloudMat.color.copy(cc)
    cloudMat.emissive.copy(flash > 0 ? C('#ffffff') : C('#000000')); cloudMat.emissiveIntensity = flash
    const shown = Math.min(1, 0.1 + now.cloud * 1.05 + now.rain * 0.4)
    for (const c of clouds) {
      c.visible = c.userData.rank < shown
      const k = c.userData.rank < shown ? 1 + Math.min(0.6, now.cloud * 0.6) : 1
      c.scale.setScalar(k)
    }
    rainMat.uniforms.amount.value = Math.min(1, now.rain)
    rainMat.uniforms.wind.value = now.wind / 25
    rain.visible = now.rain > 0.02
    for (const m of lampMats) m.emissiveIntensity = night * 2.5
    if (fairy) {
      fairy.material.opacity = night
      fairy.visible = night > 0.02
    }
    sparkleMat.uniforms.glow = sparkleMat.uniforms.glow || { value: 1 }
  }

  // Fairy lights strung through the crown: warm points that twinkle.
  let fairy = null, fairyBase = null
  function addFairyLights(points, parent = scene) {
    const N = points.length
    const geo = new THREE.SphereGeometry(0.075, 8, 6)
    fairy = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, fog: false, toneMapped: false }), N)
    const m = new THREE.Matrix4(), c = new THREE.Color()
    const warm = ['#ffd27a', '#ffe7b3', '#ffb35c', '#fff1d0']
    fairyBase = []
    points.forEach((p, i) => {
      m.makeTranslation(p.x, p.y, p.z)
      fairy.setMatrixAt(i, m)
      c.set(warm[i % warm.length]).multiplyScalar(1.6)
      fairy.setColorAt(i, c)
      fairyBase.push(c.clone())
    })
    fairy.visible = false
    parent.add(fairy)
  }
  function twinkle(t) {
    if (!fairy || !fairy.visible) return
    const c = new THREE.Color()
    for (let i = 0; i < fairyBase.length; i++) {
      const k = 0.55 + 0.45 * Math.sin(t * (1.3 + (i % 7) * 0.31) + i * 2.1)
      fairy.setColorAt(i, c.copy(fairyBase[i]).multiplyScalar(k))
    }
    fairy.instanceColor.needsUpdate = true
  }

  return {
    now,
    addFairyLights,
    set(next) { Object.assign(target, next) },
    tick(t, dt = 0.016) {
      const k = 1 - Math.exp(-dt * 0.8)
      for (const key of Object.keys(target)) {
        if (key === 'az') { let d = target.az - now.az; d = ((d + 540) % 360) - 180; now.az = (now.az + d * k + 360) % 360 }
        else now[key] += (target[key] - now[key]) * k
      }
      for (const c of clouds) {
        c.userData.a += c.userData.speed * dt * (0.4 + now.wind / 12)
        c.position.set(Math.cos(c.userData.a) * c.userData.r, c.userData.y, Math.sin(c.userData.a) * c.userData.r)
        c.lookAt(0, c.userData.y, 0)
      }
      rainMat.uniforms.t.value = t
      // lightning in a storm: a quick double flicker every so often
      if (now.storm > 0.4) {
        nextFlash -= dt
        if (nextFlash < 0) { flash = 1; nextFlash = 4 + Math.random() * 9; setTimeout(() => { flash = 0.8 }, 160) }
      }
      flash = Math.max(0, flash - dt * 5)
      apply(t)
      twinkle(t)
    },
  }
}
