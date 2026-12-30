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
  washPlan,
  washDefaults,
  washProfiles,
} from './process.js'
const metricIcons = [
  'M3 7h12m-3-3 3 3-3 3M3 12h6M3 17h9m-3-3 3 3-3 3M18 10q-4 5-4 7a4 4 0 0 0 8 0q0-2-4-7Z',
  'M4 19a10 10 0 1 1 16 0ZM12 14l5-6M5 13h2m-1-5 2 2m4-5v2m7 6h-2M11 14a1 1 0 1 0 2 0 1 1 0 1 0-2 0Z',
  'M12 2Q4 11 4 14a8 8 0 1 0 16 0Q20 11 12 2ZM8 14q0 3 3 4m3-5h.2M10 11h.2m4 6h.2',
  'M4 6c0-4 16-4 16 0S4 10 4 6Zm0 0v12c0 4 16 4 16 0V6M4 13c0 4 16 4 16 0',
  'M3 11l2-6h14l2 6v7H3Zm0 0h18M6 14h2m8 0h2M5 18v2m14-2v2',
]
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
    geometry = await get('assets/geometry.json'),
    lighting = await get('lighting.json').catch(() => null)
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
  const world = visual(
    geometry,
    (k) => {
      selected = k
      panel()
    },
    lighting,
  )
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
      'pit',
      '废水经过格栅，流入地下收集调节池。地坪上的提升泵 P0 通过吸水管抽取池水，送入混凝搅拌池。',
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
        ? d.mode === 'drain'
          ? '污泥经叠螺脱水。'
          : d.mode === 'stop'
            ? '模拟水泵与阀组均已停机。'
            : script[desc][3]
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
      .map(
        ([a, b, c], i) =>
          '<div><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="' +
          metricIcons[i] +
          '"/></svg><span>' +
          a +
          '<br><b>' +
          b +
          '</b> ' +
          c +
          '</span></div>',
      )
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
    if (dt < (document.body.classList.contains('rotating') ? 0.045 : 0.032)) {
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
  const operation = [
    ['bays', '洗车工位', '个', 1000],
    ['minutes', '单车耗时', '分钟', 1440],
    ['openingHours', '每日营业', 'h', 24],
    ['count', '计划洗车', '辆/日', 1e5],
    ['days', '年营业天数', '天', 366],
  ]
  const rates = [
    ['flow', '单工位流量', 'L/h', 1e6],
    ['makeupPct', '目标补水比例', '%', 100],
  ]
  const plant = [
    ['capacity', '设计进水能力', 'm³/h', 1e4],
    ['hours', '每日处理时长', 'h', 24],
    ['collect', '废水收集率', '%', 100],
    ['yieldPct', '净产水率', '%', 100],
  ]
  const rows = [...operation, ...rates, ...plant]
  const basis = $('#basis'),
    point = $('#point'),
    result = $('#result')
  $('#params').innerHTML = inputList(operation, 'p')
  $('#rates').innerHTML = inputList(rates, 'p')
  $('#plantParams').innerHTML = inputList(plant, 'p')
  $('#pdays').required = false
  $('#pdays').placeholder = '选填'
  for (const k of ['days', 'bays']) $('#p' + k).step = '1'
  for (const k of [
    'bays',
    'openingHours',
    'minutes',
    'flow',
    'capacity',
    'yieldPct',
  ])
    $('#p' + k).min = '0.0001'
  $('#pbays').min = 1
  washProfiles.forEach(([name], i) => basis.add(new Option(name, String(i))))
  $('#profiles').innerHTML = washProfiles
    .map(
      ([name, lo, hi, a, b, where], i) =>
        '<tr><td><button data-profile="' +
        i +
        '">' +
        name +
        '</button></td><td>' +
        lo +
        '–' +
        hi +
        '</td><td>' +
        a +
        '–' +
        b +
        '</td><td>' +
        where +
        '</td></tr>',
    )
    .join('')
  for (const b of all('[data-profile]'))
    b.onclick = () => {
      basis.value = b.dataset.profile
      point.value = '0.5'
      update()
      $('#calculator').scrollTop = 0
    }
  function reset() {
    basis.value = '-1'
    point.value = '0.5'
    for (const [k] of rows)
      $('#p' + k).value = k === 'days' ? '' : washDefaults[k]
    update()
  }
  function update() {
    const mode = Number(basis.value),
      custom = mode === -1
    $('#rates').hidden = !custom
    for (const [k] of rates) $('#p' + k).disabled = !custom
    point.hidden = custom
    $('#profileNote').textContent = custom
      ? '按工位流量 × 单车耗时计算。目标补水比例参考表中前五类洗车方式，实际补水还取决于回收效率。'
      : washProfiles[mode][5] +
        '。直排 ' +
        washProfiles[mode][1] +
        '–' +
        washProfiles[mode][2] +
        ' L/辆，回用后补水 ' +
        washProfiles[mode][3] +
        '–' +
        washProfiles[mode][4] +
        ' L/辆。'
    try {
      if (!$('#plan').checkValidity())
        throw Error(
          '请检查营业与设备参数。工位数、车次及天数需为整数，时长不超过 24 小时。',
        )
      const params = Object.fromEntries(
        rows.map(([k]) => [
          k,
          k === 'days' && !$('#pdays').value ? 0 : $('#p' + k).valueAsNumber,
        ]),
      )
      const calc = (count) =>
        washPlan({ ...params, count }, mode, Number(point.value))
      const r = calc(params.count)
      const summary = [
        ['日总用水', fmt(r.demand, 2), 'm³'],
        ['日净产水', fmt(r.net, 2), 'm³'],
        ['日补新水', fmt(r.makeup, 2), 'm³'],
        ['单车用水', fmt(r.litres, 2), 'L'],
        ['工位上限', r.slots, '辆/日'],
        ['新水节约率', fmt(r.saving), '%'],
      ]
      const scenarios = [...new Set([80, 90, 100, params.count])]
        .sort((a, b) => a - b)
        .map(calc)
      const indices = [
        '计划 / 辆',
        '可洗 / 辆',
        '用水 m³',
        '产水 m³',
        '补水 m³',
      ]
      const toRow = (x) => [
        x.requested,
        x.actual,
        fmt(x.demand, 2),
        fmt(x.net, 2),
        fmt(x.makeup, 2),
      ]
      const annual = r.annual
        ? ['年度总用水', '年度净产水', '年度补新水'].map((name, i) => [
            name,
            fmt([r.annual.demand, r.annual.net, r.annual.makeup][i], 2),
            'm³',
          ])
        : []
      result.innerHTML =
        '<h3>每日水量平衡 · ' +
        r.actual +
        ' 辆</h3><div class="grid">' +
        summary
          .map(
            ([label, value, unit]) =>
              '<div><small>' +
              label +
              '</small><br><b>' +
              value +
              '</b> ' +
              unit +
              '</div>',
          )
          .join('') +
        '</div>' +
        (r.unserved
          ? '<p class="caution">计划超出接待上限 ' +
            r.unserved +
            ' 辆，以下均按当日可完成车次计算。</p>'
          : '') +
        '<p>工位利用率 ' +
        fmt(r.utilization) +
        '% · 满负荷 ' +
        fmt(r.peak, 2) +
        ' m³/h · 全天满负荷用水 ' +
        fmt(r.fullLoad, 2) +
        ' m³</p>' +
        '<div class="tableWrap"><table><thead><tr>' +
        indices.map((x) => '<th>' + x + '</th>').join('') +
        '</tr></thead><tbody>' +
        scenarios
          .map(
            (x) =>
              '<tr class="' +
              (x.requested === params.count ? 'current' : '') +
              '">' +
              toRow(x)
                .map((z) => '<td>' + z + '</td>')
                .join('') +
              '</tr>',
          )
          .join('') +
        '</tbody></table></div>' +
        '<p>目标补水 ' +
        fmt(r.fresh, 2) +
        ' L/辆，预计实际补水 ' +
        (r.actual ? fmt((r.makeup * 1000) / r.actual, 2) : '—') +
        ' L/辆。' +
        (r.shortage > 1e-6
          ? '回用缺口 ' +
            fmt(r.shortage, 2) +
            ' m³ 已计入新水。' +
            (r.insufficient ? '可回收水量不足。' : '可增加处理时长。')
          : '可满足回用目标。') +
        '</p>' +
        (annual.length
          ? '<p>' +
            params.days +
            ' 天合计 · ' +
            annual.map(([label, v]) => label + ' ' + v + ' m³').join('，') +
            '</p>'
          : '') +
        '<details><summary>回用能力与今日产水对照</summary><p>可收集 ' +
        fmt(r.source, 2) +
        ' m³，回用目标 ' +
        fmt(r.required, 2) +
        ' m³，设备净产水上限 ' +
        fmt(r.limit, 2) +
        ' m³/日。水源充足时需运行 ' +
        fmt(r.need, 2) +
        ' h。按当前方案可完整覆盖 ' +
        r.served +
        ' 辆的回用需求。今日净产水 ' +
        fmt(current().total, 2) +
        ' m³ 可折算 ' +
        Math.floor((current().total * 1000 + 1e-7) / (r.litres - r.fresh)) +
        ' 辆的回用份额。</p></details>'
      $('#csv').disabled = false
      const csv = [
        ['指标', '数值', '单位'],
        [
          '用水依据',
          basis.selectedOptions[0].text,
          custom ? '' : point.selectedOptions[0].text,
        ],
        ...rows
          .filter(
            ([k]) => !$('#p' + k).disabled && (k !== 'days' || params.days),
          )
          .map(([k, label, unit]) => [label, params[k], unit]),
        ...summary,
        ['实际接待', r.actual, '辆'],
        ['工位利用率', fmt(r.utilization), '%'],
        ['满负荷流量', fmt(r.peak, 2), 'm³/h'],
        ['目标补水', fmt(r.fresh, 2), 'L/辆'],
        ['回用目标', fmt(r.required, 2), 'm³'],
        ['回用缺口', fmt(r.shortage, 2), 'm³'],
        ['设备净产水上限', fmt(r.limit, 2), 'm³/日'],
        ...annual,
        [],
        indices,
        ...scenarios.map(toRow),
        [],
        [
          '参考方式',
          '直排下限 L/辆',
          '直排上限 L/辆',
          '补水下限 L/辆',
          '补水上限 L/辆',
          '典型场景',
        ],
        ...washProfiles,
      ]
      $('#csv').onclick = () =>
        download(
          new Blob(['\uFEFF' + csv.map((row) => row.join(',')).join('\r\n')], {
            type: 'text/csv;charset=utf-8',
          }),
          '洗车用水测算.csv',
        )
    } catch (e) {
      result.textContent = e.message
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
