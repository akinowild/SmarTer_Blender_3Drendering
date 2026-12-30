// Data contract shared by the simulation, editor and read-only HTTP adapter.
export const valves = [
  ['fill', '补水阀', 'V01', [-5.61, 0.18, 1.19], [88, 226]],
  ['feed', '进水阀', 'V02', [-3.055, -0.78, 0.66], [139, 285]],
  ['return', '回流阀', 'V03', [1.826, -0.18, 2.534], [471, 168]],
  ['product', '产水阀', 'V04', [2.693, 0.415, 1.46], [541, 228]],
  ['backwash', '反洗阀', 'V05', [2.026, -0.098, 1.095], [485, 294]],
  ['drain', '排污阀', 'V06', [1.776, -0.31, 0.66], [452, 327]],
  ['cip', '清洗阀', 'V07', [-1.63, -1.55, 0.54], [252, 339]],
]
export const modes = {
  filter: ['加压过滤', 7, [0, 100, 75, 100, 0, 0, 0]],
  backwash: ['清水反洗', 9, [0, 0, 0, 0, 100, 100, 0]],
  flush: ['正向冲洗', 10, [0, 100, 0, 0, 0, 100, 0]],
  cip: ['循环清洗', 12, [0, 0, 0, 0, 0, 0, 100]],
  fill: ['原水补给', 5, [100, 0, 0, 0, 0, 0, 0]],
  stop: ['停机', 7, [0, 0, 0, 0, 0, 0, 0]],
}
export const fields = [
  ['feedLevel', '原水液位', '%', 100],
  ['cleanLevel', '产水液位', '%', 100],
  ['frequency', '进水泵频率', 'Hz', 60],
  ['productFlow', '产水流量', 'm³/h', 300],
  ['feedPressure', '进水压力', 'kPa', 2000],
  ['returnPressure', '回流压力', 'kPa', 2000],
  ['permeatePressure', '产水压力', 'kPa', 2000],
  ['turbidity', '产水浊度', 'NTU', 1000],
  ['backwashFlow', '反洗流量', 'm³/h', 300],
  ['cipFlow', '清洗流量', 'm³/h', 300],
  ['flushFlow', '正冲流量', 'm³/h', 300],
  ['fillFlow', '补水流量', 'm³/h', 300],
  ['fouling', '膜面污染程度', '%', 100],
  ['total', '累计产水', 'm³', 1e10],
]
export function preset(mode) {
  if (!Object.hasOwn(modes, mode)) throw Error('工况不在配置范围内')
  return Object.fromEntries(valves.map(([key], i) => [key, modes[mode][2][i]]))
}
export function validate(input, live = false, now = Date.now()) {
  if (!input || input.version !== 1) throw Error('需要版本为 1 的工况 JSON')
  const data = { version: 1, mode: input.mode, valves: preset(input.mode) }
  const number = (value, label, max) => {
    if (!Number.isFinite(value) || value < 0 || value > max)
      throw Error(label + ' 应为 0 至 ' + max + ' 的数字')
    return value
  }
  for (const [key, label, , max] of fields) data[key] = number(input[key], label, max)
  for (const [key, label] of valves) data.valves[key] = number(input.valves?.[key], label, 100)
  if (live) {
    if (input.quality !== 'good') throw Error('数据质量异常')
    const time = Date.parse(input.timestamp)
    if (
      !Number.isFinite(time) ||
      !/(Z|[+-]\d\d:\d\d)$/.test(input.timestamp) ||
      now - time > 15000 ||
      time - now > 5000
    )
      throw Error('采集时间缺失、过期或时钟异常')
    data.timestamp = input.timestamp
    data.quality = 'good'
  }
  return data
}
export function move(current, target, dt) {
  let moving = false
  for (const [key] of valves) {
    const diff = target[key] - current[key],
      amount = dt * 55
    current[key] = Math.abs(diff) <= amount ? target[key] : current[key] + Math.sign(diff) * amount
    if (current[key] !== target[key]) moving = true
  }
  return moving
}
export function status(value, target) {
  return value < target
    ? '开启中'
    : value > target
      ? '关闭中'
      : value === 0
        ? '已关'
        : value === 100
          ? '全开'
          : '调节'
}
export function calculate(d, v, live = false) {
  const { mode, frequency, feedLevel, cleanLevel } = d
  const filter = mode === 'filter',
    bw = mode === 'backwash',
    wash = mode === 'cip',
    rinse = mode === 'flush'
  const feed = v.feed / 100,
    ret = v.return / 100,
    prod = v.product / 100,
    b = v.backwash / 100,
    drain = v.drain / 100,
    c = v.cip / 100
  let issue = ''
  if (mode !== 'stop') {
    if (c && (feed || ret || prod || b || drain)) issue = '清洗回路未隔离'
    else if (b && (feed || prod || ret)) issue = '反洗与生产回路冲突'
    else if (filter && drain) issue = '排污阀未关闭'
    else if (rinse && (prod || ret)) issue = '正冲回路未隔离'
    else if ((filter || rinse) && feedLevel <= 8) issue = '原水罐低液位'
    else if (bw && cleanLevel <= 3.5) issue = '产水罐低液位'
    else if (filter && cleanLevel >= 99) issue = '产水罐高液位'
    else if ((filter || rinse) && !frequency) issue = '进水泵频率为零'
    else if ((filter || rinse) && !feed) issue = '进水阀关闭'
    else if (filter && !ret) issue = '回流阀关闭'
    else if ((rinse || bw) && !drain) issue = '排污阀关闭'
    else if (bw && !b) issue = '反洗阀关闭'
    else if (wash && !c) issue = '清洗阀关闭'
    else if (mode === 'fill' && !v.fill) issue = '补水阀关闭'
  }
  const running = !issue || live
  const speed = frequency / 42
  const supply = running && (filter || rinse) ? feed * speed : 0
  const factor = live ? 1 : supply ** 2
  const pin = d.feedPressure * factor,
    pout = d.returnPressure * factor * (live || !filter ? 1 : Math.min(1, ret / 0.75))
  const pp = d.permeatePressure * factor
  const diff = pin - pout,
    tmp = (pin + pout) / 2 - pp
  const q = live
    ? d.productFlow
    : filter && tmp > 0
      ? supply * prod * Math.min(1, ret / 0.75) * d.productFlow
      : 0
  const backQ = live ? d.backwashFlow : bw && running ? d.backwashFlow * Math.min(b, drain) : 0
  const cipQ = live ? d.cipFlow : wash && running ? d.cipFlow * c : 0
  const flushQ = live ? d.flushFlow : rinse && running ? d.flushFlow * supply * drain : 0
  const fillQ = live
    ? d.fillFlow
    : mode !== 'stop' && feedLevel < 100
      ? (d.fillFlow * v.fill) / 100
      : 0
  if (!issue && filter && !prod) issue = '产水阀关闭，停止产水'
  if (!issue && filter && tmp <= 0) issue = '跨膜压差不足'
  if (!issue && feedLevel >= 100 && v.fill) issue = '原水罐已满'
  if (
    live &&
    ((q > 0 && (!feed || !prod || !filter || !frequency)) ||
      (backQ > 0 && (!b || !drain || !bw)) ||
      (cipQ > 0 && (!c || !wash)) ||
      (flushQ > 0 && (!rinse || !feed || !drain)) ||
      (fillQ > 0 && !v.fill))
  )
    issue = '流量与阀位或工况不一致'
  const feedPump = (filter || rinse) && (live ? frequency > 0 : supply > 0)
  const reverse = bw && backQ > 0,
    flush = rinse && flushQ > 0,
    cip = wash && cipQ > 0
  return {
    issue,
    pin,
    pout,
    pp,
    diff,
    tmp,
    q,
    flux: (q * 1000) / 181.6,
    backQ,
    fillQ,
    cipQ,
    flushQ,
    feedPump,
    prod: filter && q > 0,
    prime: filter && feedPump && ret > 0 && !q,
    reverse,
    flush,
    cip,
    filling: fillQ > 0,
    waste: reverse || flush,
    active: feedPump || reverse || cip || fillQ > 0,
    blocked: 0,
    rate: Math.max(
      0.12,
      Math.min(
        3,
        (filter ? q || supply * 13 : bw ? backQ : wash ? cipQ : rinse ? flushQ : fillQ) / 25,
      ),
    ),
  }
}
export function integrate(d, r, dt) {
  d.total += (r.q * dt) / 3600
  d.feedLevel = Math.max(0, Math.min(100, d.feedLevel + ((r.fillQ - r.q - r.flushQ) * dt) / 154.8))
  d.cleanLevel = Math.max(0, Math.min(100, d.cleanLevel + ((r.q - r.backQ) * dt) / 122.4))
}
export function scriptPositions(s, r) {
  const v = preset('stop')
  if (s.k < 5 || s.alarm) return v
  if (r.filling) v.fill = s.inlet
  if (r.feedPump) v.feed = 100
  if (r.prime || r.prod) v.return = 75
  if (r.prod) {
    v.product = 100
    if (s.makeup) v.fill = 80
  }
  if (r.reverse) v.backwash = 100
  if (r.waste) v.drain = 100
  if (r.cip) v.cip = 100
  if (s.k === 8) {
    v.product = Math.round(100 * Math.max(0, 1 - s.t * 2))
    v.backwash = v.drain = Math.round(100 * Math.max(0, 2 * s.t - 1))
  }
  return v
}
export async function sample(url, signal) {
  const u = new URL(url)
  if (u.protocol !== 'https:' || u.username || u.password || u.hash)
    throw Error('请输入无凭据的 HTTPS 地址')
  const response = await fetch(u, {
    signal,
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw Error('接口返回 HTTP ' + response.status)
  return validate(await response.json(), true)
}
