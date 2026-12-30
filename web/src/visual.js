import * as T from '../vendor/three/three.module.min.js'
import { valves } from './process.js'
const $ = (s) => document.querySelector(s),
  V = (...p) => new T.Vector3(...p)
export function visual({ views, lines }, choose) {
  const canvas = $('#fx'),
    ctx = canvas.getContext('2d'),
    gl = $('#gl'),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 130)
  camera.up.set(0, 0, 1)
  let view = 'all',
    tags = false,
    w = 1,
    h = 1,
    zoom = 1,
    az = 0.27,
    el = 0.26,
    renderer,
    scene,
    dirty = true,
    pending = false
  const spots = valves.map(([key, name, id]) => {
    const btn = document.createElement('button')
    btn.title = name
    btn.onclick = () => choose(key)
    $('#spots').append(btn)
    return btn
  })
  function resize() {
    const rect = canvas.getBoundingClientRect(),
      dpr = Math.min(devicePixelRatio, 2)
    if (!rect.width || !rect.height) return
    if (w !== rect.width || h !== rect.height) {
      w = rect.width
      h = rect.height
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      dirty = true
    }
  }
  new ResizeObserver(resize).observe(canvas)
  resize()
  function frame() {
    const orbit = view === 'orbit',
      [p, d, size, width, height] = views[orbit ? 'all' : view],
      scale =
        Math.max(size, (((size * height) / width) * w) / h) /
        2 /
        (orbit ? zoom : 1)
    camera.left = -scale
    camera.right = scale
    camera.top = (scale * h) / w
    camera.bottom = -camera.top
    camera.position
      .copy(V(...p))
      .add(
        orbit
          ? V(
              Math.sin(az) * Math.cos(el),
              -Math.cos(az) * Math.cos(el),
              Math.sin(el),
            ).multiplyScalar(35)
          : V(...d),
      )
    camera.lookAt(...p)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    if (orbit && scene) {
      renderer.setSize(w, h, false)
      renderer.render(scene, camera)
    }
    dirty = false
  }
  async function load() {
    if (pending) return
    pending = true
    $('#hint').textContent = '加载三维模型…'
    try {
      renderer = new T.WebGLRenderer({
        canvas: gl,
        antialias: true,
        alpha: true,
      })
      renderer.setPixelRatio(Math.min(1.45, devicePixelRatio))
      renderer.outputColorSpace = T.SRGBColorSpace
      const world = new T.Scene()
      const lamp = new T.HemisphereLight(0xe8f4ff, 0xa6b8cb, 1.85)
      lamp.position.set(0, 0, 10)
      world.add(lamp)
      for (const p of [
        [-6, -8, 10, 2.15],
        [8, 1, 6, 1.05],
        [0, -7, 1, 0.54],
      ]) {
        const light = new T.DirectionalLight(0xffffff, p[3])
        light.position.set(...p)
        world.add(light)
      }
      for (const f of ['wash', 'hall']) {
        const res = await fetch(window.washModel?.(f) ?? './assets/' + f + '.bin')
        if (!res.ok) throw Error()
        const data = await new Response(
          res.body.pipeThrough(new DecompressionStream('gzip')),
        ).arrayBuffer()
        const len = new DataView(data).getUint32(0, true),
          [colors, groups] = JSON.parse(
            new TextDecoder().decode(new Uint8Array(data, 4, len)),
          ),
          buf = data.slice(len + 4)
        let off = 0
        for (const [g, key, n] of groups) {
          const start = off
          off += 9 * n
          if (off % 2) off++
          if (f === 'hall' && g !== 'tower') continue
          const geo = new T.BufferGeometry()
          geo.setAttribute(
            'position',
            new T.BufferAttribute(
              Float32Array.from(
                new Int16Array(buf, start, n * 3),
                (v) => v / 1500,
              ),
              3,
            ),
          )
          geo.setAttribute(
            'normal',
            new T.BufferAttribute(
              Float32Array.from(
                new Int8Array(buf, start + 6 * n, n * 3),
                (v) => v / 126,
              ),
              3,
            ),
          )
          const [r, b, c, metal] = colors[key],
            m = new T.MeshPhongMaterial({
              color: new T.Color(r, b, c),
              shininess: 24,
              specular: new T.Color().setScalar(0.06 + 0.18 * metal),
              side: T.DoubleSide,
            })
          if (g === 'tower') {
            const inst = new T.InstancedMesh(geo, m, 16)
            let i = 0
            for (const y0 of [0, 4.02])
              for (const y of [-0.48, 0.48])
                for (const x of [-1.47, -0.49, 0.49, 1.47])
                  inst.setMatrixAt(
                    i++,
                    new T.Matrix4()
                      .makeRotationZ(y < 0 ? Math.PI : 0)
                      .setPosition(x, y + y0, -1.798),
                  )
            world.add(inst)
          } else world.add(new T.Mesh(geo, m))
        }
      }
      if (renderer.getContext().isContextLost()) throw Error()
      scene = world
      if (view === 'orbit') select('orbit')
    } catch {
      fail()
    } finally {
      pending = false
    }
  }
  function fail() {
    scene = null
    select('all')
    $('#hint').textContent = '3D 暂不可用，已切换到渲染视图'
  }
  gl.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    fail()
  })
  let drag
  gl.onpointerdown = (e) => {
    drag = [e.clientX, e.clientY]
    gl.setPointerCapture(e.pointerId)
  }
  gl.onpointermove = (e) => {
    if (!drag) return
    az -= (e.clientX - drag[0]) * 0.008
    el = Math.min(1.45, Math.max(-0.34, el + (e.clientY - drag[1]) * 0.008))
    drag = [e.clientX, e.clientY]
    dirty = true
  }
  gl.onlostpointercapture =
    gl.onpointerup =
    gl.onpointercancel =
      () => (drag = null)
  gl.onwheel = (e) => {
    e.preventDefault()
    zoom = Math.min(4, Math.max(0.55, zoom * Math.exp(-e.deltaY * 0.001)))
    dirty = true
  }
  function select(k) {
    view = k
    dirty = true
    const orbit = k === 'orbit'
    for (const b of document.querySelectorAll('[data-view]'))
      b.classList.toggle('on', b.dataset.view === view)
    $('#render').hidden = orbit && !!scene
    gl.hidden = !$('#render').hidden
    $('#hint').textContent = ''
    if (!orbit) $('#render').src = window.washImage?.(k) ?? 'assets/views/' + k + '.webp'
    else if (!scene) load()
    else $('#hint').textContent = '拖动旋转 · 滚轮缩放'
  }
  for (const b of document.querySelectorAll('[data-view]'))
    b.onclick = () => select(b.dataset.view)
  $('#tags').onclick = () => {
    tags = !tags
    $('#tags').classList.toggle('on', tags)
  }
  $('#expand').onclick = () => $('.scene').classList.toggle('big')
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') $('.scene').classList.remove('big')
  })
  function xy(p) {
    const a = V(...p).project(camera)
    return [((1 + a.x) * w) / 2, ((1 - a.y) * h) / 2]
  }
  function line(ps, c, r, alpha = 1, fill = false) {
    ctx.beginPath()
    ps.map(xy).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.globalAlpha = alpha
    ctx.lineWidth = r
    ctx.strokeStyle = c
    ctx.fillStyle = c
    if (fill) ctx.fill()
    else ctx.stroke()
    ctx.globalAlpha = 1
  }
  function paint(d, v, q, t, selected, stale) {
    if (dirty) {
      try {
        frame()
      } catch {
        fail()
        return
      }
    }
    ctx.clearRect(0, 0, w, h)
    ctx.lineJoin = ctx.lineCap = 'round'
    if (view === 'orbit' && !scene) return
    const level = -2.055 + d.feedLevel * 0.0203
    if (view !== 'bay') {
      line(
        [
          [-2.18, -1.22, -2.08],
          [2.18, -1.22, -2.08],
          [2.18, -1.22, level],
          [-2.18, -1.22, level],
        ],
        '#087fee',
        1,
        0.23,
        true,
      )
      line(
        [
          [-2.18, -1.22, level],
          [2.18, -1.22, level],
        ],
        '#6ef9ff',
        2,
        0.9,
      )
      line(
        [
          [5.62, -1.06, 0.22],
          [5.62, -1.06, 1.84],
        ],
        '#104069',
        6,
        0.6,
      )
      line(
        [
          [5.62, -1.06, 0.22],
          [5.62, -1.06, 0.22 + (1.62 * d.cleanLevel) / 100],
        ],
        '#28f2d3',
        4,
      )
      if (d.fouling > 0)
        for (const x of [-1.47, -0.49, 0.49, 1.47]) {
          line(
            [
              [x - 0.32, -1.21, -1.68],
              [x + 0.32, -1.21, -1.68],
              [x + 0.32, -1.21, -0.34],
              [x - 0.32, -1.21, -0.34],
            ],
            '#b57528',
            1,
            (0.48 * d.fouling) / 100,
            true,
          )
        }
      if (q.air && !stale && d.feedLevel > 3)
        for (let i = 0; i < Math.min(140, q.air * 3); i++) {
          const [x, y] = xy([
            Math.sin(i * 72.48) * 1.89 + 0.038 * Math.sin(t * 5 + i),
            -1.23,
            -2 + (level + 2) * ((t * 0.48 + i * 0.1777) % 1),
          ])
          ctx.fillStyle = '#d9faffbc'
          ctx.beginPath()
          ctx.arc(x, y, view === 'film' ? 2 : 1, 0, 7)
          ctx.fill()
        }
    }
    if (!stale) {
      const flows = {
        feed: q.feed,
        separate: q.feed,
        inlet: q.feed,
        air: q.air,
        product: q.product,
        uv: d.uv ? q.product : 0,
        spray: q.spray,
        backwash: q.bw,
        drain: q.drain,
        cip: q.cip,
        vent: v.vent && d.mode !== 'stop' ? 1 : 0,
      }
      for (const [k, ps] of Object.entries(lines)) {
        const f = flows[k]
        if (!f) continue
        const c =
          {
            product: '#0083ff',
            uv: '#00b6eb',
            spray: '#00b29d',
            air: '#7acaeb',
            vent: '#87b9ed',
            backwash: '#fe742f',
            drain: '#fc702a',
            cip: '#9956ea',
          }[k] || '#c18020'
        line(ps, c, view === 'film' ? 5 : 3.3, 0.86)
        ctx.setLineDash([3, 13])
        ctx.lineDashOffset = -t * (10 + Math.min(f, 10) * 7)
        line(ps, '#fff', 1.9)
        ctx.setLineDash([])
      }
      if (q.spray && ['bay', 'all', 'orbit'].includes(view))
        for (const x of [-3.52, 3.52])
          for (const i of [-1, 1])
            for (let j = 0; j < 6; j++) {
              const z = 3.6 + j * 0.57
              for (let k = 0; k < 10; k++) {
                const a =
                    (t * (1.2 + q.spray * 0.19) + k * 0.121 + j * 0.442) % 1,
                  b = a + 0.13
                const spot = (u) => [
                  x + i * (2.03 - u * 0.92),
                  -0.32 + Math.sin(k * 22.5 + j) * u * 0.36,
                  z - u * 0.19 - u * u * (0.12 + 0.22 * Math.cos(k * 14.1)),
                ]
                line(
                  [spot(a), spot(b)],
                  k % 2 ? '#fff' : '#89ecff',
                  1.5,
                  Math.min(0.8, q.spray * 0.16),
                )
              }
            }
    }
    valves.forEach(([key, name, id, p], i) => {
      const [x, y] = xy(p),
        button = spots[i],
        sel = key === selected
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(((100 - v[key]) * Math.PI) / 200)
      ctx.fillStyle = stale ? '#8093a4' : v[key] ? '#008672' : '#53657a'
      ctx.strokeStyle = 'white'
      ctx.lineWidth = 1.3
      ctx.beginPath()
      ctx.arc(0, 0, 5, 0, 7)
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(-3, 0)
      ctx.lineTo(3, 0)
      ctx.stroke()
      ctx.restore()
      button.hidden =
        (!tags && !sel) ||
        x < 20 ||
        x > w - 20 ||
        y < 0 ||
        y > h ||
        view === 'bay'
      if (button.hidden) return
      const txt = (sel ? name : id) + ' ' + Math.round(v[key]) + '%'
      if (button.textContent !== txt) button.textContent = txt
      button.style.left = Math.max(36, Math.min(w - 36, x)) + 'px'
      button.style.top =
        Math.max(12, Math.min(h - 12, y + (i % 2 ? -18 : 17))) + 'px'
      button.className = sel ? 'on' : v[key] ? 'active' : ''
    })
  }
  return { select, paint }
}
