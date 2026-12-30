import {
  fields,
  valves,
  modes,
  validate,
  preset,
  move,
  status,
  calculate,
  integrate,
  sample,
  scriptPositions,
} from './telemetry.js'
const $ = (q) => document.querySelector(q),
  all = (q) => Array.from(document.querySelectorAll(q))
const STORE = 'SmarTer.x200.telemetry.v1'
const clock = (t) => new Date(t).toLocaleTimeString('zh-CN', { hour12: false })
const set = (el, str) => {
  if (el.textContent !== str) el.textContent = str
}
const dial =
  '<svg viewBox="0 0 30 30" width="29" height="29" fill="none" stroke="currentColor" stroke-width="1.75"><path fill="currentColor" fill-opacity=".13" d="M3 11 15 18 3 25ZM27 11 15 18 27 25Z"/><path d="M15 18V6"/><path class="lever" d="M8 6H22" stroke-width="3" stroke-linecap="round"/><circle cx="15" cy="18" r="2" fill="currentColor"/></svg>'
const modesList = Object.entries(modes)
const series = [
  ['rate', '产水流量', 'm³/h', 1],
  ['tmp', '跨膜压差', 'kPa', 1],
  ['diff', '进出口压差', 'kPa', 1],
  ['feedLevel', '原水液位', '%', 1],
  ['cleanLevel', '产水液位', '%', 1],
  ['turbidity', '产水浊度', 'NTU', 2],
  ['total', '累计产水', 'm³', 1],
]
function field([key, name, unit, max]) {
  return (
    '<label>' +
    name +
    '<span><input required type="number" step="any" min="0" max="' +
    max +
    '" id="edit-' +
    key +
    '" aria-label="' +
    name +
    '" /><small>' +
    unit +
    '</small></span></label>'
  )
}
export async function install({ s, load, focus, read, redraw }) {
  const original = validate(
    window.__snapshot ?? (await (await fetch('./telemetry.json', { cache: 'no-store' })).json()),
  )
  let cfg = structuredClone(original),
    saved = false,
    storage = true
  try {
    const local = localStorage.getItem(STORE)
    if (local) {
      cfg = validate(JSON.parse(local))
      saved = true
    }
  } catch {
    storage = false
  }
  let data = cfg,
    active = false,
    online = false,
    problem = '',
    selected = 'product',
    balance = false,
    phase = 0
  let stamp = Date.now(),
    controller,
    timer,
    generation = 0,
    history = [],
    channel = '',
    prevPlot = -1,
    view = 0
  let wasMoving = false
  const current = { ...cfg.valves },
    initial = preset('stop')
  const valveIndex = (key) => valves.find((a) => a[0] === key)
  const positions = valves.map(([key, name, code, xyz, xy]) => ({ key, name, code, xyz, xy }))
  const list = $('#valves')
  list.innerHTML = valves
    .map(
      ([key, name, code]) =>
        '<div class="valve" data-key="' +
        key +
        '"><button class="pick" title="选择' +
        name +
        '" aria-label="选择' +
        name +
        '">' +
        dial +
        '<span>' +
        name +
        '<small>' +
        code +
        '</small></span></button><div class="vpos"><span></span><b></b><i></i></div><div class="switch"><button aria-label="开启' +
        name +
        '">开</button><button aria-label="关闭' +
        name +
        '">关</button></div></div>',
    )
    .join('')
  $('#modes').innerHTML = modesList
    .map(([key, [label]]) => '<button data-mode="' + key + '">' + label + '</button>')
    .join('')
  $('#readings').innerHTML = series
    .map(
      ([key, title, unit]) =>
        '<div class="reading" data-r="' +
        key +
        '"><div>' +
        title +
        '</div><b></b><small>' +
        unit +
        '</small>' +
        (key.endsWith('Level') ? '<div class="waterline"><i></i></div>' : '') +
        (key === 'rate'
          ? '<svg viewBox="0 0 86 26" preserveAspectRatio="none" aria-label="流量变化趋势"><path fill="none" stroke="currentColor" stroke-width="2"/></svg>'
          : '') +
        '</div>',
    )
    .join('')
  $('#pins').innerHTML = valves
    .map(
      ([key, name, code]) =>
        '<button data-pin="' +
        key +
        '" title="选择' +
        name +
        '" aria-label="定位' +
        name +
        '">' +
        dial +
        '<span>' +
        code +
        '</span></button>',
    )
    .join('')
  const rows = all('.valve'),
    pins = all('[data-pin]'),
    meters = all('.reading')
  const open = $('#opening')
  const info = $('#hintV')
  function save() {
    stamp = Date.now()
    try {
      localStorage.setItem(STORE, JSON.stringify(cfg))
      storage = true
      saved = true
    } catch {
      storage = false
    }
  }
  function disconnect() {
    clearTimeout(timer)
    generation++
    controller?.abort()
    controller = null
    problem = ''
    online = false
    $('#connect').disabled = false
  }
  function resetPlot() {
    history = []
    prevPlot = -1
    channel = ''
  }
  function enter(next = cfg) {
    data = next
    if (!active) {
      active = true
      load(7)
      document.body.classList.add('monitoring')
      focus(0)
    }
    s.run = false
    s.paused = false
    s.auto = false
    s.valvePoints = positions
    s.alarm = ''
    s.t = 1
    s.k = modes[data.mode][1]
    resetPlot()
    render(0, true)
    redraw()
  }
  function demo(k) {
    disconnect()
    active = false
    balance = false
    s.monitor = null
    s.valvePoints = positions
    s.openings = { ...initial }
    s.flowClock = undefined
    s.selectedValve = null
    document.body.classList.remove('monitoring')
    $('#sourceName').textContent = '流程模拟'
    $('#quality').className = ''
    $('#modify').disabled = false
    $('#overlay').innerHTML = ''
    $('#pins').hidden = true
    $('#viewState').hidden = true
    $('#console').scrollTop = 0
    load(k)
  }
  function choose(key) {
    selected = key
    if (view === 3 || view === 2 || view === 4 || view === 1 || view === 7) focus(0)
    render(0, true)
    redraw()
  }
  function target(key, val) {
    if (!active || online) return
    cfg.valves[key] = val
    choose(key)
    save()
  }
  rows.forEach((row, i) => {
    const key = valves[i][0]
    row.querySelector('.pick').onclick = () => choose(key)
    row
      .querySelectorAll('.switch button')
      .forEach((b, n) => (b.onclick = () => target(key, n ? 0 : 100)))
    pins[i].onclick = () => {
      if (!active) {
        enter()
      }
      choose(key)
      open.focus({ preventScroll: true })
    }
  })
  open.oninput = () => target(selected, Number(open.value))
  all('[data-mode]').forEach(
    (b) =>
      (b.onclick = () => {
        if (online) return
        cfg.mode = b.dataset.mode
        cfg.valves = preset(cfg.mode)
        save()
        selected = {
          filter: 'product',
          fill: 'fill',
          cip: 'cip',
          backwash: 'backwash',
          flush: 'drain',
          stop: 'feed',
        }[cfg.mode]
        s.k = modes[cfg.mode][1]
        if (view !== 3 || ['fill', 'stop'].includes(cfg.mode)) focus(0)
        render(0, true)
        redraw()
      }),
  )
  $('#balance').onclick = () => {
    balance = !balance
    if (!balance) save()
    render(0, true)
  }
  $('#monitorTab').onclick = () => {
    if (!active) enter()
  }
  $('#demoTab').onclick = () => {
    if (active) demo(0)
  }
  $('#fault').onclick = () => demo(16)
  const labels = {
    filter: ['产水流量', 'q'],
    fill: ['补水流量', 'fillQ'],
    backwash: ['反洗流量', 'backQ'],
    flush: ['正冲流量', 'flushQ'],
    cip: ['清洗流量', 'cipQ'],
    stop: ['产水流量', 'q'],
  }
  function updateMeters(r) {
    const [kind, prop] = labels[data.mode]
    if (channel !== prop) {
      resetPlot()
      channel = prop
    }
    const values = { ...data, tmp: r.tmp, diff: r.diff, rate: r[prop] }
    set(meters[0].firstElementChild, kind)
    meters.forEach((o, i) => {
      const [key, , , n] = series[i]
      set(o.querySelector('b'), values[key].toFixed(n))
      if (key.endsWith('Level')) o.querySelector('i').style.width = values[key] + '%'
    })
    if (s.clock - prevPlot > 0.3 || prevPlot < 0 || history.at(-1) !== values.rate) {
      prevPlot = s.clock
      history.push(values.rate)
      if (history.length > 48) history.shift()
      const max = Math.max(40, ...history) * 1.06
      meters[0]
        .querySelector('path')
        .setAttribute(
          'd',
          'M' +
            history
              .map((v, i) => (48 - history.length + i) * 1.8 + ',' + (24 - (v / max) * 22))
              .join(' L'),
        )
    }
  }
  function render(dt, paint) {
    if (!active) {
      const target = scriptPositions(s, read(s))
      const moving = move(s.openings, target, s.paused ? 0 : dt * 1.8 * s.speed)
      if (paint) paintPins(s.openings, target)
      return moving
    }
    if (online && !problem && Date.now() - stamp > 15000) {
      problem = '快照过期'
      redraw()
    }
    const v = data.valves
    const moving = online ? false : move(current, v, dt)
    if (wasMoving && !moving) redraw()
    wasMoving = moving
    if (online) Object.assign(current, v)
    const r = calculate(data, current, online)
    if (!problem) {
      if (balance && !online) integrate(cfg, r, dt)
      s.clock += dt
      phase += dt * r.rate
    } else {
      for (const k of [
        'prod',
        'prime',
        'reverse',
        'flush',
        'filling',
        'cip',
        'waste',
        'feedPump',
        'active',
      ])
        r[k] = false
    }
    Object.assign(s, {
      monitor: r,
      openings: current,
      flowClock: phase,
      selectedValve: selected,
      feed: data.feedLevel / 100,
      clean: data.cleanLevel / 100,
      hz: data.frequency,
      back: data.backwashFlow / 0.34,
      strain: data.fouling / 100,
      total: data.total,
      inlet: current.fill,
    })
    if (!paint) return moving || r.active
    $('#source').title = '切换数据源'
    set($('#sourceName'), online ? (problem ? '数据中断' : '外部只读') : '模拟数据')
    $('#quality').className = problem ? 'stale' : online ? 'live' : ''
    $('#modify').disabled = online
    $('#modify').title = online ? '外部数据只读，请先切换到模拟数据' : '编辑模拟数据'
    $('#balance').disabled = online
    set($('#balance'), online ? '外部只读' : balance ? '液位推演中' : '液位推演')
    $('#balance').classList.toggle('on', balance)
    set($('#valveSummary'), valves.filter(([key]) => current[key] > 0).length + ' / 7 开通')
    set($('#activeName'), valveIndex(selected)[2] + '  ' + valveIndex(selected)[1])
    set($('#positionText'), (online ? '反馈 ' : '目标 ') + v[selected] + '%')
    open.disabled = online
    open.value = v[selected]
    set(
      info,
      problem
        ? problem + '，画面冻结'
        : moving
          ? '阀门动作中，开度随行程更新'
          : r.issue ||
            (online
              ? '仅读取反馈，不发送指令'
              : balance
                ? '按模拟流量推演液位和累计产水'
                : '选中阀门可调开度，开关仅作用于模拟'),
    )
    info.classList.toggle('warn', !!problem || (!!r.issue && !moving))
    rows.forEach((row, i) => {
      const [key] = valves[i],
        value = current[key],
        goal = v[key],
        action = status(value, goal)
      row.classList.toggle('chosen', selected === key)
      row.dataset.state = value !== goal ? 'moving' : value ? 'on' : 'off'
      const pos = row.querySelector('.vpos')
      set(pos.querySelector('span'), action)
      set(pos.querySelector('b'), +value.toFixed(1) + '%')
      pos.querySelector('i').style.width = value + '%'
      row.style.setProperty('--turn', value * 0.9 + 'deg')
      row.querySelectorAll('.switch button').forEach((b, n) => {
        b.disabled = online
        b.setAttribute('aria-pressed', String(goal === (n ? 0 : 100)))
      })
    })
    all('[data-mode]').forEach((b) => {
      b.disabled = online
      b.setAttribute('aria-pressed', String(data.mode === b.dataset.mode))
    })
    const msg = problem ? '数据中断 · 保留最后快照' : moving ? '阀门切换中' : r.issue || ''
    $('#viewState').hidden = false
    set($('#viewMode'), modes[data.mode][0])
    set($('#viewWarn'), msg)
    $('#viewState').classList.toggle('warn', !!problem || (!!r.issue && !moving))
    const streams = [
      r.feedPump && ['#258aff', '进水'],
      r.filling && ['#258aff', '补水'],
      r.prod && ['#15f0cc', '产水'],
      (r.prod || r.prime) && ['#ffd15e', '回流'],
      r.reverse && ['#ffa53e', '反洗'],
      r.cip && ['#c3a3ff', '清洗'],
      r.waste && ['#ff9836', '排放'],
    ].filter(Boolean)
    const legend = streams
      .map(([col, name]) => '<i style="background:' + col + '"></i>' + name)
      .join('　')
    if ($('#legend').dataset.value !== legend) {
      $('#legend').innerHTML = legend
      $('#legend').dataset.value = legend
    }
    set(
      $('#pumps'),
      problem
        ? '保留上次数据，设备状态未知'
        : (r.feedPump
            ? '进水泵 ' + data.frequency + ' Hz'
            : r.reverse
              ? '反洗泵运行'
              : r.cip
                ? '清洗泵运行'
                : '泵组停止') +
            '  ·  进水 ' +
            r.pin.toFixed(1) +
            ' kPa  ·  通量 ' +
            r.flux.toFixed(1) +
            ' LMH',
    )
    set(
      $('#sourceTime'),
      (online
        ? '采集时间 '
        : !storage
          ? '仅本次有效 '
          : saved
            ? '本机配置已保存 '
            : '模拟配置已载入 ') + clock(stamp),
    )
    paintPins(current, v)
    updateMeters(r)
    return moving || r.active
  }
  function paintPins(actual, target) {
    pins.forEach((b, i) => {
      const [key, name, code] = valves[i],
        v = actual[key],
        moving = v !== target[key]
      b.dataset.state = moving ? 'moving' : v ? 'on' : 'off'
      b.style.setProperty('--turn', v * 0.9 + 'deg')
      b.classList.toggle('chosen', active && key === selected)
      set(
        b.querySelector('span'),
        (active && key === selected ? name : code) + ' ' + Math.round(v) + '%',
      )
      b.title = name + ' · ' + status(v, target[key]) + ' ' + Math.round(v) + '%'
    })
  }

  function project(world) {
    const fallback = !!world.fallback
    const shown =
      (active || s.k >= 5) && view !== 3 && view !== 7 && $('#tags').classList.contains('selected')
    const box = $('#pins'),
      overlay = $('#overlay')
    box.hidden = !shown
    const imageView = [0, 4, 5, 6].includes(view)
    const present = fallback && active && (imageView || view === 3)
    overlay.hidden = !present
    if (present) drawOverlay(s.monitor)
    if (!shown) return
    const w = box.clientWidth,
      h = box.clientHeight,
      scale = Math.max(w / 768, h / 480)
    const offset = [
      [-6, -28],
      [-30, 36],
      [0, -40],
      [44, -30],
      [75, 0],
      [-15, 36],
      [-36, 36],
    ]
    let occupied = []
    const order = [...pins.keys()].sort(
      (a, b) => +(valves[b][0] === selected) - +(valves[a][0] === selected),
    )
    for (const i of order) {
      const b = pins[i],
        { key, xyz, xy } = positions[i]
      const [x, y, z] = fallback
        ? [(xy[0] - 384) * scale + w / 2, (xy[1] - 240) * scale + h / 2, 1]
        : world.project(xyz)
      const selectedNow = key === selected && active
      const width = selectedNow ? 111 : 91
      b.hidden =
        z > 1 ||
        z < 0 ||
        x < 0 ||
        x > w ||
        y < 6 ||
        y > h ||
        (fallback && !imageView) ||
        (key === 'cip' && s.k !== 12 && s.k !== 11 && s.k !== 13) ||
        (w < 520 && !selectedNow && s.openings[key] === 0)
      if (b.hidden) continue
      const [dx, dy] = offset[i]
      const cx = Math.max(width / 2 + 7, Math.min(w - width / 2 - 7, x + dx))
      let cy,
        ok = false
      for (const off of [dy, dy + 36, dy - 36, dy + 72, dy - 72, dy + 108, dy - 108]) {
        cy = y + off
        if (
          cy < 65 ||
          cy > h - 82 ||
          (cx < 200 && cy < 119) ||
          (w - cx < 95 && cy < 192) ||
          occupied.some(([a, c]) => Math.abs(cx - a) < 109 && Math.abs(cy - c) < 34)
        )
          continue
        ok = true
        break
      }
      if (!ok) {
        b.hidden = true
        continue
      }
      occupied.push([cx, cy])
      b.style.left = cx + 'px'
      b.style.top = cy + 'px'
      b.style.setProperty('--len', Math.hypot(x - cx, y - cy) + 'px')
      b.style.setProperty('--angle', Math.atan2(y - cy, x - cx) + 'rad')
    }
  }
  function drawOverlay(r) {
    const overlay = $('#overlay'),
      core = view === 3
    const paths = []
    const add = (col, d) => paths.push('<path stroke="' + col + '" d="' + d + '"/>')
    if (core) {
      if (r.feedPump || r.cip)
        add(r.cip ? '#b992ff' : '#1fa2ff', 'M371 374V153H505 M393 374V177H508')
      if (r.prod) add('#19ffdb', 'M371 275H260 M393 299H514')
      if (r.reverse) add('#ff9b44', 'M511 269H390V373 M264 285H369V374')
    } else {
      if (r.feedPump)
        add(
          '#258aff',
          'M139 286L175 292 222 297 260 287 434 309 M287 290V179 M351 298V184 M414 305V188',
        )
      if (r.filling) add('#258aff', 'M42 294V136H112V166')
      if (r.prod || r.prime) add('#ffd15e', 'M269 176L471 187V133L161 122V154')
      if (r.prod) add('#18fcdc', 'M284 217H456L480 227 541 228 570 228V175H628V200')
      if (r.reverse) add('#ffa342', 'M601 340L510 330 485 294V228L451 212H349V300L452 327V367')
      if (r.flush) add('#ff9621', 'M380 304L452 327V367')
      if (r.cip) add('#b986ff', 'M252 339V290L350 300V181H471V134H252Z')
    }
    const key = core + '-' + paths.join('')
    if (overlay.dataset.key !== key) {
      overlay.dataset.key = key
      overlay.innerHTML =
        '<svg viewBox="0 0 768 480" preserveAspectRatio="xMidYMid slice" width="100%" height="100%">' +
        (core
          ? ''
          : '<g><rect x="96" y="165" width="77" height="119" rx="8" fill="#128bff" opacity=".40"/><rect x="577" y="205" width="77" height="126" rx="9" fill="#00e4c1" opacity=".42"/></g>') +
        '<g class="dots" fill="none" stroke-width="3.3" stroke-linecap="round" stroke-dasharray="3 8">' +
        paths.join('') +
        '</g></svg>'
    }
    overlay.querySelector('.dots').setAttribute('stroke-dashoffset', -s.flowClock * 34)
    if (!core)
      overlay.querySelectorAll('rect').forEach((el, i) => {
        const h = (i ? s.clean : s.feed) * (i ? 126 : 119)
        el.setAttribute('height', h)
        el.setAttribute('y', (i ? 331 : 284) - h)
      })
  }
  // Local edits are staged until Apply. Only validated numeric fields are used.
  $('#fieldGrid').innerHTML = fields.map(field).join('')
  $('#openingGrid').innerHTML = valves.map(([key, name]) => field([key, name, '%', 100])).join('')
  const editor = $('#editor'),
    connection = $('#connection')
  const error = (id, e) => set($(id), e?.message || e || '')
  function fill(d) {
    for (const [key] of fields) $('#edit-' + key).value = +d[key].toFixed(4)
    for (const [key] of valves) $('#edit-' + key).value = d.valves[key]
    editor.dataset.mode = d.mode
    set($('#editError'), '')
  }
  function draft() {
    const d = { version: 1, mode: editor.dataset.mode, valves: {} }
    for (const [key] of fields) d[key] = $('#edit-' + key).valueAsNumber
    for (const [key] of valves) d.valves[key] = $('#edit-' + key).valueAsNumber
    return validate(d)
  }
  $('#modify').onclick = () => {
    if (online) return
    if (!active) enter()
    fill(cfg)
    editor.showModal()
    editor.scrollTop = 0
  }
  $('#editForm').onsubmit = (e) => {
    e.preventDefault()
    try {
      const d = draft()
      cfg = d
      balance = false
      save()
      editor.close()
      enter(cfg)
      if (view !== 3) focus(0)
    } catch (e) {
      error('#editError', e)
    }
  }
  $('#restoreConfig').onclick = () => {
    fill(original)
    error('#editError', '已填入默认配置，点击应用后生效')
  }
  $('#importConfig').onclick = () => $('#fileConfig').click()
  $('#fileConfig').onchange = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    e.target.value = ''
    try {
      if (file.size > 65536) throw Error('仅支持 64 KB 以内的 JSON 配置')
      const src = validate(JSON.parse(await file.text()))
      fill(src)
      error('#editError', '已导入' + modes[src.mode][0] + '配置，点击应用后生效')
    } catch (e) {
      error('#editError', e instanceof SyntaxError ? 'JSON 格式不正确' : e)
    }
  }
  $('#exportConfig').onclick = () => {
    try {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(
        new Blob([JSON.stringify(draft(), null, 2)], { type: 'application/json' }),
      )
      link.download = 'telemetry.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 2000)
    } catch (e) {
      error('#editError', e)
    }
  }
  all('[data-close]').forEach((b) => (b.onclick = () => $('#' + b.dataset.close).close()))
  $('#source').onclick = () => {
    set(
      $('#sourceDetail'),
      online
        ? '已连接外部接口 · ' + (problem || '反馈只读')
        : '当前使用模拟数据。配置来自 telemetry.json，修改后保存在本浏览器，可导出复用。',
    )
    set(
      $('#schema'),
      JSON.stringify(
        {
          ...original,
          timestamp: new Date().toISOString(),
          quality: 'good',
          backwashFlow: 0,
          flushFlow: 0,
          cipFlow: 0,
          fillFlow: 0,
        },
        null,
        2,
      ),
    )
    error('#connectError', '')
    connection.showModal()
  }
  $('#local').onclick = () => {
    disconnect()
    connection.close()
    Object.assign(current, cfg.valves)
    enter()
  }
  let request
  connection.onclose = () => {
    request?.abort()
    $('#connect').disabled = false
  }
  async function timedFetch(url, ctrl) {
    const timeout = setTimeout(() => ctrl.abort(), 6500)
    try {
      return await sample(url, ctrl.signal)
    } finally {
      clearTimeout(timeout)
    }
  }
  function accept(d) {
    const ts = Date.parse(d.timestamp)
    if (online && ts < stamp) throw Error('收到乱序快照')
    stamp = ts
    problem = ''
    online = true
    balance = false
    data = d
    s.k = modes[d.mode][1]
    render(0, true)
    redraw()
  }
  const explain = (e) =>
    e instanceof TypeError
      ? '无法读取接口，请检查地址、网络及跨域设置'
      : e.name === 'AbortError'
        ? '连接超时'
        : e instanceof SyntaxError
          ? '接口未返回 JSON 数据'
          : e.message
  async function poll(url, id) {
    if (id !== generation) return
    controller = new AbortController()
    try {
      const d = await timedFetch(url, controller)
      if (id === generation) accept(d)
    } catch (e) {
      if (id === generation) {
        problem = explain(e)
        render(0, true)
        redraw()
      }
    }
    if (id === generation) timer = setTimeout(() => poll(url, id), 3000)
  }
  $('#connectForm').onsubmit = async (e) => {
    e.preventDefault()
    if ($('#connect').disabled) return
    const url = $('#endpoint').value.trim()
    $('#connect').disabled = true
    error('#connectError', '正在校验快照…')
    const ctrl = (request = new AbortController())
    try {
      const d = await timedFetch(url, ctrl)
      if (!connection.open || ctrl !== request) return
      disconnect()
      enter(d)
      accept(d)
      connection.close()
      const id = generation
      timer = setTimeout(() => poll(url, id), 3000)
    } catch (e) {
      if (ctrl === request) error('#connectError', explain(e) + '，未切换数据源。')
    } finally {
      if (ctrl === request) $('#connect').disabled = false
    }
  }
  enter()
  return {
    get active() {
      return active
    },
    render,
    project,
    view(id) {
      view = id
    },
  }
}
