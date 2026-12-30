import * as T from '../vendor/three/three.module.min.js'
import { ease, clamp, read, position, targetX, startX, startY } from './sim.js'
export async function setup(canvas, s) {
  const V = (...a) => new T.Vector3(...a),
    pi = Math.PI
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: (globalThis.navigator?.hardwareConcurrency ?? 8) > 4,
    powerPreference: 'high-performance',
  })
  // Limit shader and fill cost on software rasterizers.
  const gl = renderer.getContext()
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  const lite =
    !!ext &&
    /swiftshader|llvmpipe|softpipe|software rasterizer/i.test(
      gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
    )
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = lite ? 1.07 : 0.995
  renderer.shadowMap.enabled = !lite
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.localClippingEnabled = true
  let fence = null
  const scene = new T.Scene(),
    cam = new T.PerspectiveCamera(38, 1, 0.008, 65)
  cam.up.set(0, 0, 1)
  scene.background = new T.Color(0xd5e4ef)
  const hemi = new T.HemisphereLight(0xe6f1ff, 0x7698af, 1.45)
  hemi.position.set(0, 0, 5)
  scene.add(hemi)
  const sun = new T.DirectionalLight(0xffefd9, 2.65)
  sun.position.set(-6.4, -3, 6.7)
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
  if (!lite) {
    const gen = new T.PMREMGenerator(renderer)
    scene.environment = gen.fromScene(env, 0.018).texture
    gen.dispose()
    scene.environmentIntensity = 0.55
  }
  const payload = await fetch('./assets/hall.bin')
  if (!payload.ok) throw Error('hall.bin HTTP ' + payload.status)
  const ab = await new Response(
    payload.body.pipeThrough(new DecompressionStream('gzip')),
  ).arrayBuffer()
  const len = new DataView(ab).getUint32(0, true)
  const [colors, groups] = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 4, len)))
  let raw = ab.slice(len + 4),
    at = 0

  const parts = {},
    rigid = new T.Group(),
    shop = new T.Group(),
    display = new T.Group()
  scene.add(shop, display)
  shop.add(rigid)
  const add = (o, parent = shop) => {
    parent.add(o)
    return o
  }
  const mesh = (geom, material, parent = shop) => add(new T.Mesh(geom, material), parent)
  const metal = (color, metalness = 0.53, roughness = 0.31) =>
    lite
      ? new T.MeshPhongMaterial({ color, shininess: 55, specular: 0x444c58 })
      : new T.MeshStandardMaterial({ color, metalness, roughness })
  const glow = (color, opacity = 1, overlay = false) =>
    new T.MeshBasicMaterial({
      color,
      toneMapped: false,
      transparent: opacity < 1 || overlay,
      opacity,
      depthTest: !overlay,
      depthWrite: opacity === 1 && !overlay,
    })
  const waterMat = (color) =>
    lite
      ? new T.MeshPhongMaterial({ color, transparent: true, opacity: 0.78 })
      : new T.MeshPhysicalMaterial({
          color,
          transparent: true,
          opacity: 0.83,
          clearcoat: 0.8,
          roughness: 0.18,
        })
  for (const [name, key, n, scale] of groups) {
    const p = (parts[name] ??= add(new T.Group(), name === 'section' ? display : shop))
    const g = new T.BufferGeometry()
    g.setAttribute(
      'position',
      new T.BufferAttribute(
        Float32Array.from(new Int16Array(raw, at, 3 * n), (v) => v / scale),
        3,
      ),
    )
    at += 6 * n
    g.setAttribute(
      'normal',
      new T.BufferAttribute(
        Float32Array.from(new Int8Array(raw, at, 3 * n), (v) => v / 126),
        3,
      ),
    )
    at += 3 * n
    if (at % 2) at++
    const [r, b, c, m, q, e] = colors[key]
    const a = metal(new T.Color(r, b, c), m * 0.85, q)
    if (e) a.emissive.setRGB(r, b, c).multiplyScalar(e)
    if (key.includes('窗外')) a.emissiveIntensity = 1.36
    if (key.includes('地坪')) a.color.multiplyScalar(0.74)
    if (key.includes('端头')) a.color.multiplyScalar(0.62)
    const o = mesh(g, a, p)
    o.name = key
    o.receiveShadow = true
    o.castShadow = !/窗外|保温墙|地坪|车间照明/.test(key) && name !== 'roof'
  }
  if (at !== raw.byteLength) throw Error('场景数据尺寸不一致')
  const { unit, brace, bridge, car, hook, jointL, jointR, tap, feed, clean, roof } = parts
  const installed = []
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 8; i++) {
      if (!j && i === 3) continue
      installed.push(new T.Matrix4().makeTranslation(0.354 * (i - 3.5) - j * 0.886, j * 3.48, 0))
    }
  for (const g of [unit, brace])
    for (const part of g.children) {
      const obj = new T.InstancedMesh(part.geometry, part.material, 15)
      installed.forEach((m, i) => obj.setMatrixAt(i, m))
      obj.castShadow = obj.receiveShadow = true
      rigid.add(obj)
    }
  const cyl = new T.CylinderGeometry(1, 1, 1, 28),
    up = V(0, 1, 0)
  const rod = (a, b, r, m, parent = shop) => {
    const o = mesh(cyl, m, parent)
    line(o, V(...a), V(...b), r)
    return o
  }
  function line(o, a, b, r) {
    o.position.lerpVectors(a, b, 0.5)
    o.scale.set(r, Math.max(0.0001, a.distanceTo(b)), r)
    o.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize())
  }
  function box(pos, d, m, parent = shop) {
    const a = mesh(new T.BoxGeometry(...d), m, parent)
    a.position.set(...pos)
    return a
  }
  const steel = metal(0xabbccd, 0.83),
    dark = metal(0x24384c),
    orange = metal(0xff811c, 0.23),
    blue = metal(0x0664bf, 0.4),
    cyan = glow(0x0eefd4)
  const ring = (p, r, w, m, parent = shop) => {
    const o = mesh(new T.TorusGeometry(r, w, 8, 54), m, parent)
    o.position.set(...p)
    return o
  }
  const ropeEnds = [],
    straps = []
  if (lite) {
    // Contact patches for auxiliary machines when real-time shadow mapping is disabled.
    for (const [x, y, w, h] of [
      [0, 0, 3.92, 1.14],
      [-0.886, 3.48, 3.92, 1.14],
      [-3.85, 0.306, 1.69, 1.69],
      [3.58, 1.104, 1.58, 1.58],
      [2.45, -0.58, 0.64, 0.6],
      [-2.449, -0.78, 0.64, 0.6],
    ]) {
      for (const a of [1, 1.045, 1.09]) {
        const o = mesh(new T.PlaneGeometry(w * a, h * a), glow(0x0e2236, 0.122))
        o.position.set(x, y, 0.005)
      }
    }
  }
  const rig = add(new T.Group())
  const dock = add(new T.Group())
  box([startX, startY, 0.124], [0.58, 0.56, 0.242], dark, dock)
  box([startX, startY, 0.261], [0.61, 0.6, 0.038], steel, dock)
  for (const j of [-1, 1]) {
    box([startX + j * 0.182, startY, 0.308], [0.044, 0.32, 0.075], orange, dock)
    const top = mesh(cyl, dark)
    ropeEnds.push([top, j])
    const lug = ring([0, 0, 0], 0.027, 0.009, orange, rig)
    lug.rotation.x = pi / 2
    const wire = mesh(cyl, dark, rig)
    const anchor = ring([0, 0, 0], 0.022, 0.006, steel, rig)
    anchor.rotation.x = pi / 2
    straps.push({ j, wire, lug, anchor })
  }
  const cradle = add(new T.Group())
  ring([0, 0, 2.132], 0.13, 0.015, orange, cradle)
  for (let j of [-1, 1]) box([j * 0.109, -0.088, 2.163], [0.035, 0.063, 0.082], orange, cradle)
  const mark = add(new T.Group())
  for (let j of [-1, 1]) {
    const m = glow(0x04e8de, 0.67, true)
    const p = ring([targetX, 0, j > 0 ? 2.255 : 0.395], 0.157, 0.009, m, mark)
    p.renderOrder = 4
  }
  const guide = rod([targetX, 0, 0.395], [targetX, 0, 2.255], 0.12, glow(0x00c6ae, 0.24), mark)
  // Fluid levels are cut into the two foreground tanks only.
  const drums = []
  for (const [o, x, y, r, h, color] of [
    [feed, -3.85, 0.306, 0.813, 2.38, 0x159ce0],
    [clean, 3.58, 1.104, 0.725, 2.11, 0x0ac0b0],
  ]) {
    const liquid = mesh(cyl, waterMat(color))
    liquid.rotation.x = pi / 2
    const level = ring([x, y, 0.22], r, 0.014, glow(color))
    for (const t of o.children) {
      t.material.transparent = true
      t.material.depthWrite = false
      t.renderOrder = 2
    }
    drums.push({ o, x, y, r, h, liquid, level })
  }
  const inlet = [
    [-5.61, 0.306, 0.01],
    [-5.61, 0.306, 2.99],
    [-4.21, 0.306, 2.99],
    [-4.21, 0.306, 2.49],
  ]
  const poly = (ps, r, m, p = shop) => {
    const c = new T.CurvePath()
    for (let i = 1; i < ps.length; i++) c.add(new T.LineCurve3(V(...ps[i - 1]), V(...ps[i])))
    const tube = mesh(new T.TubeGeometry(c, ps.length * 16, r, 12, false), m, p)
    for (let i = 1; i < ps.length - 1; i++)
      mesh(new T.SphereGeometry(r, 16, 12), m, p).position.set(...ps[i])
    return tube
  }
  poly(inlet, 0.05, steel)
  rod([-5.61, 0.306, 1.09], [-5.61, 0.306, 1.29], 0.081, blue)
  const hand = ring([-5.61, 0.176, 1.19], 0.107, 0.013, orange)
  hand.rotation.x = pi / 2
  rod([-5.61, 0.306, 1.19], [-5.61, 0.176, 1.19], 0.022, dark)
  box([0, 0, 0], [0.196, 0.015, 0.014], orange, hand)
  const jet = mesh(cyl, glow(0x75e7ff, 0.78))
  const cart = add(new T.Group())
  box([-2.25, -2.37, 0.165], [1.24, 0.85, 0.143], dark, cart)
  for (let j of [-1, 1])
    for (let k of [-1, 1])
      rod(
        [-2.25 + 0.485 * j, -2.4 + k * 0.32, 0.094],
        [-2.25 + 0.485 * j, -2.34 + k * 0.32, 0.094],
        0.096,
        dark,
        cart,
      )
  const violet = metal(0x6b55de, 0.19)
  for (const [z1, z2, r, m] of [
    [0.236, 1.375, 0.373, metal(0xe3ebf4, 0.16)],
    [1.35, 1.42, 0.38, steel],
    [1.42, 1.47, 0.17, dark],
    [0.836, 0.966, 0.377, violet],
  ])
    rod([-2.414, -2.37, z1], [-2.414, -2.37, z2], r, m, cart)
  rod([-1.854, -2.37, 0.237], [-1.854, -2.37, 0.64], 0.135, blue, cart)
  const cipSupply = [
    [-2.414, -2.37, 0.35],
    [-1.854, -2.37, 0.35],
    [-1.63, -2.37, 0.35],
    [-1.63, -0.78, 0.35],
    [-1.892, -0.78, 0.395],
  ]
  const cipReturn = [
    [-1.21, 0.932, 2.813],
    [-1.21, -0.72, 2.813],
    [-1.21, -1.98, 1.65],
    [-2.414, -2.37, 1.65],
    [-2.414, -2.37, 1.43],
  ]
  for (const path of [cipSupply, cipReturn]) poly(path, 0.032, violet, cart)
  const beacons = [
    [-2.449, -0.995, 1.165],
    [2.45, -0.795, 1.165],
    [2.693, 0.415, 1.477],
    [2.026, -0.098, 1.113],
    [1.776, -0.31, 0.679],
    [-1.854, -2.37, 0.673],
  ].map((p) => {
    const b = mesh(new T.SphereGeometry(0.043, 13, 10), glow(0x445166))
    b.position.set(...p)
    return b
  })
  const tint = ['#087df7', '#00ffe1', '#ff9836', '#b184ff', '#ffd262']
  const routes = [],
    dot = new T.SphereGeometry(1, 7, 5),
    mx = new T.Matrix4()
  function track(keys, coords, index, num = 18, size = 0.026, core = false) {
    const path = new T.CurvePath()
    coords.slice(1).forEach((p, i) => path.add(new T.LineCurve3(V(...coords[i]), V(...p))))
    const g = add(new T.Group(), core ? display : shop)
    const run = add(new T.InstancedMesh(dot, glow(tint[index], 0.97, true), num), g)
    run.renderOrder = 7
    run.frustumCulled = false
    const trace = mesh(
      new T.TubeGeometry(path, coords.length * 16, size * 0.31, 5, false),
      glow(tint[index], 0.48, true),
      g,
    )
    trace.renderOrder = 6
    routes.push({ keys: keys.split(' '), path, index, g, run, size, num, core })
  }
  track('fill', inlet, 0)
  const supply = [
    [-3.85, 0.306, 0.395],
    [-3.85, -0.78, 0.395],
    [-1.892, -0.78, 0.395],
    [-1.892, 0, 0.395],
    [1.78, 0, 0.395],
  ]
  track('prime prod flush', supply, 0, 22)
  const ret = [
    [targetX, 0, 2.255],
    [1.826, 0, 2.255],
    [1.826, 0, 2.813],
    [1.826, 0.932, 2.813],
    [-3.85, 0.932, 2.813],
    [-3.85, 0.932, 2.37],
  ]
  track('prime prod', ret, 4, 26)
  const permeate = [
    [1.875, 0.415, 1.19],
    [2.996, 0.415, 1.19],
    [2.996, 0.415, 2.565],
    [3.58, 0.415, 2.565],
    [3.58, 0.797, 2.565],
    [3.58, 0.797, 2.32],
  ]
  track('prod', permeate, 1, 14)
  track(
    'bw',
    [
      [3.58, 0.68, 0.395],
      [3.58, -0.58, 0.395],
      [2.026, -0.58, 0.395],
      [2.026, -0.58, 0.825],
      [2.026, 0.415, 0.825],
      [1.875, 0.415, 0.825],
      [1.875, 0.415, 1.19],
    ],
    2,
  )
  track(
    'empty',
    [
      [-3.85, 0.306, 0.395],
      [-3.85, -0.78, 0.395],
      [-3.85, -0.78, 0],
    ],
    2,
    8,
  )
  track(
    'bw flush drain',
    [
      [targetX, 0, 0.395],
      [1.776, 0, 0.395],
      [1.776, -0.587, 0.395],
      [1.776, -0.587, 0],
    ],
    2,
    11,
  )
  track('cip', cipSupply.concat(supply.slice(3)), 3)
  track('cip', ret.slice(0, 4).concat(cipReturn), 3, 24)
  for (let i = 0; i < 8; i++) {
    const x = 0.354 * (i - 3.5)
    track(
      'prime prod flush',
      [
        [x, 0, 0.395],
        [x, 0, 2.255],
      ],
      0,
      5,
      0.017,
    )
    track(
      'cip',
      [
        [x, 0, 0.395],
        [x, 0, 2.255],
      ],
      3,
      6,
      0.021,
    )
    const branch = [
      [x, 0, 1.23],
      [x, 0.12, 2.083],
      [x, 0.415, 2.083],
      [1.875, 0.415, 2.083],
      [1.875, 0.415, 1.19],
    ]
    if ([0, 3, 6].includes(i)) track('prod', branch, 1, 12, 0.02)
    track('bw', [...branch].reverse().concat([[x, 0, 0.395]]), 2, 11, 0.02)
  }
  for (const x of [-0.05, -0.025, 0, 0.025, 0.05]) {
    const axial = [
      [x, 0, -0.17],
      [x, 0, 0.025],
      [x, 0, 0.091],
      [0.187, 0, 0.091],
    ]
    track('prod prime flush', axial, 0, 9, 0.00265, true)
    track('cip', axial, 3, 10, 0.00245, true)
    const cross = [
      [x, 0, -0.068],
      [x, -0.06, -0.053],
      [0.091, -0.058, -0.053],
      [0.149, -0.058, -0.053],
    ]
    track('prod', cross, 1, 7, 0.0024, true)
    track(
      'bw',
      cross
        .slice()
        .reverse()
        .concat([[x, 0, -0.189]]),
      2,
      10,
      0.00245,
      true,
    )
  }
  const dirt = add(new T.InstancedMesh(dot, glow(0xd4812d, 0.9, true), 190), display)
  dirt.renderOrder = 8
  dirt.frustumCulled = false
  const foul = mesh(cyl, glow(0xe27210, 0.25))
  foul.position.set(targetX, 0, 1.33)
  foul.rotation.x = pi / 2
  foul.scale.set(0.112, 1.3, 0.112)
  const actuators = []
  function liquidFrame(r) {
    if (s.valvePoints && !actuators.length) {
      for (const { xyz, key } of s.valvePoints) {
        const g = add(new T.Group())
        g.position.set(...xyz)
        const m = glow(0x1eb4a2)
        rod([0, 0, -0.06], [0, 0, 0.071], 0.016, steel, g)
        rod([-0.094, 0, 0.08], [0.094, 0, 0.08], 0.019, m, g)
        ring([0, 0, 0.08], 0.091, 0.008, m, g)
        actuators.push({ g, key, m })
      }
    }
    for (const { g, key, m } of actuators) {
      const n = s.openings?.[key] ?? 0
      g.visible = s.k >= 5 && (key !== 'cip' || (s.k >= 11 && s.k <= 13))
      g.rotation.z = ((100 - n) * Math.PI) / 200
      m.color.set(s.selectedValve === key ? 0xffbb31 : n > 0 ? 0x00d7a8 : 0x59687b)
    }
    const { k, t, feed: inLevel, clean: outLevel, clock } = s
    for (const [i, d] of drums.entries()) {
      const h = (i ? outLevel : inLevel) * d.h
      d.o.children.forEach((o) => (o.material.opacity = k < 5 ? 0.99 : 0.31))
      d.liquid.visible = d.level.visible = k >= 5 && h > 0.01
      d.liquid.position.set(d.x, d.y, 0.21 + h / 2)
      d.liquid.scale.set(d.r, h, d.r)
      d.level.position.z = 0.21 + h
    }
    jet.visible = r.filling
    if (r.filling) line(jet, V(-4.21, 0.306, 2.503), V(-4.21, 0.306, 0.21 + 2.38 * inLevel), 0.046)
    hand.rotation.y = (s.openings?.fill ?? 0) * 0.06
    cart.visible = k >= 11 && k <= 13
    if (cart.visible)
      cart.scale.z =
        k === 11 ? 0.001 + ease(t) * 0.999 : k === 13 ? 1 - 0.999 * ease((t - 0.86) / 0.14) : 1
    const sig = [
      r.feedPump,
      r.reverse,
      (s.openings?.product ?? 0) > 0,
      (s.openings?.backwash ?? 0) > 0,
      (s.openings?.drain ?? 0) > 0,
      r.cip,
    ]
    beacons.forEach((b, i) => {
      b.visible = i !== 5 || cart.visible
      b.material.color.set(s.alarm ? 0xff5939 : sig[i] ? 0x14ffac : 0x344253)
    })
    const mode = r.reverse
      ? 'bw'
      : r.cip
        ? 'cip'
        : r.flush
          ? 'flush'
          : r.prod
            ? 'prod'
            : r.prime
              ? 'prime'
              : r.filling
                ? 'fill'
                : r.waste
                  ? k === 5
                    ? 'empty'
                    : 'drain'
                  : ''
    for (const { keys, g, path, num, size, run, core } of routes) {
      g.visible =
        (keys.includes(mode) || (keys.includes('fill') && r.filling)) && core === (view === 3)
      if (!g.visible) continue
      for (let i = 0; i < num; i++) {
        const u =
          (i / num +
            (s.flowClock ?? clock) *
              (core ? 0.42 : 1.38 / path.getLength()) *
              (s.monitor ? 1 : r.prod ? s.hz / 42 : r.reverse ? s.back / 75 : 1)) %
          1
        const p = path.getPoint(u)
        run.setMatrixAt(i, mx.makeScale(size, size, size).setPosition(p))
      }
      run.instanceMatrix.needsUpdate = true
    }
    foul.visible = k >= 7 && s.strain > 0.26
    foul.material.opacity = s.strain * 0.58
    if (view === 3) {
      dirt.count = Math.round(185 * s.strain)
      for (let i = 0; i < dirt.count; i++) {
        const u = i * 2.39996,
          a = 0.018 + 0.067 * ((i * 0.617) % 1)
        const z = 0.014 + (r.reverse || r.cip ? ((clock * 0.44 + i * 0.361) % 1) * 0.084 : 0)
        dirt.setMatrixAt(
          i,
          mx.makeScale(0.0021, 0.0021, 0.0021).setPosition(a * Math.cos(u), a * Math.sin(u), z),
        )
      }
      dirt.instanceMatrix.needsUpdate = true
    }
  }

  let view = 0,
    az = 0.345,
    el = 0.215,
    dist = 10,
    focus = V(0, 0, 1.6),
    zoom = 1,
    offset = V(),
    a0 = 0,
    e0 = 0,
    drag = null,
    tags = true,
    lastShadow = '',
    width = 0,
    height = 0,
    instant = true
  const labels = document.querySelector('#labels')
  function preset(id) {
    instant = instant || id === 3 || view === 3 || id === 1 || view === 1
    view = id
    zoom = 1
    offset.set(0, 0, 0)
    a0 = e0 = 0
    shop.visible = id !== 3
    display.visible = id === 3
    scene.background.set(id === 3 ? 0x28415b : 0xd5e4ef)
    document
      .querySelectorAll('[data-view]')
      .forEach((o) => o.classList.toggle('active', +o.dataset.view === view))
  }
  function scale(f) {
    zoom = clamp(zoom * f, 0.48, 1.52)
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
  let prev = []
  const label = (i, name, p, dir) => {
    let b = prev[i]
    if (!b) {
      b = prev[i] = document.createElement('span')
      labels.append(b)
    }
    b.className = dir || ''
    if (name !== b.textContent) b.textContent = name
    const q = p.project(cam)
    b.hidden = !tags || !name || q.z > 1 || q.z < 0 || Math.abs(q.x) > 0.78 || Math.abs(q.y) > 0.72
    b.style.left = (q.x + 1) * 50 + '%'
    b.style.top = (1 - q.y) * 50 + '%'
  }

  function frame(dt) {
    const { k, t } = s
    const { x, y, z, lock, up: reel } = position(s)
    const progress = k === 4 ? ease((t - 0.75) / 0.25) : +(k >= 5)
    const hx = x + (-4.86 - x) * progress,
      hy = y + (1.664 - y) * progress
    const hz = 3.124 + z + reel * 0.877
    rig.visible = cradle.visible = k < 5
    bridge.position.y = hy - 1.664
    car.position.set(hx + 4.86, hy - 1.664, 0)
    hook.position.set(hx + 4.86, hy - 1.664, hz - 4.001)
    unit.position.set(x, y, z)
    brace.visible = k >= 4
    brace.position.set(x, y - 0.24 * (1 - lock), z)
    jointL.visible = jointR.visible = tap.visible = k >= 4
    jointL.position.y = jointR.position.y = -0.267 * (1 - lock)
    tap.position.y = 0.18 * (1 - lock)
    mark.visible = k < 4
    dock.visible = k < 5
    cradle.position.set(x, y, z)
    cradle.visible = k < 4 || (k === 4 && t < 0.55)
    for (const [c, j] of ropeEnds)
      line(c, V(hx + 0.115 * j, hy, 5.514), V(hx + 0.115 * j, hy, hz + 0.56), 0.009)
    straps.forEach(({ j, wire, lug, anchor }, i) => {
      const loose = 1 - s.slings[i]
      anchor.position.set(x + j * 0.109, y - 0.088, z + 2.21)
      anchor.visible = cradle.visible
      lug.position.set(hx + j * (0.109 + 0.151 * loose), hy - 0.088, hz - 0.904 + 0.089 * loose)
      line(wire, V(hx, hy, hz + 0.012), lug.position, 0.011)
    })
    const r = read(s)
    liquidFrame(r)
    const w = canvas.clientWidth || 900,
      h = canvas.clientHeight || 570
    if (w !== width || h !== height) {
      width = w
      height = h
      renderer.setPixelRatio(lite ? Math.min(0.93, 900 / w) : Math.min(devicePixelRatio || 1, 1.45))
      renderer.setSize(w, h, false)
      cam.aspect = w / h
    }
    const poses = [
      [0.407, 0.214, 11.97, 0.29, -0.05, 1.47, 10.95, 6.12],
      [-0.442, 0.463, 12.2, -0.42, 1.23, 1.26, 13.65, 7.76],
      [-0.61, 0.33, 3.79, -0.12, 0, 1.626, 3.16, 2.13],
      [0.384, 0.637, 1.245, 0, 0, 0.037, 0.721, 0.446],
      [0.39, 0.182, 6.46, x, y, z + 1.764, 5.46, 4.86],
      [0.42, 0.259, 5.7, 2.81, 0.12, 1.13, 4.576, 3.385],
      [0.23, 0.223, 7.18, -2.91, -0.18, 1.27, 5.784, 4.016],
      [0.26, 0.18, 11.36, -0.437, -0.45, 3.02, 12.28, 8.42],
    ]
    const [a, e, d, fx, fy, fz, fw, fh] = poses[view]
    const mix = instant || lite ? 1 : 1 - Math.exp(-6 * dt)
    az += (a + a0 - az) * mix
    el += (clamp(e + e0, -0.025, 1.53) - el) * mix
    dist += (d - dist) * mix
    const fov = (2 * Math.atan((Math.max(fh, fw / cam.aspect) / (2 * d)) * zoom) * 180) / pi
    cam.fov += (clamp(fov, 12, 98) - cam.fov) * mix
    cam.updateProjectionMatrix()
    focus.lerp(V(fx, fy, fz).add(offset), mix)
    cam.position
      .copy(focus)
      .add(
        V(Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), Math.sin(el)).multiplyScalar(
          dist,
        ),
      )
    if (view !== 3) {
      cam.position.x = clamp(cam.position.x, -7.065, 7.065)
      cam.position.y = clamp(cam.position.y, -11.69, 6.56)
      cam.position.z = clamp(cam.position.z, 0.132, 6.54)
    }
    roof.visible = view === 7
    bridge.visible = car.visible = view === 7 || cam.position.z < 5.28
    cam.lookAt(focus)
    cam.updateMatrixWorld()
    instant = false
    const shadow = [k, view, ...[x, y, z, hz, hx, lock].map((n) => n.toFixed(1))].join('/')
    if (lastShadow !== shadow) {
      renderer.shadowMap.needsUpdate = true
      lastShadow = shadow
    }
    const slots =
      view === 3
        ? [
            ['端盖', -0.1, 0.012, 0.164],
            ['碳化硅膜芯', 0.039, -0.048, 0.022, 'r'],
            ['流道', -0.033, -0.044, 0.008],
          ]
        : view === 4
          ? [
              ['卷扬吊钩', hx, hy, hz + 0.32],
              ['M01-04', x, y, z + 1.23, 'r'],
            ]
          : view === 5
            ? [
                ['反洗泵 B-01', 2.45, -0.58, 0.93],
                ['产水罐', 3.58, 0.71, 1.54, 'r'],
              ]
            : view === 6
              ? [
                  ['原水罐', -3.85, 0.01, 1.86],
                  ['进水泵 P-01', -2.449, -0.78, 1.23, 'r'],
                ]
              : view === 2
                ? [
                    ['端头卡箍', -0.354, 0, 2.255],
                    ['X200 膜壳', 0.53, 0, 1.37, 'r'],
                  ]
                : view === 7
                  ? [
                      ['桥式行车', hx, hy, 5.62],
                      ['M01 过滤单元', 0.33, 0, 1.16, 'r'],
                    ]
                  : cart.visible
                    ? [
                        ['清洗罐', -2.41, -2.37, 1.23],
                        ['循环回路', -1.21, 0.9, 2.813, 'r'],
                      ]
                    : k < 5
                      ? [
                          ['待装膜柱', x, y, z + 1.51],
                          ['M01-04 工位', targetX, 0, 1.45, 'r'],
                          ['产水罐', 3.58, 0.56, 1.87, 'r'],
                        ]
                      : [
                          ['原水 ' + Math.round(s.feed * 100) + '%', -3.74, -0.5, 1.71, 'r'],
                          ['M01 膜组', -0.17, 0, 1.89, 'r'],
                          ['产水 ' + Math.round(s.clean * 100) + '%', 3.58, 0.56, 1.35, 'r'],
                        ]
    for (let i = 0; i < 3; i++) {
      const [name = '', x = 0, y = 0, z = 0, side = ''] = slots[i] || []
      label(i, s.monitor && view !== 3 ? '' : name, V(x, y, z), side)
    }
    renderer.render(scene, cam)
    // Limit the number of queued WebGL frames on slower adapters.
    if (gl.fenceSync) {
      if (fence) gl.deleteSync(fence)
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
      gl.flush()
    }
  }
  preset(0)
  return {
    frame,
    preset,
    scale,
    lite,
    ready() {
      if (!fence) return true
      if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return false
      gl.deleteSync(fence)
      fence = null
      return true
    },
    project(xyz) {
      const q = V(...xyz).project(cam)
      return [((1 + q.x) * width) / 2, ((1 - q.y) * height) / 2, q.z]
    },
    get view() {
      return view
    },
    tags: () => {
      tags = !tags
      return tags
    },
  }
}
