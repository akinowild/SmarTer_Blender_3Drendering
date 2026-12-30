import * as T from '../vendor/three/three.module.min.js'
import { lightingControls } from './lighting.js'
import { valves } from './process.js'
const $ = (s) => document.querySelector(s),
  V = (...p) => new T.Vector3(...p)
export function visual({ views, lines, anchors, pit }, choose, config) {
  const canvas = $('#fx'),
    ctx = canvas.getContext('2d', { willReadFrequently: true }),
    gl = $('#gl'),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 130)
  camera.up.set(0, 0, 1)
  let view = 'all',
    tags = false,
    w = 1,
    h = 1,
    zoom = 1,
    az = 0.27,
    el = 0.62,
    renderer,
    scene,
    software = false,
    dirty = true,
    pending = false
  let light, relight
  const layers = $('#lightLayers')
  lightingControls(config, (settings) => {
    light = settings
    $('#soft').style.opacity = 1 - light.window / 100
    layers.style.filter =
      'brightness(' +
      2 ** (light.exposure / 2.2) +
      ') contrast(' +
      light.contrast +
      '%) drop-shadow(0 17px 16px #18457330)'
    gl.style.filter =
      light.contrast === 100 ? 'none' : 'contrast(' + light.contrast + '%)'
    relight?.()
    dirty = true
  })
  $('#orbitLight').onclick = () => select('orbit')
  const spots = valves.map(([key, name, id]) => {
    const btn = document.createElement('button')
    btn.title = name
    btn.onclick = () => {
      focus(false)
      controls(true)
      choose(key)
    }
    $('#spots').append(btn)
    return btn
  })
  function resize() {
    const rect = canvas.getBoundingClientRect(),
      dpr = Math.min(
        devicePixelRatio,
        1.6,
        Math.sqrt(3400000 / Math.max(1, rect.width * rect.height)),
      )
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
  const bounds = $('#frameBounds')
  new ResizeObserver(() => {
    dirty = true
  }).observe(bounds)
  let crop
  function frame() {
    const orbit = view === 'orbit' && !!scene
    const [p, d, size, width, height] = views[view === 'orbit' ? 'all' : view]
    const box = bounds.getBoundingClientRect()
    // The transparent margins in the panorama can extend behind the controls.
    const ratio = Math.min(
      box.width / width,
      (box.height / height) * (view === 'all' || view === 'orbit' ? 1.24 : 1),
    )
    const iw = Math.max(1, width * ratio),
      ih = (iw * height) / width
    const x = box.left + (box.width - iw) / 2,
      y = box.top + (box.height - ih) / 2
    crop = orbit ? null : { x, y, iw, ih }
    Object.assign(layers.style, {
      width: iw + 'px',
      height: ih + 'px',
      top: y + 'px',
      left: x + 'px',
    })
    const units = size / iw / (orbit ? zoom : 1)
    camera.left = -(x + iw / 2) * units
    camera.right = camera.left + w * units
    camera.top = (y + ih / 2) * units
    camera.bottom = camera.top - h * units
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
      const physicalScale = Math.min(
        devicePixelRatio,
        1.35,
        Math.sqrt((software ? 720000 : 2200000) / (w * h)),
      )
      if (
        gl.width !== Math.floor(w * physicalScale) ||
        gl.height !== Math.floor(h * physicalScale)
      ) {
        renderer.setPixelRatio(physicalScale)
        renderer.setSize(w, h, false)
      }
      renderer.render(scene, camera)
    }
    dirty = false
  }
  async function load() {
    if (pending) return
    pending = true
    $('#hint').textContent = '加载三维模型…'
    try {
      const context = gl.getContext('webgl2', { alpha: true, antialias: false })
      if (!context) throw Error('WebGL 2')
      const debug = context.getExtension('WEBGL_debug_renderer_info')
      software =
        !!debug &&
        /SwiftShader|llvmpipe|Software/i.test(
          context.getParameter(debug.UNMASKED_RENDERER_WEBGL),
        )
      renderer = new T.WebGLRenderer({ canvas: gl, context, alpha: true })

      renderer.outputColorSpace = T.SRGBColorSpace
      const world = new T.Scene()
      renderer.toneMapping = T.ACESFilmicToneMapping
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = software ? T.BasicShadowMap : T.PCFShadowMap
      renderer.shadowMap.autoUpdate = false
      const sky = new T.HemisphereLight(0xe7f3ff, 0x85a3bc, 1.75)
      sky.position.set(0, 0, 10)
      const sun = new T.DirectionalLight(0xffeed4, 3)
      sun.castShadow = true
      const resolution = software ? 1024 : 2048
      sun.shadow.mapSize.set(resolution, resolution)
      Object.assign(sun.shadow.camera, {
        left: -15,
        right: 15,
        bottom: -15,
        top: 15,
        near: 0.3,
        far: 50,
      })
      sun.shadow.camera.updateProjectionMatrix()
      sun.shadow.bias = -0.0002
      sun.shadow.normalBias = 0.018
      sun.shadow.radius = 2
      const front = new T.DirectionalLight(0xe8f3ff, 1.2)
      front.position.set(3, -10, 8)
      const task = new T.PointLight(0xa1eaff, 2.1, 3.6)
      task.position.set(1.5, -2.3, -0.46)
      world.add(sky, sun, sun.target, front, task)
      let lastAngle
      relight = () => {
        const fraction = light.window / 100
        renderer.toneMappingExposure = 0.86 * 2 ** light.exposure
        sun.intensity = 3.15 * fraction
        sky.intensity = 2.65 - 1.06 * fraction
        front.intensity = 1.95 - 0.88 * fraction
        task.intensity = 3.1 - 1.3 * fraction
        if (lastAngle !== light.angle) {
          lastAngle = light.angle
          const a = (light.angle * Math.PI) / 180
          sun.position.set(17 * Math.sin(a), -17 * Math.cos(a), 16)
          renderer.shadowMap.needsUpdate = true
        }
      }
      relight()
      {
        const f = 'wash'
        const res = await fetch(
          window.washModel?.(f) ?? './assets/' + f + '.bin',
        )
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
          if (g === 'scraper') continue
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
          if (key === 'CW 透视水体') {
            m.transparent = true
            m.opacity = 0.15
            m.depthWrite = false
          }
          const mesh = new T.Mesh(geo, m)
          mesh.castShadow = mesh.receiveShadow = !m.transparent
          world.add(mesh)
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
    relight = undefined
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
    document.body.classList.toggle('rotating', orbit)
    for (const b of document.querySelectorAll('[data-view]'))
      b.classList.toggle('on', b.dataset.view === view)
    layers.hidden = orbit && !!scene
    gl.hidden = !layers.hidden
    $('#hint').textContent = ''
    if (!layers.hidden) {
      const image = (key) =>
        window.washImage?.(key) ?? 'assets/views/' + key + '.webp'
      const key = orbit ? 'all' : k
      $('#render').src = image(key)
      $('#soft').src = image(key + '-soft')
    }
    if (!orbit) return
    if (!scene) load()
    else $('#hint').textContent = '拖动旋转 · 滚轮缩放'
  }
  for (const b of document.querySelectorAll('[data-view]'))
    b.onclick = () => select(b.dataset.view)
  select('all')
  $('#tags').onclick = () => {
    tags = !tags
    $('#tags').classList.toggle('on', tags)
  }
  function focus(on) {
    document.body.classList.toggle('focus', on)
    $('#expand span').textContent = on ? '显示面板' : '纯净视图'
    $('#expand').title = on ? '显示面板' : '隐藏面板'
    $('#expand').setAttribute('aria-label', $('#expand').title)
    dirty = true
  }
  const small = matchMedia('(max-width: 1010px), (max-height: 560px)')
  function controls(on) {
    document.body.classList.toggle('collapsed', !on)
    $('#showPanel').setAttribute('aria-expanded', String(on))
    dirty = true
  }
  controls(!small.matches)
  small.addEventListener('change', () => controls(!small.matches))
  $('#showPanel').onclick = () => controls(true)
  $('#hidePanel').onclick = () => controls(false)
  $('#expand').onclick = () => focus(!document.body.classList.contains('focus'))
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
      focus(false)
      if (small.matches) controls(false)
    }
  })
  $('#fullscreen').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      focus(true)
      const message = $('#toast')
      message.textContent = '当前浏览器限制全屏，已切换至纯净视图'
      message.hidden = false
      setTimeout(() => {
        message.hidden = true
      }, 3000)
    }
  }
  document.addEventListener('fullscreenchange', () => {
    const title = document.fullscreenElement ? '退出全屏' : '全屏展示'
    $('#fullscreen').title = title
    $('#fullscreen').setAttribute('aria-label', title)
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
  function particle(p, r, color) {
    const [x, y] = xy(p)
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, r, 0, 2 * Math.PI)
    ctx.fill()
  }
  function pretreatment(t, active, step, stale) {
    const detail = view === 'plant' || view === 'pit',
      scale = detail ? Math.max(0.72, Math.min(w / 930, h / 460)) : 0.64
    const phase = active ? (t / 6) % 1 : 0
    const lift = Math.min(
      1,
      Math.max(0, (phase - 0.68) * 12),
      Math.max(0, (1 - phase) * 12),
    )
    const travel = Math.min(1, phase / 0.68, Math.max(0, (0.94 - phase) / 0.18))
    const scraper = 8.71 + 2.88 * travel
    const height = 2.025 + 0.29 * lift
    if (active) {
      for (let i = 0; i < 36; i++) {
        const f = (i * 0.38197 + t * 0.33) % 1
        const cross = (i * 0.754877666) % 1
        // The tank baffles slow the incoming stream; the pump draws from the far end.
        particle(
          [
            0.72 + f * 1.65,
            -1.17 + 0.69 * Math.sin(f * 7 + cross * 3),
            pit.level - 0.17 - 1.05 * cross,
          ],
          1.9 * scale,
          '#8af7ff',
        )
        const a = 2.8 * t + i * 2.4
        particle(
          [
            4.09 + 0.74 * Math.cos(a),
            -1.1 + 0.81 * Math.sin(a),
            0.73 + cross * 0.93,
          ],
          (1 + f * 2.7) * scale,
          '#ffe08d',
        )
        particle(
          [6.8 + (cross - 0.5) * (2.17 - 1.96 * f), -2.32, 1.93 - f * 1.42],
          2.45 * scale,
          '#ffbf53',
        )
        const px = 8.75 + cross * 2.4,
          py = -2.12 + 0.42 * Math.cos(i)
        particle([px, py, 0.56 + 1.13 * f], 1.81 * scale, '#edffff')
        if (i % 3 === 0)
          particle([px, py, 0.626 + 1.13 * f], 2.41 * scale, '#ec9d42')
        if (phase < 0.82) {
          const sx = Math.max(phase >= 0.68 ? 11.76 : scraper + 0.07, px)
          particle(
            [
              sx,
              -2.12 + 2.17 * ((i * 0.41421356) % 1),
              1.76 +
                Math.max(0, sx - 11.14) * 0.83 -
                Math.max(0, phase - 0.68) * 4,
            ],
            2.65 * scale,
            '#b97430',
          )
        }
      }
      for (const x of [3.4, 4.7])
        particle(
          [x, -0.83, 1.61 - ((t * 1.4) % 1) * 0.74],
          2 * scale,
          '#ffdb3c',
        )
      const dx = 0.81 * Math.cos(3 * t),
        dy = 0.81 * Math.sin(3 * t)
      line(
        [
          [4.09 - dx, -1.02 - dy, 0.77],
          [4.09 + dx, -1.02 + dy, 0.77],
        ],
        '#ffbe3a',
        3 * scale,
      )
    }
    if (view === 'pit') {
      const [x, y] = xy(pit.pump)
      const cx = Math.min(crop.x + crop.iw - 52, x + crop.iw * 0.23)
      const cy = Math.min(crop.y + crop.ih - 19, y + crop.ih * 0.097)
      ctx.strokeStyle = '#2a7698'
      ctx.lineWidth = 1.4
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(cx - 46, cy)
      ctx.stroke()
      particle(pit.pump, 3, '#9efaff')
      ctx.beginPath()
      ctx.roundRect(cx - 46, cy - 12, 92, 24, 5)
      ctx.fillStyle = active ? '#007d78' : '#214765'
      ctx.fill()
      ctx.fillStyle = '#fff'
      ctx.font = '600 12px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(
        'P0 · ' + (stale ? '数据失效' : active ? '提升中' : '待机'),
        cx,
        cy + 4,
      )
      return
    }
    const blade = [
      [scraper, -2.31, height],
      [scraper, 0.27, height],
    ]
    line(blade, '#123f69', 9 * scale)
    line(blade, '#4eafff', 5 * scale)
    line(
      blade.map(([x, y, z]) => [x + 0.045, y, z - 0.16]),
      '#ffbb32',
      3 * scale,
    )
    if (detail) {
      const labels = [
        [1.3, '格栅调节', 1],
        [4.09, '加药搅拌', 2],
        [6.8, '斜板沉淀', 2],
        [10.27, '气浮刮渣', 3],
      ]
      for (const [x, title, index] of labels) {
        const [cx, cy] = xy([x, -2.52, index === 1 ? pit.bottom - 0.04 : 0.05]),
          cy2 = Math.min(h - 13, cy + 12)
        ctx.fillStyle = index === step ? '#0069ca' : '#153959e6'
        ctx.beginPath()
        ctx.roundRect(cx - 31, cy2 - 10, 62, 20, 5)
        ctx.fill()
        ctx.fillStyle = '#fff'
        ctx.font = '600 12px sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(title, cx, cy2 + 4)
      }
    }
  }
  function paint(d, v, q, t, selected, stale, step) {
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
    ctx.save()
    if (crop) {
      ctx.beginPath()
      ctx.rect(crop.x, crop.y, crop.iw, crop.ih)
      ctx.clip()
    }
    if (view !== 'bay' && view !== 'film')
      pretreatment(t, !stale && q.feed > 0, step, stale)
    if (view !== 'bay' && view !== 'pit') {
      const level = 0.29 + d.feedLevel * 0.0111
      line(
        [
          [9.2, 2.49, 0.29],
          [11.18, 2.49, 0.29],
          [11.18, 2.49, level],
          [9.2, 2.49, level],
        ],
        '#087fee',
        1,
        0.19,
        true,
      )
      line(
        [
          [9.2, 2.49, level],
          [11.18, 2.49, level],
        ],
        '#6ef9ff',
        2,
        0.94,
      )
      line(
        [
          [4.86, 2.61, 0.26],
          [4.86, 2.61, 2.32],
        ],
        '#104069',
        6,
        0.64,
      )
      line(
        [
          [4.86, 2.61, 0.26],
          [4.86, 2.61, 0.26 + d.cleanLevel * 0.0206],
        ],
        '#28f2d3',
        4,
      )
      for (let i = 0; i < 4; i++) {
        const low = 0.46 + i * 0.16
        line(
          [
            [9.84, 3.21, low],
            [10.54, 3.21, low],
            [10.54, 3.21, low + 0.14],
            [9.84, 3.21, low + 0.14],
          ],
          '#b57528',
          1,
          d.fouling * 0.0048,
          true,
        )
      }
      if (q.air && !stale && d.feedLevel > 3)
        for (let i = 0; i < Math.min(108, q.air * 2); i++) {
          particle(
            [
              10.19 + 0.65 * Math.sin(i * 72.48) + 0.02 * Math.cos(t * 4 + i),
              3.12,
              0.33 + (level - 0.33) * ((t * 0.48 + i * 0.1777) % 1),
            ],
            view === 'film' ? 1.87 : 1,
            '#d9faffbc',
          )
        }
    }

    if (!stale) {
      const flows = {
        feed: q.feed,
        lift: q.feed,
        mix: q.feed,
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
        if (view === 'pit' && !['feed', 'lift', 'mix'].includes(k)) continue
        const f = flows[k]
        if (!f) continue
        if (
          view === 'film' &&
          ['feed', 'lift', 'mix', 'separate', 'uv', 'spray'].includes(k)
        )
          continue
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
        line(ps, c, view === 'film' || view === 'pit' ? 5 : 3.3, 0.86)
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
              for (
                let k = 0;
                k < (view === 'orbit' && software ? 4 : 10);
                k++
              ) {
                const a =
                    (t * (1.2 + q.spray * 0.19) + k * 0.121 + j * 0.442) % 1,
                  b = a + 0.13
                const spot = (u) => [
                  (x + i * (2.03 - u * 0.92)) * 0.76 - 6.1,
                  (-0.32 + Math.sin(k * 22.5 + j) * u * 0.36) * 0.76 - 0.8,
                  (z -
                    u * 0.19 -
                    u * u * (0.12 + 0.22 * Math.cos(k * 14.1)) -
                    3.18) *
                    0.76 +
                    0.15,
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
    valves.forEach(([key, name, id], i) => {
      const [x, y] = xy(anchors[key]),
        button = spots[i],
        sel = key === selected
      if (
        view === 'pit' ||
        (crop &&
          (x < crop.x ||
            x > crop.x + crop.iw ||
            y < crop.y ||
            y > crop.y + crop.ih))
      ) {
        button.hidden = true
        return
      }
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
    ctx.restore()
  }
  return { select, paint }
}
