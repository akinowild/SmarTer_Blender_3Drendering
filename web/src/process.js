export const valves = [
  ['inlet', '进水阀', 'V1'],
  ['product', '产水阀', 'V2'],
  ['backwash', '反洗阀', 'V3'],
  ['spray', '喷淋阀', 'V4'],
  ['air', '进气阀', 'V5'],
  ['vent', '排气阀', 'V7'],
  ['drain', '排污阀', 'V6'],
  ['cip', '清洗阀', 'V8'],
]
export const modes = {
  reuse: ['循环洗车', [100, 100, 0, 100, 80, 0, 0, 0]],
  fill: ['进水排气', [100, 0, 0, 0, 0, 100, 0, 0]],
  filter: ['抽吸过滤', [100, 100, 0, 0, 80, 0, 0, 0]],
  backwash: ['气水反洗', [0, 0, 100, 0, 100, 0, 100, 0]],
  cip: ['化学清洗', [0, 0, 0, 0, 0, 0, 0, 100]],
  drain: ['排泥脱水', [0, 0, 0, 0, 0, 0, 100, 0]],
  stop: ['停机', [0, 0, 0, 0, 0, 0, 0, 0]],
}
export const fields = [
  ['feedLevel', '膜池液位', '%', 100],
  ['cleanLevel', '回用箱液位', '%', 100],
  ['frequency', '抽吸泵频率', 'Hz', 60],
  ['tmp', '跨膜压差', 'kPa', 200],
  ['productFlow', '产水流量', 'm³/h', 100],
  ['turbidity', '产水浊度', 'NTU', 1000],
  ['total', '今日净产水', 'm³', 1e6],
  ['cars', '今日洗车', '辆', 1e5],
  ['backwashFlow', '反洗流量', 'm³/h', 100],
  ['sprayFlow', '喷淋流量', 'm³/h', 100],
  ['feedFlow', '预处理进水', 'm³/h', 100],
  ['cipFlow', '清洗流量', 'm³/h', 100],
  ['drainFlow', '排污流量', 'm³/h', 100],
  ['airFlow', '曝气量', 'm³/h', 1000],
  ['uv', '紫外灯状态', '0 关 / 1 开', 1],
  ['fouling', '膜污染程度', '%', 100],
]

export function preset(mode) {
  if (typeof mode !== 'string' || !Object.hasOwn(modes, mode))
    throw Error('工况不在配置范围内')
  return Object.fromEntries(valves.map(([key], i) => [key, modes[mode][1][i]]))
}
export function validate(input, live = false, now = Date.now()) {
  if (!input || input.version !== 1) throw Error('需要版本为 1 的工况 JSON')
  const data = { version: 1, mode: input.mode, valves: preset(input.mode) }
  const number = (value, label, max) => {
    if (!Number.isFinite(value) || value < 0 || value > max)
      throw Error(label + ' 应为 0 至 ' + max + ' 的数字')
    return value
  }
  for (const [key, label, , max] of fields)
    data[key] = number(input[key], label, max)
  for (const [key, label] of valves)
    data.valves[key] = number(input.valves?.[key], label, 100)
  if (!Number.isInteger(data.cars) || !Number.isInteger(data.uv))
    throw Error('洗车数和紫外状态需填整数')
  if (live) {
    if (input.quality !== 'good') throw Error('数据质量异常')
    const time = Date.parse(input.timestamp)
    if (
      typeof input.timestamp !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(input.timestamp) ||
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
    current[key] =
      Math.abs(diff) <= amount
        ? target[key]
        : current[key] + Math.sign(diff) * amount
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
export async function sample(url, signal) {
  const u = new URL(url)
  if (u.protocol !== 'https:' || u.username || u.password || u.hash || u.search)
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
export function measure(d, v, live = false) {
  const { feedLevel: F, cleanLevel: C, frequency: hz } = d
  const stop = d.mode === 'stop',
    flow = (key, k) => (stop ? 0 : (d[key] * v[k]) / 100)
  let alarm = ''
  if (v.cip && (v.product || v.inlet || v.spray || v.drain || v.backwash))
    alarm = '清洗回路需独立隔离'
  else if (v.backwash && (v.product || v.inlet || v.spray))
    alarm = '反洗与生产回路冲突'
  else if (v.product && (v.drain || v.vent))
    alarm = '产水前请关闭排污阀、排气阀'
  else if (v.backwash && (!v.air || !v.drain))
    alarm = '反洗需开启进气阀和排污阀'
  const block = !!alarm
  let product =
    F > 10 && C < 99 && !block && d.uv
      ? (flow('productFlow', 'product') * hz) / 42
      : 0
  let feed = F < 99 && !block ? flow('feedFlow', 'inlet') : 0
  let spray = C > 3 && !block ? flow('sprayFlow', 'spray') : 0
  let bw =
    C > 3 && !block ? (flow('backwashFlow', 'backwash') * v.drain) / 100 : 0
  let air = flow('airFlow', 'air'),
    cip = !block ? flow('cipFlow', 'cip') : 0
  if (!alarm && !stop) {
    if (!d.uv && v.product) alarm = '紫外灯关闭，暂停向回用箱送水'
    else if (F <= 10 && v.product) alarm = '膜池低液位，请先补水'
    else if (C >= 99 && v.product) alarm = '回用箱高液位，暂停产水'
    else if (C <= 3 && (v.spray || v.backwash)) alarm = '回用箱低液位，暂停取水'
    else if (v.product && !hz) alarm = '抽吸泵未启动'
    else if (d.tmp > 45 && v.product)
      alarm = '压差偏高，请检查膜污染（演示阈值）'
  }
  if (live) {
    ;({
      productFlow: product,
      feedFlow: feed,
      sprayFlow: spray,
      backwashFlow: bw,
      airFlow: air,
      cipFlow: cip,
    } = d)
    if (
      (product && !v.product) ||
      (feed && !v.inlet) ||
      (spray && !v.spray) ||
      (bw && !v.backwash) ||
      (cip && !v.cip) ||
      (air && !v.air) ||
      (d.drainFlow && !v.drain) ||
      (stop && (d.drainFlow || product || feed || spray || bw || air || cip))
    )
      alarm = '流量与阀位或工况不一致'
    if (alarm) alarm = '实测提示 · ' + alarm
  }
  return {
    product,
    feed,
    spray,
    bw,
    air,
    cip,
    tmp: live ? d.tmp : product ? (d.tmp * hz) / 42 : 0,
    alarm,
    drain: live
      ? d.drainFlow
      : !stop && v.drain && !block && !v.cip && F > 1
        ? bw || flow('drainFlow', 'drain')
        : 0,
  }
}
export function integrate(d, q, seconds) {
  const h = seconds / 3600,
    limit = (x) => Math.max(0, Math.min(100, x))
  d.feedLevel = limit(
    d.feedLevel + (((q.feed - q.product + q.bw - q.drain) * h) / 20) * 100,
  )
  d.cleanLevel = limit(
    d.cleanLevel + (((q.product - q.spray - q.bw) * h) / 8) * 100,
  )
  d.total = Math.max(0, d.total + (q.product - q.bw) * h)
  d.fouling = limit(d.fouling + h * (q.product * 0.8 - q.bw * 8 - q.cip * 24))
}
export function plan({
  count,
  litres,
  fresh,
  capacity,
  hours,
  collect,
  yieldPct,
}) {
  if (
    ![count, litres, fresh, capacity, hours, collect, yieldPct].every(
      Number.isFinite,
    ) ||
    count < 0 ||
    !Number.isInteger(count) ||
    litres <= 0 ||
    fresh < 0 ||
    fresh >= litres ||
    capacity <= 0 ||
    hours < 0 ||
    hours > 24 ||
    collect < 0 ||
    collect > 100 ||
    yieldPct <= 0 ||
    yieldPct > 100
  )
    throw Error('请检查参数，单车补水应小于单车用水')
  const demand = (count * litres) / 1000,
    required = (count * (litres - fresh)) / 1000,
    source = (demand * collect) / 100,
    rate = (capacity * yieldPct) / 100,
    limit = rate * hours,
    available = Math.min(limit, (source * yieldPct) / 100),
    net = Math.min(required, available),
    need = required / rate
  return {
    demand,
    required,
    source,
    rate,
    limit,
    available,
    net,
    need,
    makeup: demand - net,
    shortage: required - net,
    saving: demand ? (100 * net) / demand : 0,
    cars: Math.floor((limit * 1000 + 1e-7) / (litres - fresh)),
    served: Math.floor((net * 1000 + 1e-7) / (litres - fresh)),
    insufficient: (source * yieldPct) / 100 + 1e-8 < required,
  }
}

// Litres per wash, followed by make-up litres per wash, from the supplied table.
export const washProfiles = [
  ['手工高压普洗', 100, 150, 10, 15, '社区门店、小型汽修厂'],
  ['手工精细洗车', 150, 200, 15, 20, '汽车美容、高端精洗店'],
  ['龙门往复式自动洗车', 120, 180, 12, 18, '连锁品牌、加油站配套洗车'],
  ['隧道式连续自动洗车', 150, 200, 15, 20, '大型商圈、车流密集的核心站点'],
  ['无人自助洗车', 80, 120, 8, 12, '社区、园区 24 小时自助点'],
  ['重型货车 / 工程车', 200, 300, 30, 50, '物流园、港口、矿区、厂区入口'],
]
export const washDefaults = {
  bays: 4,
  flow: 200,
  minutes: 20,
  openingHours: 10,
  count: 90,
  makeupPct: 10,
  capacity: 5,
  hours: 4,
  collect: 95,
  yieldPct: 90,
  days: 0,
}
export function washPlan(values, profile = -1, point = 0.5) {
  const { bays, flow, minutes, openingHours, count, makeupPct, days } = values
  if (
    !Number.isInteger(bays) ||
    bays <= 0 ||
    !Number.isFinite(minutes) ||
    minutes <= 0 ||
    !(openingHours > 0 && openingHours <= 24) ||
    !Number.isFinite(openingHours) ||
    !Number.isInteger(days) ||
    days < 0 ||
    days > 366
  )
    throw Error('工位数、洗车时长及营业时长应大于零，年营业天数最多为 366 天。')
  if (
    !Number.isInteger(profile) ||
    profile < -1 ||
    profile >= washProfiles.length ||
    ![0, 0.5, 1].includes(point)
  )
    throw Error('请选择有效的用水依据。')
  let litres, fresh
  if (profile === -1) {
    if (
      !Number.isFinite(flow) ||
      flow <= 0 ||
      !Number.isFinite(makeupPct) ||
      makeupPct < 0 ||
      makeupPct >= 100
    )
      throw Error(
        '工位流量应大于 0，目标补水比例应在 0% 至 100% 之间且小于 100%。',
      )
    litres = (flow * minutes) / 60
    fresh = (litres * makeupPct) / 100
  } else {
    const [, lo, hi, lowFresh, highFresh] = washProfiles[profile]
    litres = lo + (hi - lo) * point
    fresh = lowFresh + (highFresh - lowFresh) * point
  }
  const slots = bays * Math.floor((openingHours * 60 + 1e-8) / minutes)
  const peak = (bays * litres * 60) / (1000 * minutes)
  const offered = plan({ ...values, litres, fresh })
  const actual = Math.min(count, slots)
  const result =
    actual === count
      ? offered
      : plan({ ...values, count: actual, litres, fresh })
  return {
    ...result,
    litres,
    fresh,
    peak,
    slots,
    actual,
    requested: count,
    unserved: count - actual,
    fullLoad: peak * openingHours,
    utilization: ((actual * minutes) / (60 * openingHours * bays)) * 100,
    annual: days
      ? {
          demand: result.demand * days,
          net: result.net * days,
          makeup: result.makeup * days,
        }
      : null,
  }
}
