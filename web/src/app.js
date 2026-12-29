import { init, tick, read, ease, clamp, toggle, next, steps, chapter, chapters } from './sim.js'
import { setup } from './scene.js'
const $ = (q) => document.querySelector(q),
  all = (q) => Array.from(document.querySelectorAll(q))
const paths = {
  help: 'M12 17h.01 M9 9a3 3 0 1 1 5 2l-2 2v.5 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  full: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  close: 'M5 5l14 14M5 19 19 5',
  tag: 'M3 3h9l10 10-9 9L3 12zM8 8h.01',
  plus: 'M4 12h16M12 4v16',
  minus: 'M4 12h16',
  focus: 'M3 9V4h5m8 0h5v5m0 6v5h-5M8 20H3v-5M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  cube: 'M12 2 2.8 7v10l9.2 5 9.2-5V7L12 2zM3 7l9 5 9-5m-9 5v10',
  top: 'M3 3h18v18H3zM12 3v18M3 12h18',
  cut: 'M3 4v15h18V4M3 9h18M7 12v4m5-4v4m5-4v4',
  crane: 'M2 4h20M5 4v16M19 4v16M9 4v4h6V4m-3 4v5a3 3 0 1 0 3 3',
  sliders: 'M3 6h3m4 0h11M3 12h11m4 0h3M3 18h4m4 0h10M6 4h4v4H6zm8 6h4v4h-4zM7 16h4v4H7z',
  pulse: 'M2 12h5l3-9 4 18 3-9h5',
  reset: 'M3 10a9 9 0 1 1 2 8M3 4v6h6',
  play: 'M6 4v16l13-8z',
  pause: 'M6 5h3v14H6zM15 5h3v14h-3z',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  check: 'M4 12l5 5L20 6',
  water: 'M12 2S4 11 4 14a8 8 0 0 0 16 0c0-3-8-12-8-12zM8 14q0 4 4 4',
  hook: 'M12 2v10a5 5 0 1 0 5 5M9 2h6M9 6h6',
}
const icon = (n, d = 18) =>
  '<svg viewBox="0 0 24 24" width="' +
  d +
  '" height="' +
  d +
  '" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="' +
  (['play', 'pause'].includes(n) ? 'currentColor' : 'none') +
  '" aria-hidden="true"><path d="' +
  paths[n] +
  '"/></svg>'
all('[data-icon]').forEach((o) => o.insertAdjacentHTML('afterbegin', icon(o.dataset.icon)))
const s = init()
let world,
  identity = '',
  prior = -1,
  clock = 0,
  then = 0
function jump(k) {
  Object.assign(s, init(k), { speed: s.speed })
  world?.preset(k === 9 ? 3 : 0)
  refresh()
}
function action(n) {
  if (s.run) {
    s.paused = s.auto || n
    s.run = s.auto = false
    return
  }
  if (s.low) {
    s.makeup = true
    s.level = 1.92
    s.low = false
  }
  if (s.k === 7 && s.level >= 1.92) {
    next(s)
    if (!n) return
  }
  if (s.k === 7) s.drain = false
  toggle(s, n)
}
function range(id, label, min, max, step, unit) {
  return (
    '<label class="slider"><span>' +
    label +
    '<b id="val' +
    id +
    '"></b></span><input aria-label="' +
    label +
    '" id="' +
    id +
    '" type="range" min="' +
    min +
    '" max="' +
    max +
    '" step="' +
    step +
    '" data-unit="' +
    unit +
    '"></label>'
  )
}
function part(name, sub, status = '', type = 'cube') {
  return (
    '<div class="part">' +
    icon(type, 29) +
    '<div>' +
    name +
    '<small>' +
    sub +
    '</small></div><b>' +
    status +
    '</b></div>'
  )
}
function button(id, text, on = false) {
  return '<button id="' + id + '" class="' + (on ? 'on' : '') + '">' + text + '</button>'
}
function click(id, fn) {
  const el = $('#' + id)
  if (el)
    el.onclick = () => {
      fn()
      refresh()
    }
}
function refresh() {
  const { k, t, run, auto, low } = s,
    ch = chapter(k),
    start = chapters[ch],
    end = chapters[ch + 1] ?? 15
  const r = read(s),
    sub = k === 1 ? s.hooks.map((v) => +(v === 1)).join('') : ''
  const key = [
    k,
    run,
    auto,
    s.paused,
    low,
    s.drain,
    s.level >= 1.92,
    s.air,
    s.makeup,
    r.draining,
    r.spray,
    r.filling,
    sub,
  ].join(',')
  if (identity !== key) {
    if (world && prior !== k && !auto) {
      if (k === 1) world.preset(2)
      if (k === 2 && world.view === 2) world.preset(0)
      if (k === 5 && world.view === 0) world.preset(3)
      if (k === 6 && world.view === 3) world.preset(0)
      if (k === 10) world.preset(3)
      if (k === 7 && world.view === 2) world.preset(0)
    }
    if (prior !== k && auto && world) {
      if (k === 1) world.preset(2)
      if ([2, 6, 7, 8, 13, 15].includes(k)) world.preset(0)
      if ([5, 10].includes(k)) world.preset(3)
    }
    prior = k
    identity = key
    $('#mode').textContent = auto
      ? '自动演示中'
      : s.paused
        ? '演示已暂停'
        : run
          ? '手动运行'
          : '手动操作'
    $('#title').textContent = steps[k][0]
    $('#count').textContent = String(Math.min(k + 1, 15)).padStart(2, '0') + ' / 15'
    $('#hint').textContent = low
      ? '演示水位过低，抽吸已停止。点击下方按钮补水并恢复。'
      : k === 7 && s.level >= 1.92
        ? '注水完成，已关闭进水阀。现在可以进入抽吸过滤。'
        : steps[k][1]
    $('#steps').innerHTML = steps
      .slice(start, end)
      .map((_, i) => '<i><u style="width:' + (start + i < k ? 100 : 0) + '%"></u></i>')
      .join('')
    $('#nav').innerHTML = ['膜塔安装', '膜池注水', '抽吸过滤', '膜清洗']
      .map(
        (n, i) =>
          '<button class="' +
          (i === ch ? 'active' : i < ch ? 'done' : '') +
          '" data-jump="' +
          chapters[i] +
          '"><b>' +
          (i < ch ? icon('check', 16) : '0' + (i + 1)) +
          '</b>' +
          n +
          '</button>',
      )
      .join('<i></i>')
    all('[data-jump]').forEach((b) => (b.onclick = () => jump(+b.dataset.jump)))
    $('#play').innerHTML = run
      ? icon('pause', 15) + '暂停演示'
      : icon('play', 15) + (k === 15 ? '重新演示' : s.paused ? '继续演示' : '自动演示')
    const btn = $('#primary')
    btn.className = run ? 'running' : ''
    btn.innerHTML = run
      ? icon('pause', 15) +
        (auto
          ? '暂停演示'
          : k === 8
            ? '停止抽吸'
            : k === 7
              ? s.drain
                ? '停止排水'
                : '关闭进水'
              : '暂停当前动作')
      : (low
          ? '补水并恢复'
          : k === 7 && s.level >= 1.92
            ? '进入抽吸过滤'
            : k === 7 && s.drain
              ? '开启进水'
              : k === 1 && s.hooks.every((v) => v === 1)
                ? '确认挂接'
                : steps[k][2]) + icon('arrow')
    let body = '',
      aux = ''
    if (k === 0) {
      body = part('A21 号工位', '定位挡块与底脚螺栓', run ? '安装中' : '待安装')
      aux = button('base', '查看池底支架')
    }
    if (k === 1)
      body =
        '<div class="hooks">' +
        s.hooks
          .map(
            (h, i) =>
              '<button data-hook="' +
              i +
              '" class="hook ' +
              (h === 1 ? 'on' : '') +
              '" ' +
              (run ? 'disabled' : '') +
              '>' +
              icon(h === 1 ? 'check' : 'hook', 16) +
              ['左前', '右前', '左后', '右后'][i] +
              (h === 1 ? '已挂' : '挂接') +
              '</button>',
          )
          .join('') +
        '</div>'
    if (k === 2 || k === 4)
      body = range('vertical', k === 2 ? '起升行程' : '下放行程', 0, 100, 1, '%')
    if (k === 3)
      body =
        range('x', '小车横移 X · 目标 −0.49', -1.65, 0.95, 0.01, ' m') +
        range('y', '桥架纵移 Y · 目标 −0.48', -2.35, 0.52, 0.01, ' m')
    if (k === 5) {
      body = part('吊具回收', '脱钩后卷扬机收绳', '', 'hook')
      if (!run && s.t < 0.37) aux = button('release', '锁定并单根脱钩')
    }
    if (k === 6) body = part('双侧产水支管', '膜塔集水口 → 产水总管', '', 'cut')
    if (k === 7) {
      body = range('rate', '进水阀开度', 20, 100, 5, '%')
      aux = button('drain', s.drain && run ? '停止排水' : '开启排水', s.drain && run)
    }
    if (k === 8 || k === 14) {
      body = range('pressure', '抽吸负压设定', 10, 45, 1, ' kPa')
      aux =
        button('air', '曝气' + (s.air ? '开' : '关'), s.air) +
        button('makeup', '补水' + (s.makeup ? '开' : '关'), s.makeup)
      if (k === 8) aux += button('wash', '进入清洗')
    }
    if (k === 9) body = part('产水回路', '切换至清洗状态', '', 'sliders')
    if (k >= 10 && k <= 12) body = range('intensity', '清洗强度', 30, 100, 5, '%')
    if (k === 13) body = part('水体置换', '排污 → 重新注水', '', 'water')
    if (k === 15) {
      body = part(
        '模拟产水流量对比',
        s.before.toFixed(1) + ' → ' + (s.pressure * 0.56 * (1 - s.dirt)).toFixed(1) + ' m³/h',
        '完成',
        'pulse',
      )
      aux = button('again', '继续过滤')
    }
    $('#actions').innerHTML = body
    $('#secondary').innerHTML = aux
    click('again', () => {
      s.k = 8
      s.t = s.elapsed = 0
      toggle(s)
    })
    click('base', () => world.preset(3))
    click('release', () => {
      s.t = 0.14
      const i = s.hooks.findIndex((v) => v > 0)
      if (i >= 0) s.hooks[i] = 0
      if (s.hooks.every((v) => !v)) s.t = 0.37
      identity = ''
    })
    click('air', () => (s.air = !s.air))
    click('makeup', () => (s.makeup = !s.makeup))
    click('drain', () => {
      if (s.drain && run) {
        s.run = s.drain = false
        return
      }
      if (s.level > 0) {
        s.paused = false
        s.run = true
        s.auto = false
        s.drain = true
      }
    })
    click('wash', () => {
      s.auto = false
      next(s)
    })
    all('[data-hook]').forEach(
      (b) =>
        (b.onclick = () => {
          const i = +b.dataset.hook
          s.hooks[i] = +(s.hooks[i] !== 1)
          s.t = s.hooks.filter((v) => v === 1).length / 4
          if (s.t === 1) next(s)
          refresh()
        }),
    )
    all('input').forEach((o) => {
      o.disabled = run && k < 7
      o.oninput = () => {
        const v = +o.value
        if (o.id === 'vertical') {
          s.t = v / 100
          s.z = k === 2 ? 0.16 + 0.82 * ease(s.t) : 0.98 - 2.778 * ease(s.t)
        } else s[o.id] = v
        if (k === 3) {
          if (Math.abs(s.x + 0.49) < 0.045) s.x = -0.49
          if (Math.abs(s.y + 0.48) < 0.045) s.y = -0.48
          s.t = clamp(1 - Math.hypot(s.x + 0.49, s.y + 0.48) / 1.83)
        }
        refresh()
      }
      o.onchange = () => {
        if (k < 7 && s.t >= 0.9999) {
          next(s)
          refresh()
        }
      }
    })
    $('#metricsTitle').textContent = k < 7 ? '吊装监测' : '运行监测'
    $('#stats').innerHTML = (
      k < 7
        ? ['膜塔底标高', '已挂钢索', '横向偏差', '纵向偏差']
        : ['池内水深', '产水侧表压', '产水流量', '累计产水']
    )
      .map((n) => '<div><small>' + n + '</small><b></b><em></em></div>')
      .join('')
    $('#legend').innerHTML = r.reverse
      ? '<i class="orange"></i>反向冲洗'
      : r.draining
        ? '<i class="orange"></i>排污方向'
        : r.filtering
          ? '<i></i>产水方向'
          : r.air
            ? '<i></i>曝气擦洗'
            : r.filling
              ? '<i></i>进水中'
              : ''
  }
  const bar = all('#steps u')[k - start]
  if (bar) bar.style.width = 10 + 90 * t + '%'
  for (const o of all('input')) {
    const v = o.id === 'vertical' ? Math.round(t * 100) : s[o.id]
    if (+o.value !== v) o.value = v
    $('#val' + o.id).textContent =
      (o.id === 'x' || o.id === 'y' ? v.toFixed(2) : v) + o.dataset.unit
  }
  const values =
    k < 7
      ? [
          [s.z.toFixed(2), 'm'],
          [s.hooks.filter((v) => v === 1).length, '/ 4'],
          [Math.abs(s.x + 0.49).toFixed(2), 'm'],
          [Math.abs(s.y + 0.48).toFixed(2), 'm'],
        ]
      : [
          [s.level.toFixed(2), 'm'],
          [r.reverse ? (s.intensity * 0.2).toFixed(1) : (-r.pressure).toFixed(1), 'kPa'],
          [r.flow.toFixed(1), 'm³/h'],
          [s.volume.toFixed(2), 'm³'],
        ]
  all('#stats b').forEach((b, i) => {
    b.textContent = values[i][0]
    b.nextElementSibling.textContent = values[i][1]
  })
}
click('help', () => {
  if (s.run) {
    s.paused = true
    s.run = s.auto = false
  }
  $('dialog').showModal()
})
click('close', () => $('dialog').close())
click('full', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    $('#stage').classList.toggle('expanded')
  }
})
click('reset', () => jump(0))
click('play', () => {
  if (!s.run && s.k === 0) world?.preset(3)
  action(true)
})
click('primary', () => {
  if (!s.run && s.k === 0) world?.preset(3)
  if (s.k === 15 && !s.run) action(true)
  else action(false)
})
click('speed', () => {
  s.speed = s.speed === 4 ? 0.5 : s.speed * 2
  $('#speed').textContent = s.speed + '×'
})
click('home', () => world.preset(0))
click('plus', () => world.scale(0.85))
click('minus', () => world.scale(1.18))
click('tags', () => $('#tags').classList.toggle('selected', world.tags()))
all('[data-view]').forEach((b) => (b.onclick = () => world.preset(+b.dataset.view)))
refresh()
function loop(now) {
  const dt = Math.min(0.15, (now - then) / 1000)
  then = now
  const was = s.run
  tick(s, dt)
  if (was) refresh()
  if (!s.paused) clock += dt * (s.run ? s.speed : 0.53)
  world.frame(dt, clock)
  requestAnimationFrame(loop)
}
try {
  world = await setup($('#hall'), s)
  world.frame(0.1, 0)
  $('#loader').remove()
  requestAnimationFrame(loop)
} catch (error) {
  console.error(error)
  $('#loader').textContent =
    '三维场景加载失败。请使用支持 WebGL 2 的新版浏览器并开启硬件加速。' + error.message
}
