import {
  capacity,
  init,
  start,
  stop,
  pause,
  advance,
  read,
  tick,
  gotoStage,
  steps,
  chapter,
  chapters,
  titles,
  faults,
  names,
  clamp,
  repair,
  position,
  targetX,
} from './sim.js'
import { install } from './monitor.js'
import { setup } from './scene.js'
const $ = (q) => document.querySelector(q),
  all = (q) => Array.from(document.querySelectorAll(q))
let dashboard
const paths = {
  edit: 'm4 16-1 5 5-1L21 7l-4-4L4 16Zm10-10 4 4M12 21h9',
  alert: 'M12 3 2 20h20L12 3zm0 6v5m0 3h.01',
  pump: 'M3 6h6v6H3zM6 12v7h12v-4m-4 0V8h7v7zM4 3h4m7 2h5',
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

const s = init(),
  history = []
let world,
  key = '',
  lastK = -1,
  previous = 0,
  prevSample = -1,
  dirty = true,
  renderTime = 0,
  dragUntil = 0,
  lastUI = 0
const views = [
  '全景',
  '双列俯视',
  '组件细节',
  '膜芯剖面',
  '吊装工位',
  '反洗泵组',
  '供水系统',
  '桥式行车',
]
const sceneNames = [
  '柱式膜组 · X200',
  '双列布置',
  'JMtech-SICZ-X200',
  '膜芯剖面 · 示意',
  '吊装工位 · 04',
  '反洗泵 · B-01',
  '原水泵 · P-01',
  '行车与吊具',
]
const plan = [0, 4, 7, 4, 2, 6, 0, 0, 5, 3, 0, 0, 0, 0, 0, 0, 0]
function focus(id) {
  dashboard?.view(id)
  world?.preset(id)
  $('#loc').textContent = sceneNames[id]
  dirty = true
  dragUntil = performance.now() + 1400
}
function load(k) {
  Object.assign(s, init(k), { speed: s.speed })
  history.length = 0
  prevSample = -1
  key = ''
  lastK = -1
  refresh()
}
const repairText = () =>
  ({
    原水不足: '转入补水',
    回流受阻: '解除阻塞并复位',
    膜面污染: '转入反洗',
    产水罐已满: '模拟外送并复位',
    产水罐低液位: '补足反洗水',
  })[s.alarm]
function act(auto) {
  if (s.alarm) {
    repair(s)
    return
  }
  if (s.run) {
    if (!auto && !s.auto && s.k === 7) {
      stop(s)
      s.t = 0
      s.elapsed = 0
    } else pause(s)
    return
  }
  if (s.paused && s.k === 5 && s.drain && !auto) {
    start(s, false)
    return
  }
  if (s.k === 15) {
    load(0)
    auto = true
  }
  if (!auto && s.k === 5 && s.drain) s.drain = false
  if (auto && s.k === 16) auto = false
  start(s, auto)
}
function hookControls() {
  return (
    '<div class="hooks">' +
    names
      .map(
        (name, i) =>
          '<button class="hook ' +
          (s.slings[i] === 1 ? 'on' : '') +
          '" id="sling' +
          i +
          '" ' +
          (s.run ? 'disabled' : '') +
          '>' +
          icon(s.slings[i] === 1 ? 'check' : 'hook', 16) +
          name +
          ' · ' +
          (s.slings[i] === 1 ? '已挂' : '挂接') +
          '</button>',
      )
      .join('') +
    '</div>'
  )
}
function readouts(r) {
  const k = s.k,
    p = position(s)
  if (k < 5)
    return [
      ['起升行程', (p.z * 1000).toFixed(0), 'mm'],
      ['吊索挂接', s.slings.filter((v) => v === 1).length, '/ 2'],
      ['横向偏差', Math.round(Math.abs(p.x - targetX) * 1000), 'mm'],
      ['纵向偏差', Math.round(Math.abs(p.y) * 1000), 'mm'],
    ]
  if (k < 7)
    return [
      ['原水液位', Math.round(s.feed * 100), '%'],
      ['产水液位', Math.round(s.clean * 100), '%'],
      ['进水压力', r.pin.toFixed(1), 'kPa'],
      ['泵频率', r.prime ? s.hz : 0, 'Hz'],
    ]
  if (k >= 8 && k <= 13)
    return [
      ['原水液位', Math.round(s.feed * 100), '%'],
      ['产水液位', Math.round(s.clean * 100), '%'],
      [
        k === 12 ? '循环流量' : '反洗流量',
        (r.cip ? s.strength * 0.28 : r.backQ).toFixed(1),
        'm³/h',
      ],
      ['反洗用水', s.loss.toFixed(2), 'm³'],
      ['模拟污染程度', Math.round(s.strain * 100), '%'],
      ['累计产水', s.total.toFixed(2), 'm³'],
    ]
  return [
    ['跨膜压差', r.tmp.toFixed(1), 'kPa'],
    ['产水流量', r.q.toFixed(1), 'm³/h'],
    ['进出口压差', r.diff.toFixed(1), 'kPa'],
    ['膜通量', r.flux.toFixed(0), 'LMH'],
    ['原水液位', Math.round(s.feed * 100), '%'],
    ['累计产水', s.total.toFixed(2), 'm³'],
  ]
}
const dataBlock = (name, val, unit) =>
  '<div><small>' + name + '</small><b>' + val + '</b><em>' + unit + '</em></div>'
const jump = (k) => {
  gotoStage(s, k)
  key = ''
  refresh()
}
function refresh() {
  dirty = true
  if (dashboard?.active) return
  const { k, t, auto, paused, run, alarm } = s,
    c = chapter(k),
    r = read(s)
  const menuKey = [
    k,
    auto,
    paused,
    run,
    alarm,
    s.fault,
    s.drain,
    s.makeup,
    k === 0 ? s.slings.map((x) => +(x === 1)).join('') : '',
  ].join('/')
  if (k !== lastK) {
    focus(plan[k])
    lastK = k
    $('aside').scrollTop = 0
  }
  if (menuKey !== key) {
    key = menuKey
    const alert = !!alarm
    const stage = steps[k]
    const status = alert
      ? '保护停机'
      : paused
        ? '已暂停'
        : auto
          ? '自动演示'
          : run
            ? '运行中'
            : '手动操作'
    $('#mode').textContent = status
    $('#mode').classList.toggle('warning', alert)
    $('#title').textContent = alarm || stage[0]
    $('#count').textContent =
      k === 16 ? '独立场景' : k === 15 ? '15 / 15' : String(k + 1).padStart(2, '0') + ' / 15'
    $('#hint').textContent = alert
      ? faults.find((f) => f[0] === alarm)?.[1] ||
        '储罐达到模拟保护液位，泵已停止。请恢复液位后继续。'
      : stage[1]
    $('#steps').innerHTML = Array.from(
      { length: k === 16 ? 1 : Math.min(chapters[c + 1], 15) - chapters[c] },
      (_, i) => '<i><u style="width:' + (i + chapters[c] < k ? 100 : 0) + '%"></u></i>',
    ).join('')
    $('#nav').innerHTML = titles
      .slice(0, 5)
      .map(
        (title, i) =>
          '<button data-ch="' +
          i +
          '" class="' +
          (c === i ? 'active' : i < c && c !== 5 ? 'done' : '') +
          '"><b>' +
          (i < c && c !== 5 ? icon('check', 16) : '0' + (i + 1)) +
          '</b>' +
          title +
          '</button>',
      )
      .join('<i></i>')
    all('[data-ch]').forEach((o) => (o.onclick = () => load(chapters[+o.dataset.ch])))
    $('#fault').classList.toggle('warning', k === 16)
    $('#play').innerHTML =
      icon(run ? 'pause' : 'play', 15) +
      (run
        ? '暂停演示'
        : alert
          ? '处理异常'
          : k === 15
            ? '重新演示'
            : k === 16
              ? '故障演练'
              : s.paused
                ? '继续演示'
                : '自动演示')
    let content = '',
      aux = '',
      label = stage[2]
    if (k === 0) {
      content = hookControls()
      aux = button('rig', '查看吊装工位')
    }
    if (k === 1 || k === 3)
      content = range('travel', k === 1 ? '起升行程' : '下放行程', 0, 100, 1, '%')
    if (k === 2) {
      content =
        range('dx', '小车横移 · 目标 −177', -1250, 350, 1, ' mm') +
        range('dy', '桥架纵移 · 目标 0', -2380, 0, 1, ' mm')
      aux = button('rig', '跟随膜柱') + button('bridge', '查看行车')
    }
    if (k === 4) {
      content = part('M01-04', '抱箍、连接头与产水支管', 'X200', 'cube')
    }
    if (k === 5) {
      content = range('inlet', '进水阀开度', 20, 100, 5, '%')
      aux =
        button('drain', s.drain ? '关闭排水' : '排空原水罐', s.drain && run) +
        button('in', '查看原水罐')
    }
    if (k === 6 || k === 7 || k === 14) {
      content = range('hz', '进水泵频率', 32, 50, 1, ' Hz')
      if (k === 7) {
        aux =
          button('makeup', '补水' + (s.makeup ? '开' : '关'), s.makeup) +
          button('wash', '转反洗') +
          button('cip', '转化学清洗')
      }
    }
    if (k === 8) {
      content = range('travel', '阀组切换行程', 0, 100, 1, '%')
      aux = button('pump', '查看反洗泵')
    }
    if (k === 9) {
      content = range('back', '反洗泵输出', 35, 100, 5, '%')
      aux = button('pump', '查看反洗泵') + button('core', '查看膜芯')
    }
    if (k === 10) {
      content = part('冲洗排放', '松脱颗粒随水排出', '', 'water')
      aux = button('restore', '结束反洗并试产')
    }
    if (k === 11) content = part('CIP 移动清洗单元', '独立循环，产水支路隔离', '', 'pump')
    if (k === 12) {
      content = range('strength', '演示清洗强度', 30, 100, 5, '%')
      aux = button('core', '查看膜芯')
    }
    if (k === 13) content = part('排液与清水置换', '模拟排出残液，再进行漂洗', '', 'water')
    if (k === 15) {
      const flow = (d) => capacity(s.hz, d).q.toFixed(1)
      content = part(
        '清洗前后 · 同频率',
        '清洗前 ' + flow(s.before) + ' / 清洗后 ' + flow(s.strain) + ' m³/h',
        '',
        'pulse',
      )
      aux = button('resume', '继续过滤') + button('drill', '故障演练')
    }
    if (k === 16) {
      content =
        '<div class="cases">' +
        faults
          .map(
            ([title], i) =>
              '<button data-case="' +
              i +
              '" class="' +
              (s.fault === i ? 'on' : '') +
              '">' +
              title +
              '</button>',
          )
          .join('') +
        '</div>'
      aux = button('normal', '返回正常过滤')
    }
    if (alarm) {
      label = repairText()
      if (k !== 16) {
        content = part('保护动作已触发', '解除原因后再启动泵组', '', 'alert')
        aux = ''
      }
    } else if (run)
      label = auto
        ? '暂停当前演示'
        : k === 7
          ? '停止过滤'
          : k === 5
            ? s.drain
              ? '停止排水'
              : '关闭进水阀'
            : '暂停当前动作'
    else if (paused) label = s.drain ? '继续排水' : '继续本步'
    $('#actions').innerHTML = content
    $('#secondary').innerHTML = aux
    $('#primary').innerHTML = icon(alarm ? 'reset' : run ? 'pause' : 'play', 15) + label
    $('#primary').className = alert ? 'alert' : run ? 'running' : ''
    $('#metricsTitle').textContent = alert ? '停机前读数' : k < 5 ? '吊装监测' : '运行监测'
    $('#trend').hidden = ![7, 14, 15, 16].includes(k)
    const aim = (id, n) => click(id, () => focus(n))
    aim('rig', 4)
    aim('bridge', 7)
    aim('in', 6)
    aim('pump', 5)
    aim('core', 3)
    for (const i of [0, 1])
      click('sling' + i, () => {
        s.slings[i] = +(s.slings[i] !== 1)
        s.t = s.slings.filter((v) => v === 1).length / 2
        if (s.t === 1) {
          s.auto = false
          advance(s)
        }
      })
    click('makeup', () => (s.makeup = !s.makeup))
    click('drain', () => {
      if (s.drain) {
        stop(s)
        s.drain = false
      } else if (s.feed > 0) {
        s.drain = true
        start(s)
      }
    })
    click('wash', () => jump(8))
    click('cip', () => jump(11))
    click('restore', () => jump(14))
    click('resume', () => jump(7))
    click('normal', () => load(7))
    click('drill', () => load(16))
    all('[data-case]').forEach(
      (el) =>
        (el.onclick = () => {
          const i = +el.dataset.case
          load(16)
          s.fault = i
          focus(i === 0 ? 3 : i === 1 ? 2 : 6)
          refresh()
        }),
    )
    all('#actions input').forEach((el) => {
      el.disabled = (k < 5 || k === 8) && run
      el.oninput = () => {
        let v = Number(el.value)
        if (el.id === 'travel') s.t = v / 100
        else if (el.id === 'dx' || el.id === 'dy') {
          if (el.id === 'dx') s.x = Math.abs(v + 177) <= 25 ? targetX : v / 1000
          if (el.id === 'dy') s.y = Math.abs(v) < 28 ? 0 : v / 1000
          s.t = clamp(1 - Math.hypot(s.x - targetX, s.y) / 2.42)
        } else s[el.id] = v
        refresh()
      }
      el.onchange = () => {
        if ((k < 5 || k === 8) && s.t >= 0.99999) {
          s.auto = false
          advance(s)
          refresh()
        }
      }
    })
  }
  const bar = all('#steps u')[k - chapters[c]]
  if (bar) bar.style.width = 8 + 92 * t + '%'
  for (const el of all('#actions input')) {
    const value =
      el.id === 'travel'
        ? Math.round(t * 100)
        : el.id === 'dx'
          ? Math.round(s.x * 1000)
          : el.id === 'dy'
            ? Math.round(s.y * 1000)
            : s[el.id]
    if (+el.value !== value) el.value = value
    $('#val' + el.id).textContent = value + el.dataset.unit
  }
  const measurements = readouts(alarm && s.lastTrip ? s.lastTrip : r)
  $('#stats').innerHTML = measurements.map((v) => dataBlock(...v)).join('')
  const pipes = r.filling
    ? [['#258aff', '原水补给']]
    : r.prod
      ? [
          ['#2088ff', '进水'],
          ['#14efcd', '产水'],
          ['#ffd15e', '回流'],
        ]
      : r.prime
        ? [
            ['#258aff', '进水'],
            ['#ffd262', '回流'],
          ]
        : r.cip
          ? [['#b184ff', '清洗循环']]
          : r.reverse
            ? [['#ff9836', '反洗排污']]
            : r.flush
              ? [
                  ['#258aff', '正冲'],
                  ['#ff9836', '排放'],
                ]
              : r.waste
                ? [['#ff9836', '排放']]
                : []
  delete $('#legend').dataset.value
  $('#legend').innerHTML = pipes
    .map(([col, name]) => '<i style="background:' + col + '"></i>' + name)
    .join('　')
  $('#signals').innerHTML =
    k >= 5 && k !== 15
      ? [
          [r.feedPump, '进水泵'],
          [r.prod || (k === 8 && t < 0.45), '产水阀'],
          [r.reverse, '反洗泵'],
          [r.cip, '清洗泵'],
        ]
          .map(([on, n]) => '<small class="' + (on ? 'lit' : '') + '">' + n + '</small>')
          .join('')
      : ''
  if (s.clock - prevSample > 0.25 || prevSample === -1) {
    prevSample = s.clock
    history.push(s.lastTrip?.q ?? r.q)
    if (history.length > 61) history.shift()
    let points = history.map(
      (q, i) => (61 - history.length + i) * 5 + ',' + (35 - clamp(q / 50) * 33),
    )
    const line = 'M' + points.join(' L')
    $('#trace').setAttribute('d', line)
    $('#area').setAttribute('d', line + ' L300,36 L' + (61 - history.length) * 5 + ',36 Z')
  }
}
click('help', () => {
  if (s.run) pause(s)
  $('#guide').showModal()
})
click('close', () => $('#guide').close())
click('reset', () => load(0))
click('primary', () => act(false))
click('play', () => act(true))
click('fault', () => load(16))
click('speed', () => {
  s.speed = s.speed === 4 ? 0.5 : s.speed * 2
  $('#speed').textContent = s.speed + '×'
})
click('home', () => focus(0))
click('plus', () => {
  world?.scale(0.83)
  dragUntil = performance.now() + 1200
})
click('minus', () => {
  world?.scale(1.2)
  dragUntil = performance.now() + 1200
})
click('tags', () => $('#tags').classList.toggle('selected', !!world?.tags()))
click('full', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    document.body.classList.toggle('fit')
  }
})
all('[data-view]').forEach((b) => (b.onclick = () => focus(+b.dataset.view)))
for (const event of ['pointermove', 'pointerdown', 'wheel', 'touchmove'])
  $('#hall').addEventListener(
    event,
    (e) => {
      if (e.type === 'pointermove' && !e.buttons) return
      dirty = true
      dragUntil = performance.now() + 1250
    },
    { passive: true },
  )
window.addEventListener('resize', () => {
  dirty = true
  dragUntil = performance.now() + 900
})
new ResizeObserver(() => {
  dirty = true
}).observe($('#stage'))
let lastDashboard = 0
function loop(now) {
  const dt = Math.min(0.25, (now - previous) / 1000)
  previous = now
  const moving = s.run && !dashboard?.active
  if (moving) {
    const count = Math.ceil((dt * s.speed) / 0.04)
    for (let i = 0; i < count; i++) tick(s, dt / count)
    if (!s.run || lastK !== s.k || now - lastUI >= 100) {
      refresh()
      lastUI = now
    }
  }
  const paint = dirty || now - lastDashboard >= 90
  const motion = dashboard?.render(dt, paint)
  if (paint) lastDashboard = now
  if (
    world &&
    (dirty || moving || motion || (!world.lite && now < dragUntil)) &&
    now - renderTime > (world.fallback ? 42 : world.lite ? 170 : 28) &&
    (!world.ready || world.ready())
  ) {
    world.frame(Math.min(0.18, (now - renderTime) * 0.001))
    dashboard?.project(world)
    renderTime = now
    dirty = false
  }
  requestAnimationFrame(loop)
}
// SVG process inset runs independently when WebGL2 is unavailable or lost.
function schematic() {
  const pane = $('#alt')
  const x0 = 88,
    x1 = 232
  let mode
  function frame() {
    const r = read(s),
      p = position(s)
    const crane = s.k < 5
    if (mode !== crane) {
      mode = crane
      pane.innerHTML =
        '<div>兼容模式 · ' +
        (crane ? '吊装位置示意' : '流程示意') +
        '<button id="retry3D">重试 3D</button></div><svg viewBox="0 0 320 124" width="100%" aria-hidden="true">' +
        (crane
          ? '<path stroke="#98b2c9" stroke-width="4" d="M10 10H310 M10 105H310"/><g stroke="#23d6be" stroke-width="2" stroke-dasharray="4 3" fill="none"><rect x="220" y="55" width="24" height="49" rx="3"/></g><g id="lift"><rect x="-14" y="5" width="28" height="10" rx="2" fill="#ffb730"/><path stroke="white" id="wire" fill="none" stroke-width="2"/><g id="column"><rect x="-9" width="18" height="44" rx="3" fill="#ecf5ff"/><path stroke="#1387df" stroke-width="4" d="M-9 7H9M-9 37H9"/></g></g><text x="85" y="121">待装区</text><text x="232" y="121">M01-04</text>'
          : '<path d="M30 20V98H79V20ZM241 20V98H290V20Z" stroke="#a7c4dc" stroke-width="2" fill="none"/><rect id="feedBar" x="32" width="45" fill="#2088f3"/><rect id="cleanBar" x="243" width="45" fill="#13b9ae"/><path d="M145 25h30v68h-30Z" fill="#d4e5f4"/><path stroke="#3a5265" stroke-width="4" d="M150 29V89 M160 29V89 M170 29V89"/><g id="runs" stroke-width="3" stroke-dasharray="7 5" fill="none" stroke-linecap="round"></g><text x="55" y="118" id="fText"></text><text x="160" y="118">膜组</text><text x="265" y="118" id="cText"></text>') +
        '</svg>'
      $('#retry3D').onclick = () => location.reload()
      $('#retry3D').title = '刷新并重新加载三维场景，演示将重置'
    }
    if (crane) {
      const x = x0 + (x1 - x0) * ((0.46 * (p.x + 1.1)) / 0.923 + (0.54 * (p.y + 2.23)) / 2.23)
      const y = 60 - p.z * 32
      $('#lift').setAttribute('transform', 'translate(' + x + ' 0)')
      $('#column').setAttribute('transform', 'translate(0 ' + y + ')')
      const h = y - 14 - p.up * 18
      $('#wire').setAttribute(
        'd',
        'M0 15V' +
          h +
          s.slings
            .map(
              (a, i) =>
                ' M0 ' +
                h +
                ' L' +
                (i ? 1 : -1) * (8 + 12 * (1 - a)) +
                ' ' +
                (y - 4 * (1 - a) - p.up * 18),
            )
            .join(''),
      )
    } else {
      for (const [id, level, name] of [
        ['feedBar', s.feed, '原水'],
        ['cleanBar', s.clean, '产水'],
      ]) {
        const b = $('#' + id)
        b.setAttribute('y', 96 - 74 * level)
        b.setAttribute('height', 74 * level)
        $('#' + id[0] + 'Text').textContent = name + ' ' + Math.round(level * 100) + '%'
      }
      const runs = $('#runs')
      let paths = []
      if (r.filling) paths.push(['#329dff', 'M4 7H54V63'])
      if (r.feedPump) paths.push(['#329dff', 'M79 80H157V27'])
      if (r.prod || r.prime) paths.push(['#ffd568', 'M157 27V8H54V28'])
      if (r.prod) paths.push(['#20f7d8', 'M160 54H264V71'])
      if (r.reverse) paths.push(['#ff9f48', 'M264 80H209V53H160V89H112V110'])
      if (r.cip) paths.push(['#c997ff', 'M112 87H160V13H112V87'])
      if (r.flush) paths.push(['#ffa050', 'M157 27V10H207V107'])
      if (r.waste && !r.reverse && !r.flush)
        paths.push(['#ffa050', s.k === 5 ? 'M55 82H13V110' : 'M158 70V86H110V110'])
      const key = JSON.stringify(paths)
      if (runs.dataset.state !== key) {
        runs.innerHTML = paths.map(([c, d]) => '<path stroke="' + c + '" d="' + d + '"/>').join('')
        runs.dataset.state = key
      }
      runs.setAttribute('stroke-dashoffset', -s.clock * 32)
    }
  }
  return frame
}
function fallback() {
  if (!$('#alt').hidden) return
  $('#hall').hidden = true
  $('#poster').hidden = false
  $('#compatibility').hidden = false
  $('#compatibility').onclick = () => location.reload()
  $('#tools').hidden = true
  $('#alt').hidden = false
  $('#labels').replaceChildren()
  world = {
    lite: true,
    fallback: true,
    preset(i) {
      const image = ['hall', 'plan', 'close', 'core', 'hall', 'hall', 'hall', 'plan'][i]
      $('#poster').src = window.__fallback?.[image] ?? './assets/' + image + '.webp'
      all('[data-view]').forEach((b) => b.classList.toggle('active', +b.dataset.view === i))
    },
    frame: schematic(),
    scale() {},
    tags() {
      return false
    },
  }
  focus(dashboard?.active ? 0 : plan[s.k])
  world.frame()
}
try {
  dashboard = await install({
    s,
    read,
    load,
    focus,
    redraw: () => {
      dirty = true
    },
  })
} catch (e) {
  console.error(e)
  document.body.classList.remove('monitoring')
  $('#sourceName').textContent = '配置加载失败'
  $('#modify').disabled = true
  $('#monitorTab').disabled = true
  $('#source').onclick = () => alert('请检查 telemetry.json 后重新载入。' + e.message)
  refresh()
}
try {
  world = await setup($('#hall'), s)
  focus(dashboard?.active ? 0 : plan[s.k])
  world.frame(0.03)
  dirty = false
  $('#poster').hidden = true
  $('#compatibility').hidden = true
  $('#hall').addEventListener('webglcontextlost', fallback, { once: true })
} catch (e) {
  console.warn('3D unavailable', e)
  fallback()
}
$('#loader').remove()
previous = performance.now()
dirty = true
requestAnimationFrame(loop)
