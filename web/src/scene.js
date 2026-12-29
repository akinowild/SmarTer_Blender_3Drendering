import * as T from '../vendor/three/three.module.min.js'
import { ease, clamp, read } from './sim.js'
export async function setup(canvas, s) {
  const V = (...a) => new T.Vector3(...a),
    pi = Math.PI
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  })
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.84
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.localClippingEnabled = true
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(38, 1, 0.045, 65)
  cam.up.set(0, 0, 1)
  scene.background = new T.Color(0xd5e4ef)
  const hemi = new T.HemisphereLight(0xe6f1ff, 0x7698af, 1.28)
  hemi.position.set(0, 0, 5)
  scene.add(hemi)
  const sun = new T.DirectionalLight(0xffefd9, 2.95)
  sun.position.set(-6, 3, 8)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 0.5, far: 22 })
  sun.shadow.normalBias = 0.009
  sun.shadow.bias = -0.00019
  scene.add(sun)
  const fill = new T.DirectionalLight(0xddefff, 0.85)
  fill.position.set(4, -4, 5)
  scene.add(fill)
  // Studio reflections from the tall factory windows
  const env = new T.Scene()
  env.background = new T.Color(0.065, 0.085, 0.115)
  for (let i = 0; i < 7; i++) {
    const a = (i * 2 * pi) / 7,
      b = new T.Mesh(
        new T.PlaneGeometry(3, 8),
        new T.MeshBasicMaterial({ color: new T.Color(2.4, 2.65, 2.8), side: T.DoubleSide }),
      )
    b.position.set(Math.cos(a) * 6, Math.sin(a) * 6, 2)
    b.up.set(0, 0, 1)
    b.lookAt(0, 0, 2)
    env.add(b)
  }
  const gen = new T.PMREMGenerator(renderer)
  scene.environment = gen.fromScene(env, 0.018).texture
  gen.dispose()
  scene.environmentIntensity = 0.36
  const payload = await fetch('./assets/hall.bin')
  if (!payload.ok) throw Error('hall.bin HTTP ' + payload.status)
  const ab = await new Response(
    payload.body.pipeThrough(new DecompressionStream('gzip')),
  ).arrayBuffer()
  const len = new DataView(ab).getUint32(0, true)
  const [colors, groups] = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 4, len)))
  let raw = ab.slice(len + 4),
    at = 0
  const objects = {},
    clip = new T.Plane(V(0, 1, 0), 1.22),
    mats = []
  function add(obj, parent = scene) {
    parent.add(obj)
    return obj
  }
  const metal = (color, m = 0.5, r = 0.3) =>
    new T.MeshStandardMaterial({ color, metalness: m, roughness: r })
  const solid = (color, opacity = 1) =>
    new T.MeshBasicMaterial({
      color,
      toneMapped: false,
      transparent: opacity < 1,
      opacity,
      depthWrite: opacity === 1,
    })
  function mesh(g, m, p = scene) {
    const o = add(new T.Mesh(g, m), p)
    o.castShadow = o.receiveShadow = !m.isMeshBasicMaterial
    return o
  }
  for (const [group, key, n] of groups) {
    const p = (objects[group] ??= add(new T.Group()))
    const g = new T.BufferGeometry()
    g.setAttribute(
      'position',
      new T.BufferAttribute(
        Float32Array.from(new Int16Array(raw, at, n * 3), (v) => v / 1500),
        3,
      ),
    )
    at += 6 * n
    g.setAttribute(
      'normal',
      new T.BufferAttribute(
        Float32Array.from(new Int8Array(raw, at, n * 3), (v) => v / 126),
        3,
      ),
    )
    at += 3 * n
    if (at % 2) at++
    const [r, b, c, m, q] = colors[key]
    const a = metal(new T.Color(r, b, c), m * 0.86, q)
    if (key === '窗外天光') a.emissive.setRGB(1, 1.1, 1.2)
    if (key.includes('碳化硅')) a.color.multiplyScalar(0.72)
    if (key.includes('玻纤')) a.color.multiplyScalar(0.74)
    if (key.includes('混凝土') || key.includes('地坪')) a.color.multiplyScalar(0.85)
    if (!key.includes('窗'))
      a.onBeforeCompile = (shader) => {
        shader.vertexShader =
          'varying vec3 sitePos;\n' +
          shader.vertexShader.replace(
            '#include <project_vertex>',
            `vec4 localSite=vec4(transformed,1.);
     #ifdef USE_INSTANCING
       localSite=instanceMatrix*localSite;
     #endif
     sitePos=(modelMatrix*localSite).xyz;
     #include <project_vertex>`,
          )
        shader.fragmentShader =
          'varying vec3 sitePos;\n' +
          shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            `
       float occlusion=mix(.49,1.,smoothstep(-2.3,.45,sitePos.z));
       float floorArea=1.-smoothstep(.0,.04,abs(sitePos.z));
       float contact=length(max(abs(sitePos.xy)-vec2(2.39,1.44),vec2(0.)));
       occlusion*=1.-floorArea*.33*exp(-contact*4.);
       outgoingLight*=occlusion;
       #include <opaque_fragment>`,
          )
      }
    if (group === 'fixed') mats.push(a)
    const o = mesh(g, a, p)
    o.name = key
    if (key.includes('墙') || key.includes('窗')) o.castShadow = false
  }
  const { fixed, tower, bridge, crane, locator, rig, cut } = objects
  const steel = metal(0xafc2d0, 0.85, 0.25),
    gun = metal(0x253a4d, 0.55),
    orange = metal(0xff6012, 0.22),
    teal = solid(0x00ffe2),
    blue = metal(0x04659e)
  function box(a, d, m, p) {
    const b = mesh(new T.BoxGeometry(...d), m, p)
    b.position.set(...a)
    return b
  }
  function tube(points, r, m, parent) {
    const curve = new T.CurvePath()
    for (let i = 1; i < points.length; i++)
      curve.add(new T.LineCurve3(V(...points[i - 1]), V(...points[i])))
    return mesh(new T.TubeGeometry(curve, points.length * 12, r, 10), m, parent)
  }
  const platform = add(new T.Group())
  box([-1.05, -2.22, 0.073], [0.99, 0.84, 0.14], gun, platform)
  box([-1.05, -2.22, 0.149], [1.02, 0.86, 0.022], steel, platform)
  for (const i of [-1, 1])
    box([-1.05 + 0.29 * i, -2.646, 0.073], [0.13, 0.012, 0.075], metal(0x101821), platform)
  const installed = [],
    connect = add(new T.Group())
  for (const y0 of [0, 4.02])
    for (const y of [-0.48, 0.48])
      for (const x of [-1.47, -0.49, 0.49, 1.47]) {
        const target = !y0 && x === -0.49 && y < 0
        if (!target)
          installed.push(
            new T.Matrix4().makeRotationZ(y < 0 ? pi : 0).setPosition(x, y + y0, -1.798),
          )
        if (!y0 && y < 0 && (target || x === 0.49))
          for (const i of [-1, 1]) {
            const u = x + 0.348 * i
            tube(
              [
                [u, -0.794, -0.419],
                [u, -0.87, -0.419],
                [u, -0.87, -0.252],
                [u, -1.14, -0.252],
              ],
              0.019,
              steel,
              target ? connect : scene,
            )
          }
      }
  for (const o of tower.children) {
    const b = new T.InstancedMesh(o.geometry, o.material, installed.length)
    installed.forEach((m, i) => b.setMatrixAt(i, m))
    b.castShadow = b.receiveShadow = true
    scene.add(b)
  }
  tower.rotation.z = pi
  const cables = [],
    rope = new T.CylinderGeometry(1, 1, 1, 10),
    up = V(0, 1, 0)
  const hang = (o, a, b, r) => {
    o.position.lerpVectors(a, b, 0.5)
    o.scale.set(r, a.distanceTo(b), r)
    o.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize())
  }
  for (const j of [-1, 1])
    for (const i of [-1, 1]) {
      const link = mesh(new T.TorusGeometry(0.029, 0.008, 8, 22), orange)
      link.rotation.y = pi / 2
      cables.push({ i, j, link, line: mesh(rope, gun), top: mesh(rope, gun) })
    }
  const mark = add(new T.Group()),
    brackets = add(new T.Group(), locator)
  for (const j of [-1, 1])
    for (const i of [-1, 1]) {
      box([-0.49 + i * 0.382, -0.48 + j * 0.27, -1.758], [0.062, 0.135, 0.1], blue, brackets)
      box([-0.49 + i * 0.352, -0.48 + j * 0.31, -1.7], [0.13, 0.022, 0.018], teal, mark)
      box([-0.49 + i * 0.405, -0.48 + j * 0.255, -1.7], [0.022, 0.13, 0.018], teal, mark)
    }
  // Inlet riser and inline pump are added for the interactive demonstration.
  const inlet = [
    [-3.98, -0.72, -0.15],
    [-3.98, -0.72, 0.96],
    [-2.12, -0.72, 0.96],
    [-1.995, -0.72, 0.835],
    [-1.995, -0.72, 0.18],
  ]
  const pump = add(new T.Group())
  pump.position.set(2.93, -0.72, 0.44)
  const casting = metal(0x0675bd, 0.4),
    deep = metal(0x193d5d)
  for (const [r, h, z, m] of [
    [0.17, 0.185, 0, casting],
    [0.121, 0.15, 0.12, steel],
    [0.145, 0.032, 0.21, deep],
    [0.121, 0.3, 0.365, casting],
    [0.129, 0.076, 0.548, deep],
  ]) {
    const o = mesh(new T.CylinderGeometry(r, r, h, 32), m, pump)
    o.rotation.x = pi / 2
    o.position.z = z
  }
  for (let i = 0; i < 18; i++) {
    const a = (pi * i) / 9
    const rib = box(
      [0.125 * Math.cos(a), 0.125 * Math.sin(a), 0.371],
      [0.018, 0.013, 0.278],
      casting,
      pump,
    )
    rib.rotation.z = a
  }
  for (const i of [-1, 1]) {
    const flange = mesh(new T.CylinderGeometry(0.126, 0.126, 0.06, 28), steel, pump)
    flange.position.y = 0.215 * i
  }
  box([0, 0, -0.39], [0.36, 0.35, 0.09], deep, pump)
  box([0, 0, -0.235], [0.19, 0.14, 0.264], steel, pump)
  box([0, -0.143, 0.36], [0.139, 0.05, 0.143], deep, pump)
  const led = box([0, -0.17, 0.37], [0.091, 0.01, 0.032], solid(0x7b8ca6), pump)
  const rotor = box([0, 0, 0.59], [0.205, 0.024, 0.012], steel, pump)
  const grid = mesh(new T.TorusGeometry(0.104, 0.009, 8, 28), deep, pump)
  grid.position.z = 0.59
  tube(inlet, 0.065, steel)
  tube(
    [
      [-2.55, -0.72, 0.96],
      [-2.36, -0.72, 0.96],
    ],
    0.096,
    blue,
  )
  tube(
    [
      [-2.46, -0.72, 0.98],
      [-2.46, -0.72, 1.16],
    ],
    0.025,
    steel,
  )
  const wheel = mesh(new T.TorusGeometry(0.124, 0.014, 9, 32), orange)
  wheel.position.set(-2.46, -0.72, 1.165)
  box([0, 0, 0], [0.23, 0.016, 0.017], orange, wheel)
  const water = [],
    foam = []
  for (const y of [0, 4.02]) {
    const mat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      uniforms: { time: { value: 0 }, power: { value: 0 }, alpha: { value: 0 } },
      vertexShader: `varying vec2 p; uniform float time,power;
    void main(){p=position.xy;vec3 q=position;
    q.z+=.006*sin(9.*p.x+time)*cos(p.y*13.+time)+.006*power*sin(p.y*30.-time*3.);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.);}`,
      fragmentShader: `varying vec2 p;uniform float time,power,alpha;
    void main(){vec2 v=p;float t=time*.8;
    for(int i=1;i<5;i++){float k=float(i);v+=.058/k*vec2(sin(8.*k*v.y+t*k+v.x*2.),cos(9.*k*v.x-t+v.y*3.));}
    float l=.5+.5*sin(49.*v.x+11.*v.y+t)*cos(v.y*29.-t);
    vec3 c=mix(vec3(.015,.29,.39),vec3(.065,.63,.69),l*.58+.18);
    float light=pow(l,7.)*(.3+power*.34)+.11*smoothstep(.3,.9,sin(v.x*6.+v.y*3.));
    gl_FragColor=vec4(c+vec3(light),alpha+light*.34);}`,
    })
    const w = mesh(new T.PlaneGeometry(4.4, 2.52, 75, 50), mat)
    w.position.set(0, y, -0.16)
    w.renderOrder = 1
    w.castShadow = false
    water.push(w)
    const count = y ? 540 : 960,
      bub = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), solid(0xe3ffff, 0.68), count)
    bub.renderOrder = 3
    bub.frustumCulled = false
    scene.add(bub)
    foam.push(bub)
  }
  const side = mesh(new T.PlaneGeometry(4.41, 1), solid(0x0da6c0, 0.23))
  side.rotation.x = pi / 2
  side.renderOrder = 2
  const jet = mesh(rope, solid(0x6deaff, 0.73))
  jet.renderOrder = 3
  const paths = []
  function stream(points, mode, n, r = 0.024) {
    const curve = new T.CurvePath()
    for (let i = 1; i < points.length; i++)
      curve.add(new T.LineCurve3(V(...points[i - 1]), V(...points[i])))
    const col = mode === 'spray' ? 0xe4faff : mode === 'drain' ? 0xffbf54 : 0x48fff2
    const m = solid(col, 0.82)
    m.depthTest = false
    const o = new T.InstancedMesh(new T.SphereGeometry(1, 7, 5), m, n)
    o.frustumCulled = false
    o.renderOrder = 5
    scene.add(o)
    paths.push({ curve, mode, o, r })
  }
  for (const x of [-1.47, -0.49, 0.49, 1.47]) {
    for (const j of [-1, 1]) {
      const y = j * 0.48
      stream(
        [
          [x, y, -1.55],
          [x + 0.348, j * 0.633, -1.55],
          [x + 0.348, j * 0.633, -0.419],
          [x + 0.348, j * 0.87, -0.419],
          [x + 0.348, j * 0.87, -0.252],
          [x + 0.348, j * 1.14, -0.252],
          [2.076, j * 1.14, -0.25],
          [2.076, j * 1.14, 0.44],
          [2.93, j * 1.14, 0.44],
          [2.93, -3, 0.44],
        ],
        'flow',
        18,
      )
      for (let i = -1; i <= 1; i++)
        stream(
          [
            [x + i * 0.15, j * 0.95, -0.52],
            [x + i * 0.19, j * 0.67, -0.8],
            [x + i * 0.2, y, -1.55],
          ],
          'spray',
          11,
          0.017,
        )
    }
  }
  stream(
    [
      [0, 0, -2.04],
      [1.96, 0, -2.04],
      [2.67, 0, -2.04],
      [2.67, -2.5, -2.04],
    ],
    'drain',
    15,
    0.04,
  )
  const mx = new T.Matrix4()
  function fluids(state, clock, cutaway) {
    const { air, reverse, filtering, spray, filling, draining } = state
    water.forEach((w, i) => {
      const d = i ? 1.92 : s.level,
        power = i ? 0.76 : air ? s.intensity / 80 : filling ? 0.32 : 0.04
      w.visible = d > 0.01
      w.position.z = -2.08 + d
      const u = w.material.uniforms
      u.time.value = clock
      u.power.value = power
      u.alpha.value = i ? 0.89 : cutaway ? 0.33 : 0.65
      const a = foam[i]
      a.visible = !!i || air || reverse || filling
      if (!a.visible) return
      a.material.depthTest = !(!i && cutaway && air)
      a.material.opacity = !i && cutaway ? 0.49 : 0.79
      a.count = i ? 540 : air ? Math.round(9 * s.intensity) : reverse ? 420 : 110
      for (let k = 0; k < a.count; k++) {
        const f = (k * 0.618034 + clock * (0.32 + 0.025 * (k % 7))) % 1
        let x =
            ((k % 4) - 1.5) * 0.98 + Math.sin(63.21 * k) * 0.292 + 0.045 * Math.cos(clock * 4 + k),
          y = (k % 8 < 4 ? -0.48 : 0.48) + 0.315 * Math.sin(k * 62.23) + i * 4.02
        if (!i && !air && !reverse) {
          x = -1.995 + 0.12 * Math.cos(k)
          y = -0.72 + 0.15 * Math.sin(k)
        }
        const r = (0.006 + 0.014 * (1 + Math.sin(k * 2.77)) * 0.5) * (i ? 1.16 : 1)
        a.setMatrixAt(
          k,
          mx
            .makeScale(r, r, r)
            .setPosition(
              x,
              y,
              -2.08 + d * (i || (!air && !reverse) ? 0.996 + 0.01 * f : 0.07 + 0.94 * f),
            ),
        )
      }
      a.instanceMatrix.needsUpdate = true
    })
    side.visible = cutaway && s.level > 0.01
    side.scale.y = s.level
    side.position.set(0, -1.248, -2.08 + s.level / 2)
    led.material.color.set(filtering ? 0x22ffb7 : reverse ? 0xffb23c : 0x334659)
    if (filtering) rotor.rotation.z = clock * 7
    jet.visible = filling
    wheel.rotation.z = filling ? pi / 2 : 0
    if (filling)
      hang(
        jet,
        V(-1.995, -0.72, 0.195),
        V(-1.995, -0.72, -2.08 + s.level),
        filtering ? 0.024 : 0.052,
      )
    for (const { curve, mode, o, r } of paths) {
      o.visible = mode === 'flow' ? filtering || reverse : mode === 'drain' ? draining : spray
      if (!o.visible) continue
      o.material.color.set(
        reverse ? 0xffb541 : mode === 'flow' ? 0x19ffde : mode === 'drain' ? 0xffb541 : 0xe4faff,
      )
      for (let k = 0; k < o.count; k++) {
        let f =
          (k / o.count +
            clock *
              (mode === 'spray'
                ? 0.83
                : reverse
                  ? 0.18
                  : mode === 'flow'
                    ? 0.05 + s.pressure / 240
                    : 0.21)) %
          1
        const p = curve.getPoint(reverse ? 1 - f : f)
        const radius = r * (0.69 + 0.36 * (k % 3))
        o.setMatrixAt(k, mx.makeScale(radius, radius, radius).setPosition(p))
      }
      o.instanceMatrix.needsUpdate = true
    }
  }
  let view = 0,
    az = 0.495,
    el = 0.61,
    dist = 9,
    focus = V(0, -0.43, 0.5),
    zoom = 1,
    drag = null,
    offset = V(),
    a0 = 0,
    e0 = 0,
    lastShadow = '',
    tags = true
  const labels = document.querySelector('#labels')
  function preset(id) {
    view = id
    zoom = 1
    offset.set(0, 0, 0)
    a0 = e0 = 0
    const c = id === 3
    if (c === cut.visible)
      for (const m of mats) {
        m.clippingPlanes = c ? [clip] : null
        m.clipShadows = c
        m.needsUpdate = true
      }
    cut.visible = platform.visible = !c
    document
      .querySelectorAll('[data-view]')
      .forEach((b, i) => b.classList.toggle('active', i === id))
  }
  function scale(f) {
    zoom = clamp(zoom * f, 0.42, 1.85)
  }
  canvas.onwheel = (e) => {
    e.preventDefault()
    scale(Math.exp(e.deltaY * 0.001))
  }
  canvas.oncontextmenu = (e) => e.preventDefault()
  const points = new Map()
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    points.set(e.pointerId, e)
    drag = e
  }
  canvas.onpointermove = (e) => {
    if (!points.has(e.pointerId)) return
    const old = points.get(e.pointerId),
      dx = e.clientX - old.clientX,
      dy = e.clientY - old.clientY
    if (points.size > 1) {
      const b = Array.from(points.values()).find((p) => p.pointerId !== e.pointerId)
      const distance = (p) => Math.hypot(p.clientX - b.clientX, p.clientY - b.clientY)
      if (distance(e) > 0) scale(distance(old) / distance(e))
    } else if (e.buttons === 2 || e.shiftKey) {
      offset.x -= Math.cos(az) * dx * dist * 0.001
      offset.y -= Math.sin(az) * dx * dist * 0.001
      offset.z += dy * dist * 0.001
    } else {
      a0 -= dx * 0.006
      e0 += dy * 0.005
    }
    points.set(e.pointerId, e)
  }
  canvas.onlostpointercapture = (e) => {
    points.delete(e.pointerId)
    drag = null
  }
  let prev = [],
    lastView = -1
  const label = (i, name, p, dir) => {
    let b = prev[i]
    if (!b) {
      b = prev[i] = document.createElement('span')
      labels.append(b)
    }
    b.className = dir || ''
    if (name !== b.textContent) b.textContent = name
    const q = p.project(cam)
    b.hidden = !tags || !name || q.z > 1 || q.z < 0 || Math.abs(q.x) > 0.86 || Math.abs(q.y) > 0.82
    b.style.left = (q.x + 1) * 50 + '%'
    b.style.top = (1 - q.y) * 50 + '%'
  }
  let width, height
  function frame(dt, clock) {
    const k = s.k,
      t = s.t,
      x = s.x,
      y = s.y,
      z = s.z,
      process = k >= 7
    const lift = k < 5 ? z : k === 5 ? -1.798 + 4.21 * ease((t - 0.32) / 0.68) : 2.412
    const rx = k < 6 ? x : k === 6 ? x - 2.7 * ease(t) : -3.19
    tower.position.set(x, y, z)
    rig.position.set(rx, y, lift)
    crane.position.set(rx, y, 0.25)
    bridge.position.set(-0.49, y, 0.25)
    locator.visible = k > 0 || t > 0
    locator.position.z = k === 0 ? 1.68 * (1 - ease(t)) : 0
    mark.visible = k < 5
    mark.position.z = k === 3 ? 1.86 : locator.position.z
    connect.visible = k > 6 || (k === 6 && t > 0)
    connect.position.z = k === 6 ? 0.52 * (1 - ease(t)) : 0
    cables.forEach(({ i, j, link, top, line }, n) => {
      const loose = 1 - s.hooks[n]
      const a = V(rx + i * 0.29, y + j * 0.235, lift + 1.903)
      const b = V(a.x + i * 0.09 * loose, a.y + j * 0.055 * loose, lift + 1.476 + 0.084 * loose)
      link.position.copy(b)
      hang(line, a, b, 0.0085)
      hang(
        top,
        V(rx + 0.11 * i, y + 0.059 * j, lift + 3.125),
        V(rx + 0.11 * i, y + 0.059 * j, 6.12),
        0.009,
      )
    })
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (w !== width || h !== height) {
      width = w
      height = h
      renderer.setPixelRatio(Math.min(1.65, devicePixelRatio))
      renderer.setSize(w, h, false)
      cam.aspect = w / h
      cam.updateProjectionMatrix()
    }
    const poses = [
      [
        0.51,
        process ? 0.77 : 0.63,
        process ? 8.35 : k < 2 ? 8.65 : 9.45,
        0,
        process ? 0 : -0.77,
        process ? -0.35 : k < 2 ? 0.64 : 0.85,
      ],
      [0.001, 1.505, 8.7, 0, process ? 0 : -0.55, 0],
      [0.59, 0.37, process ? 4.85 : 4.45, x, y, process ? -0.62 : z + 1.07],
      [0.14, 0.093, 6.68, 0, -0.48, -1.01],
      [0.72, 0.28, 14.6, -0.45, -0.48, 2.76],
    ]
    const [a, e, d, ...f] = poses[view]
    if (view === 3) {
      tower.visible = k >= 4
      rig.visible = k === 4 || k === 5
      cables.forEach(({ top, line, link }) => {
        top.visible = line.visible = link.visible = rig.visible
      })
    } else {
      tower.visible = rig.visible = true
      cables.forEach(({ top, line, link }) => {
        top.visible = line.visible = link.visible = true
      })
    }
    const l = lastView === -1 ? 1 : 1 - Math.exp(-dt * 6)
    lastView = view
    az += (a + a0 - az) * l
    el += (clamp(e + e0, 0.015, 1.566) - el) * l
    dist += (d * zoom * Math.max(1, 1.15 / cam.aspect) - dist) * l
    focus.lerp(V(...f).add(offset), l)
    cam.position
      .copy(focus)
      .add(
        V(Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), Math.sin(el)).multiplyScalar(
          dist,
        ),
      )
    cam.lookAt(focus)
    cam.updateMatrixWorld()
    bridge.visible = crane.visible = view === 4
    const shadow = [
      k,
      view,
      ...[x, y, z, lift, rx, locator.position.z, connect.position.z].map((n) => n.toFixed(1)),
    ].join('/')
    if (shadow !== lastShadow) {
      renderer.shadowMap.needsUpdate = true
      lastShadow = shadow
    }
    fluids(read(s), clock, view === 3)
    if (view === 4) {
      label(0, '桥式起重机', V(rx, y, 6.5))
      label(1, '01 号膜池', V(1.35, 0, 0), 'r')
      label(2, '', V())
    } else if (!process && view !== 3) {
      label(
        0,
        k < 6 ? '吊梁与钢索' : '集水接头',
        k < 6 ? V(rx - 0.32, y, lift + 2.03) : V(-0.8, -0.95, -0.33),
      )
      label(1, 'A21 膜塔', V(x + 0.31, y, z + 0.77), 'r')
      label(
        2,
        view === 2 ? '' : k < 4 ? '目标工位' : '01 号膜池',
        k < 4 ? V(-0.49, -0.48, -0.55) : V(1.7, 0.43, -0.23),
        'r',
      )
    } else {
      label(
        0,
        view === 3 ? '定位支架' : k === 7 ? '进水阀' : '产水泵',
        view === 3 ? V(-0.86, -0.75, -1.7) : k === 7 ? V(-2.46, -0.72, 1.16) : V(2.93, -0.72, 0.94),
      )
      label(
        1,
        k === 11 ? '反洗进水' : view === 3 ? '碳化硅膜片' : '产水总管',
        view === 3 ? V(0.67, -0.81, -0.85) : V(2.08, 0.97, 0.39),
        'r',
      )
      label(
        2,
        process ? '水深 ' + s.level.toFixed(2) + ' m' : 'A21 工位',
        V(-0.41, -0.55, process ? -2.08 + s.level : -1.47),
        'r',
      )
    }
    renderer.render(scene, cam)
  }
  preset(0)
  return {
    frame,
    preset,
    scale,
    get view() {
      return view
    },
    tags: () => {
      tags = !tags
      return tags
    },
  }
}
