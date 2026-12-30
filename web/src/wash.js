import { visual } from './visual.js'
import {
  valves,
  fields,
  modes,
  validate,
  preset,
  measure,
  move,
  status,
  integrate,
  sample,
  plan,
} from './process.js'
const $ = (q) => document.querySelector(q),
  all = (q) => Array.from(document.querySelectorAll(q))
const get = async (p) => {
  if (window.washSnapshot) return window.washSnapshot(p)
  const r = await fetch('./' + p, { cache: 'no-store' })
  if (!r.ok) throw Error(p + ' 读取失败')
  return r.json()
}
const key = 'smarter.wash.v1',
  fmt = (v, n = 1) => Number(v).toFixed(n)
let toastId
function toast(msg) {
  $('#toast').textContent = msg
  $('#toast').hidden = false
  clearTimeout(toastId)
  toastId = setTimeout(() => ($('#toast').hidden = true), 3100)
}
function download(blob, name) {
  const url = URL.createObjectURL(blob),
    a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
function inputList(rows, prefix) {
  return rows
    .map(
      ([k, n, u, max]) =>
        '<label>' +
        n +
        '<span><input type="number" required min="0" max="' +
        max +
        '" step="' +
        (['uv', 'cars', 'count'].includes(k) ? '1' : 'any') +
        '" id="' +
        prefix +
        k +
        '">' +
        u +
        '</span></label>',
    )
    .join('')
}
for (const b of all('[data-close]'))
  b.onclick = () => b.closest('dialog').close()
$('#guide').onclick = () => $('#notes').showModal()
$('#toPlan').onclick = () => {
  $('#notes').close()
  $('#calc').click()
}
async function start() {
  const defaults = validate(await get('telemetry.json')),
    geometry = await get('assets/geometry.json')
  function readLocal() {
    try {
      return validate(JSON.parse(localStorage.getItem(key)))
    } catch {
      return structuredClone(defaults)
    }
  }
  let d = readLocal(),
    v = { ...d.valves },
    selected = 'product',
    live = false,
    stale = '',
    token = 0,
    timer,
    last = 0,
    clock = 0,
    paused = false,
    used = 0,
    play = false,
    step = -1,
    elapsed = 0,
    q
  const save = () => {
    if (!live)
      try {
        localStorage.setItem(key, JSON.stringify(d))
      } catch {
        toast('当前浏览器不支持保存，请导出 JSON')
      }
  }
  const world = visual(geometry, (k) => {
    selected = k
    panel()
  })
  const script = [
    [
      '洗车',
      'reuse',
      'bay',
      '回用箱供水，喷淋泵把水送到两条车道。冲洗废水流入格栅沟。',
    ],
    [
      '格栅调节',
      'fill',
      'plant',
      '格栅拦住大块杂物。调节池暂存并混合来水，缓冲水量、水质波动，提升泵再将水送往混凝池。',
    ],
    [
      '混凝沉淀',
      'fill',
      'plant',
      '药剂随搅拌扩散，细小颗粒聚成絮团。水流进入斜板区，絮团沉降并滑入底部泥斗。',
    ],
    [
      '溶气气浮',
      'fill',
      'plant',
      '微气泡附着油滴和剩余絮体，带它们上浮。刮渣机将浮渣推入右侧独立槽，出水送往膜池。',
    ],
    [
      '膜过滤',
      'filter',
      'film',
      '气浮出水进入单模块四层膜池。抽吸泵建立跨膜压差，水透过膜片，悬浮物留在池内。',
    ],
    [
      '消毒回用',
      'reuse',
      'all',
      '透过水经紫外消毒进入回用箱，送回地面喷淋。新水补充系统损耗。',
    ],
    [
      '气水反洗',
      'backwash',
      'film',
      '隔离产水回路，清水反向穿过膜片，配合曝气冲刷。排泥进入叠螺脱水环节。',
    ],
    [
      '化洗',
      'cip',
      'film',
      '按压差变化安排化学清洗。废液单独收集外运，不返回调节池。此步仅展示维护工况。',
    ],
  ]
  const manual = { reuse: 5, filter: 4, backwash: 6, cip: 7, fill: 1 }
  function pause(reset = true) {
    play = false
    paused = false
    if (reset) {
      step = -1
      elapsed = 0
    }
  }
  function mode(k, auto = false) {
    if (live) return
    if (!auto) pause()
    d.mode = k
    d.valves = preset(k)
    selected = {
      filter: 'product',
      reuse: 'spray',
      fill: 'inlet',
      cip: 'cip',
      backwash: 'backwash',
      drain: 'drain',
      stop: 'product',
    }[k]
    if (!auto) save()
    panel()
  }
  function stage(i) {
    if (live) return
    step = i
    elapsed = 0
    if (i === script.length) {
      pause()
      mode('reuse')
      world.select('all')
      toast('演示完成，已恢复循环洗车')
      return
    }
    mode(script[i][1], true)
    world.select(script[i][2])
  }
  $('#play').onclick = () => {
    if (live) return
    play = !play
    paused = !play
    if (play && step === -1) stage(0)
    panel()
  }
  script.forEach(([n], i) => {
    let b = document.createElement('button')
    b.textContent = n
    b.onclick = () => {
      pause()
      stage(i)
      save()
    }
    $('#steps').append(b)
  })
  for (const [k, [n]] of Object.entries(modes)) {
    const b = document.createElement('button')
    b.dataset.k = k
    b.textContent = n
    b.onclick = () => {
      mode(k)
      if (k !== 'reuse')
        world.select(
          ['filter', 'backwash', 'cip'].includes(k) ? 'film' : 'plant',
        )
      else world.select('all')
    }
    $('#presets').append(b)
  }
  function valve(k, x) {
    if (live) return
    pause()
    selected = k
    if (d.mode === 'stop' && x > 0) d.mode = 'reuse'
    d.valves[k] = x
    save()
    panel()
  }
  const rows = valves.map(([k, n, id]) => {
    const div = document.createElement('div')
    div.className = 'valve'
    div.innerHTML =
      '<button aria-label="选择' +
      n +
      '"><svg viewBox="0 0 24 24"><path d="M2 6v14L22 6v14L2 6M12 13V3M7 3h10"/></svg>' +
      n +
      '<small>' +
      id +
      '</small></button><div class="track"><b></b><span></span><i></i></div><button aria-label="开启' +
      n +
      '">开</button><button aria-label="关闭' +
      n +
      '">关</button>'
    const [label, open, close] = div.querySelectorAll('button')
    label.onclick = () => {
      selected = k
      panel()
    }
    open.onclick = () => valve(k, 100)
    close.onclick = () => valve(k, 0)
    $('#valves').append(div)
    return {
      div,
      k,
      label,
      open,
      close,
      b: div.querySelector('b'),
      span: div.querySelector('span'),
      track: div.querySelector('.track'),
    }
  })
  $('#opening').oninput = (e) => valve(selected, +e.target.value)
  $('#evolve').onchange = () => {
    if (!$('#evolve').checked) save()
  }
  function panel() {
    q = measure(d, v, live)
    const desc = step < 0 ? manual[d.mode] : step
    $('#info').textContent = live
      ? '只读监控 · ' +
        (stale
          ? '暂停更新，保留最后有效读数'
          : '采集于 ' + new Date(d.timestamp).toLocaleString())
      : step < 0
        ? '点击阀门名称调整开度，或选择工况。' +
          (d.mode === 'drain'
            ? '污泥经叠螺脱水。'
            : d.mode === 'stop'
              ? '模拟水泵与阀组均已停机。'
              : script[desc][3])
        : script[step][3]
    $('#source').className = live ? (stale ? 'bad' : 'live') : ''
    $('#source span').textContent = live
      ? stale
        ? '数据异常'
        : '现场只读'
      : '模拟数据'
    $('#mode').textContent = modes[d.mode][0]
    $('#time').textContent = new Date(
      live ? d.timestamp : Date.now(),
    ).toLocaleTimeString('zh-CN', { hour12: false })
    $('#warning').textContent = stale || q.alarm
    $('#open').textContent =
      Object.values(v).filter((x) => x > 0).length + ' / 8 开通'
    for (const { div, k, label, open, close, b, span, track } of rows) {
      div.classList.toggle('current', k === selected)
      const target = d.valves[k],
        x = v[k]
      label.classList.toggle('active', x > 0)
      track.classList.toggle('active', x > 0)
      b.textContent = Math.round(x) + '%'
      span.textContent = status(x, target)
      track.style.setProperty('--v', x + '%')
      open.classList.toggle('on', target === 100)
      close.classList.toggle('on', target === 0)
      open.disabled = close.disabled = live
    }
    $('#target').textContent = fmt(d.valves[selected], 0) + '%'
    $('#opening').value = d.valves[selected]
    $('#sel').textContent = valves.find((a) => a[0] === selected)[1]
    for (const b of all('#presets button')) {
      b.classList.toggle('on', b.dataset.k === d.mode)
      b.disabled = live
    }
    all('#steps button').forEach((b, i) => {
      b.classList.toggle('on', i === desc)
      b.disabled = live
    })
    $('#play').textContent = play
      ? 'Ⅱ　暂停演示'
      : step >= 0
        ? '▶　继续演示'
        : '▶　流程演示'
    $('#bar').value = step < 0 ? 0 : (step + elapsed / 7) / script.length
    for (const b of all('#play,#opening,#edit,#evolve')) b.disabled = live
    $('#levels').innerHTML = [
      ['膜池', d.feedLevel],
      ['回用箱', d.cleanLevel],
    ]
      .map(
        ([name, x]) =>
          '<div class="track active"><b>' +
          fmt(x) +
          '%</b>' +
          name +
          '<i style="--v:' +
          x +
          '%"></i></div>',
      )
      .join('')
    $('#stats').innerHTML = [
      ['产水流量', fmt(q.product, 2), 'm³/h'],
      ['跨膜压差', fmt(q.tmp), 'kPa'],
      ['产水浊度', fmt(d.turbidity, 2), 'NTU'],
      ['今日净产水', fmt(d.total, 2), 'm³'],
      ['今日洗车', d.cars, '辆'],
    ]
      .map(([a, b, c]) => '<div>' + a + '<br><b>' + b + '</b>' + c + '</div>')
      .join('')
    $('#other').innerHTML = [
      '紫外灯　' + (d.uv ? '开启' : '关闭'),
      'P1 抽吸　' + (live || q.product ? d.frequency : 0) + ' Hz',
      'P3 喷淋　' + fmt(q.spray) + ' m³/h',
      'P2 反洗　' + fmt(q.bw) + ' m³/h',
      'P4 排污　' + fmt(q.drain) + ' m³/h',
      '化洗　' + fmt(q.cip) + ' m³/h',
      '膜污染　' + fmt(d.fouling) + '%',
      'C1 曝气　' + fmt(q.air) + ' m³/h',
    ]
      .map((x) => '<span>' + x + '</span>')
      .join('')
  }
  let then = performance.now(),
    ui = 0
  function loop(now) {
    const dt = Math.min(0.16, (now - then) / 1000)
    if (dt < 0.032) {
      requestAnimationFrame(loop)
      return
    }
    then = now
    if (live && Date.now() - Date.parse(d.timestamp) > 15000 && !stale)
      stale = '采集数据已过期，暂停更新'
    if (!stale && !paused) clock += dt
    if (!live && !paused) {
      if (play) {
        elapsed += dt
        if (elapsed >= 7) stage(step + 1)
      }
      move(v, d.valves, dt)
      q = measure(d, v)
      if ($('#evolve').checked || play) {
        const seconds = dt * (play ? 120 : 60)
        integrate(d, q, seconds)
        used += (q.spray * seconds) / 3600
        if (used >= 0.2) {
          d.cars += Math.floor(used / 0.2)
          used %= 0.2
        }
      }
    }
    ui += dt
    if (ui > 0.16) {
      panel()
      ui = 0
    }
    world.paint(d, v, q, clock, selected, stale, step)
    requestAnimationFrame(loop)
  }
  const valveFields = valves.map(([k, n]) => [k, n, '%', 100])
  $('#fields').innerHTML =
    '<label>运行工况<span><select id="editMode">' +
    Object.entries(modes)
      .map(([k, [v]]) => '<option value="' + k + '">' + v + '</option>')
      .join('') +
    '</select></span></label>' +
    inputList(fields, 'f')
  $('#positions').innerHTML = inputList(valveFields, 'v')
  function setPositions(p) {
    for (const [k] of valves) $('#v' + k).value = p[k]
  }
  function fillEditor(data) {
    $('#editMode').value = data.mode
    for (const [k] of fields) $('#f' + k).value = +data[k].toFixed(5)
    setPositions(data.valves)
    $('#data .error').textContent = ''
  }
  $('#editMode').onchange = (e) => setPositions(preset(e.target.value))
  function readEditor() {
    const tmp = { version: 1, mode: $('#editMode').value, valves: {} }
    for (const [k] of fields) tmp[k] = $('#f' + k).valueAsNumber
    for (const [k] of valves) tmp.valves[k] = $('#v' + k).valueAsNumber
    return validate(tmp)
  }
  $('#edit').onclick = () => {
    if (live) return
    pause()
    $('#evolve').checked = false
    fillEditor(d)
    $('#editor').showModal()
    $('#editor').scrollTop = 0
  }
  $('#restore').onclick = () => fillEditor(defaults)
  $('#data').onsubmit = (e) => {
    e.preventDefault()
    if (live) return
    try {
      d = readEditor()
      used = 0
      save()
      panel()
      $('#editor').close()
      toast('已应用模拟数据')
    } catch (e) {
      $('#data .error').textContent = e.message
    }
  }
  $('#import').onclick = () => $('#file').click()
  $('#file').onchange = async (e) => {
    const f = e.target.files[0]
    if (!f) return
    try {
      if (f.size > 100000) throw Error('文件过大')
      fillEditor(validate(JSON.parse(await f.text())))
    } catch (err) {
      $('#data .error').textContent = '导入失败 · ' + err.message
    }
    e.target.value = ''
  }
  $('#export').onclick = () => {
    try {
      download(
        new Blob([JSON.stringify(readEditor(), null, 2)], {
          type: 'application/json',
        }),
        'telemetry.json',
      )
    } catch (e) {
      $('#data .error').textContent = e.message
    }
  }
  $('#source').onclick = () => {
    $('#example').textContent = JSON.stringify(
      {
        ...defaults,
        quality: 'good',
        timestamp: new Date().toISOString(),
        backwashFlow: 0,
        cipFlow: 0,
        drainFlow: 0,
        airFlow: 28.8,
      },
      null,
      2,
    )
    $('#schema').textContent = [...fields, ...valveFields]
      .map(([k, n, u]) => k + ' ' + n + ' (' + u + ')')
      .join(' · ')
    $('#remote .error').textContent = ''
    $('#adapter').showModal()
  }
  let request = 0
  function switchLocal() {
    ++token
    ++request
    clearTimeout(timer)
    live = false
    stale = ''
    d = readLocal()
    used = 0
    v = { ...d.valves }
    pause()
    panel()
    $('#adapter').close()
  }
  $('#local').onclick = switchLocal
  async function poll(url, id, initial) {
    const ac = new AbortController(),
      timeout = setTimeout(() => ac.abort(), 5500)
    try {
      const data = await sample(url, ac.signal)
      if (initial ? id !== request || !$('#adapter').open : id !== token) return
      if (initial) {
        clearTimeout(timer)
        id = ++token
        live = true
        pause()
        $('#evolve').checked = false
        $('#adapter').close()
      } else if (Date.parse(data.timestamp) < last)
        throw Error('收到乱序数据，等待下一次采集')
      last = Date.parse(data.timestamp)
      stale = ''
      d = data
      v = { ...d.valves }
      panel()
    } catch (err) {
      const msg = err.name === 'AbortError' ? '请求超时' : err.message
      if (initial) {
        if (id === request)
          $('#remote .error').textContent = '接入失败 · ' + msg
        return
      }
      if (id !== token) return
      stale = '数据异常 · ' + msg
      panel()
    } finally {
      clearTimeout(timeout)
    }
    if (live && id === token)
      timer = setTimeout(() => poll(url, id, false), 3000)
  }
  $('#adapter').onclose = () => request++
  $('#remote').onsubmit = (e) => {
    e.preventDefault()
    $('#remote .error').textContent = '正在校验数据…'
    poll($('#url').value, ++request, true)
  }
  if (location.hash === '#membrane') world.select('film')
  setupCalculator(() => d)
  panel()
  requestAnimationFrame(loop)
}
start().catch((e) => {
  $('#hint').textContent = '初始化失败 · ' + e.message
  console.error(e)
})

function setupCalculator(current) {
  const rows = [
    ['count', '计划洗车', '辆/日', 1e5, 80],
    ['litres', '单车总用水', 'L/辆', 1e4, 240],
    ['fresh', '单车目标补水', 'L/辆', 1e4, 40],
    ['capacity', '设计进水能力', 'm³/h', 1e4, 5],
    ['hours', '日有效运行', 'h', 24, 4],
    ['collect', '废水收集率', '%', 100, 95],
    ['yieldPct', '净产水率', '%', 100, 90],
  ]
  $('#params').innerHTML = inputList(rows, 'p')
  const reset = () => {
    for (const [k, , , , v] of rows) $('#p' + k).value = v
    update()
  }
  function update() {
    try {
      if (!$('#plan').checkValidity())
        throw Error('请填写有效参数，运行时间不能超过 24 小时。')
      const values = Object.fromEntries(
        rows.map(([k]) => [k, $('#p' + k).valueAsNumber]),
      )
      const r = plan(values),
        data = current()
      const summary = [
        ['预计日净产水', fmt(r.net, 2), 'm³'],
        ['需补新水', fmt(r.makeup, 2), 'm³'],
        ['新水节约率', fmt(r.saving, 1), '%'],
        ['按目标可供', r.served, '辆'],
        ['设备车次上限', r.cars, '辆'],
        ['所需运行时间', fmt(r.need, 2), 'h'],
      ]
      $('#result').innerHTML =
        '<div class="grid">' +
        summary
          .map(
            ([k, v, u]) =>
              '<div><small>' +
              k +
              '</small><br><b>' +
              v +
              '</b> ' +
              u +
              '</div>',
          )
          .join('') +
        '</div><p>日总用水 ' +
        fmt(r.demand, 2) +
        ' m³，回用目标 ' +
        fmt(r.required, 2) +
        ' m³，可收集 ' +
        fmt(r.source, 2) +
        ' m³。设备净产水上限 ' +
        fmt(r.limit, 2) +
        ' m³/日。</p><p>' +
        (r.shortage > 0.00001
          ? '尚缺 ' +
            fmt(r.shortage, 2) +
            ' m³，已计入新水。' +
            (r.insufficient
              ? '可回收水源不足，单靠延长运行时间无法补足。'
              : '可增加有效运行时间。')
          : '预计可满足回用目标。') +
        '</p><p>按今日净产水 ' +
        fmt(data.total, 2) +
        ' m³ 折算，可覆盖 ' +
        Math.floor(
          (data.total * 1000 + 1e-7) / (values.litres - values.fresh),
        ) +
        ' 辆的回用份额。</p>'
      $('#csv').disabled = false
      $('#csv').onclick = () =>
        download(
          new Blob(
            [
              '\uFEFF指标,数值,单位\r\n' +
                [
                  ...rows.map(([k, n, u]) => [n, values[k], u]),
                  ...summary,
                  ['日总用水', fmt(r.demand, 2), 'm³'],
                  ['回用目标', fmt(r.required, 2), 'm³'],
                  ['回用缺口', fmt(r.shortage, 2), 'm³'],
                ]
                  .map((r) => r.join(','))
                  .join('\r\n'),
            ],
            { type: 'text/csv;charset=utf-8' },
          ),
          '每日用水测算.csv',
        )
    } catch (e) {
      $('#result').textContent = e.message
      $('#csv').disabled = true
    }
  }
  $('#calc').onclick = () => {
    update()
    $('#calculator').showModal()
    $('#calculator').scrollTop = 0
  }
  $('#plan').oninput = update
  $('#plan').onsubmit = (e) => e.preventDefault()
  $('#sync').onclick = () => {
    $('#pcount').value = current().cars
    update()
  }
  $('#resetPlan').onclick = reset
  reset()
}
