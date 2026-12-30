// Deterministic demo only. SI units except pressures (kPa), flows (m³/h) and elapsed time (s).
export const steps = [
  [
    '挂接膜柱',
    '将两根吊索与 M01-04 的吊具连接。可逐根挂接，或点击下方按钮一次完成。',
    '挂接两根吊索',
    3,
  ],
  ['起升膜柱', '卷扬机带动吊具起升。用滑块控制高度，或自动升至转运位置。', '起升至转运位置', 3],
  ['移动行车', '调节小车横移和桥架纵移，接近 M01-04 工位时自动对准。', '自动对位', 5],
  ['下放就位', '沿定位线将膜柱下放到支承架，观察上下端头与相邻组件对齐。', '下放膜柱', 3],
  ['紧固与接管', '固定上下抱箍，接通两侧端头和产水支管，随后回收吊具。', '紧固并脱钩', 5],
  [
    '原水罐补水',
    '调节进水阀，观察 T-11 原水罐液位。达到演示目标 90% 时自动停止。',
    '打开进水阀',
    10,
  ],
  [
    '启动进水泵',
    '打开进水与回流通路，启动 P-01。原水由下端进入，浓水经上端返回原水罐。',
    '启动泵组',
    5,
  ],
  [
    '加压过滤',
    '调节泵频率，观察跨膜压差和流量。点击「膜芯」可查看透过膜壁的水流与颗粒截留。',
    '启动过滤',
    18,
  ],
  ['隔离产水', '关闭产水通路和进水泵，切换到反洗回路。', '切换反洗阀组', 3],
  [
    '清水反洗',
    'B-01 从产水罐取水，反向冲洗膜芯。橙色流线表示清洗水从膜外侧返回流道。',
    '启动反洗',
    9,
  ],
  ['正冲排污', '原水沿膜内流道带走松脱颗粒，冲洗水进入排放支路。', '正向冲洗', 6],
  ['接入清洗回路', '隔离生产管路，接入移动清洗罐和回流软管，建立独立循环。', '接入清洗装置', 4],
  [
    '化学循环清洗',
    '紫色流线表示清洗液在罐与膜组之间循环。强度仅用于演示污染变化。',
    '启动清洗循环',
    10,
  ],
  ['置换与漂洗', '停止循环，排出清洗液。用清水置换，演示结束后断开清洗装置。', '开始置换', 7],
  ['恢复产水', '重新接通产水支管，以相同工况对比清洗前后的模拟流量。', '恢复过滤', 7],
  ['本轮演示完成', '膜组已恢复产水。可以继续手动过滤，或进入故障演练。', '重新演示', 0],
  ['故障演练', '选择一种运行异常并触发，观察状态变化和模拟保护动作。', '注入故障', 9],
]
export const chapters = [0, 5, 7, 8, 11, 16]
export const titles = ['膜柱安装', '原水供给', '加压过滤', '清水反洗', '化学清洗', '故障演练']
export const chapter = (k) => chapters.findLastIndex((i) => i <= k)
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
export const ease = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t))
export const faults = [
  ['膜面污染', '膜面阻力增加，产水量下降。可切换至反洗，观察模拟恢复效果。', '转入反洗'],
  ['回流受阻', '进出口压差升高，泵组已模拟停机。解除阻塞后重新试运行。', '解除阻塞'],
  ['原水不足', '原水罐触发低液位保护，进水泵已停止。补水后可恢复。', '转入补水'],
]
export const names = ['左吊索', '右吊索']
export const targetX = -0.177,
  startX = -1.1,
  startY = -2.23
export function init(k = 0) {
  return {
    k,
    t: 0,
    speed: 1,
    run: false,
    auto: false,
    paused: false,
    clock: 0,
    elapsed: 0,
    slings: [k > 0 && k < 5 ? 1 : 0, k > 0 && k < 5 ? 1 : 0],
    x: k > 2 ? targetX : startX,
    y: k > 2 ? 0 : startY,
    feed: k <= 5 ? 0 : 0.9,
    clean: k < 8 ? 0.24 : 0.72,
    inlet: 80,
    hz: 42,
    makeup: true,
    strain: k === 8 ? 0.52 : k === 11 ? 0.39 : 0.09,
    strength: 80,
    back: 75,
    before: k === 8 ? 0.52 : k === 11 ? 0.39 : 0.09,
    afterBW: k === 11 ? 0.39 : null,
    total: 0,
    loss: 0,
    fault: 0,
    alarm: '',
    drain: false,
    lastTrip: null,
  }
}
export function position(s) {
  const { k, t, x, y } = s
  const z =
    k === 0
      ? 0.03
      : k === 1
        ? 0.03 + ease(t) * 0.76
        : k === 2
          ? 0.79
          : k === 3
            ? 0.79 * (1 - ease(t))
            : 0
  const lock = k > 4 ? 1 : k === 4 ? ease(t * 2) : 0
  const up = k > 4 ? 1 : k === 4 ? ease((t - 0.54) / 0.46) : 0
  return { x, y, z, lock, up }
}
export function capacity(hz, strain) {
  const pin = 155 * (hz / 50) ** 2
  const diff = pin * (0.17 + 0.22 * strain)
  const tmp = pin - diff / 2 - 9
  const flux = Math.max(0, tmp * 1.98 * (1 - strain))
  return { pin, diff, tmp, flux, q: (flux * 181.6) / 1000 }
}
export function read(s) {
  if (s.monitor) return s.monitor
  const { k, t, fault, alarm } = s,
    active = (s.run || s.paused) && !alarm
  const inj = k === 16 ? ease(t) : 0
  const blocked = fault === 1 ? inj : 0
  const normal = capacity(s.hz, s.strain)
  const prod = active && [7, 14, 16].includes(k),
    prime = active && k === 6
  const reverse = active && k === 9,
    flush = active && (k === 10 || (k === 13 && t >= 0.29 && t < 0.92)),
    cip = active && k === 12
  const ramp = prod ? (k === 16 ? 1 : clamp(s.elapsed / 1.7)) : prime ? ease(t) : 0
  const pin = (normal.pin + blocked * 60) * ramp
  const diff = normal.diff * ramp + blocked * 88 * ramp
  const tmp = prod ? Math.max(0, pin - diff / 2 - 9 * ramp) : 0
  const flux = prod ? normal.flux * ramp * (1 - 0.82 * blocked) : 0
  const q = (flux * 181.6) / 1000
  const backQ = reverse ? s.back * 0.34 : 0
  const filling = active && k === 5 && !s.drain
  const waste = active && ((k === 5 && s.drain) || reverse || flush || (k === 13 && t < 0.29))
  return {
    active,
    prod,
    prime,
    reverse,
    flush,
    cip,
    filling,
    waste,
    pin,
    diff,
    tmp,
    flux,
    q,
    backQ,
    feedPump: prod || prime || flush,
    blocked,
  }
}
export function advance(s) {
  if (s.k >= 15) return
  const k = s.k
  if (k === 0) s.slings = [1, 1]
  if (k === 2) {
    s.x = targetX
    s.y = 0
  }
  if (k === 4) s.slings = [0, 0]
  if (k === 5) s.feed = 0.9
  if (k === 7) s.before = s.strain
  if (k === 10) s.afterBW = s.strain
  s.k++
  s.elapsed = s.t = 0
  s.alarm = ''
  s.drain = s.paused = false
  if (s.k >= 15) s.auto = false
  s.run = s.auto
}
export function start(s, auto = false) {
  if (s.k === 15) Object.assign(s, init(), { speed: s.speed })
  if (s.alarm) return
  s.paused = false
  s.run = true
  s.auto = auto && s.k !== 16
  if (s.auto) {
    s.drain = false
    s.makeup = true
  }
  if (s.k === 7 && auto && s.t === 1) s.t = 0.75
}
export function pause(s) {
  s.paused = true
  s.run = false
}
export function stop(s) {
  s.paused = s.auto = s.run = false
}
export function gotoStage(s, k) {
  stop(s)
  s.drain = false
  s.lastTrip = null
  s.alarm = ''
  s.t = 0
  s.elapsed = 0
  if (k === 8 || k === 11) {
    if (s.k === 7 || s.k === 16) s.before = s.strain
  }
  if (k === 5) s.t = clamp(s.feed / 0.9)
  s.k = k
}
export function repair(s) {
  if (!s.alarm) return
  const reason = s.alarm
  if (reason === '原水不足') {
    gotoStage(s, 5)
    s.makeup = true
  } else if (reason === '膜面污染') {
    gotoStage(s, 8)
  } else if (reason === '产水罐低液位') {
    s.clean = 0.72
    gotoStage(s, 8)
  } else if (reason === '产水罐已满') {
    s.clean = 0.28
    gotoStage(s, 7)
  } else gotoStage(s, 7)
}
function trip(s, msg) {
  s.lastTrip = read(s)
  stop(s)
  s.alarm = msg
}
export function tick(s, dt) {
  if (!s.run || dt <= 0) return
  dt *= s.speed
  s.clock += dt
  s.elapsed += dt
  const k = s.k
  if (k === 5) {
    s.feed = clamp(s.feed + dt * (s.drain ? -0.12 : 0.001125 * s.inlet), 0, 0.9)
    s.t = s.feed / 0.9
    if (s.drain && !s.feed) {
      stop(s)
      s.drain = false
    }
    if (!s.drain && s.feed === 0.9) advance(s)
    return
  }
  let t = (s.t = clamp(s.t + dt / steps[k][3]))
  if (k === 0) s.slings = s.slings.map((h, i) => Math.max(h, ease(t * 2 - i)))
  if (k === 2) {
    const move = (v, to, rate) =>
      Math.abs(to - v) < rate * dt + 0.00001 ? to : v + Math.sign(to - v) * rate * dt
    s.x = move(s.x, targetX, 0.48)
    s.y = move(s.y, 0, 0.51)
    s.t = clamp(1 - Math.hypot(s.x - targetX, s.y) / 2.42)
    if (s.x === targetX && s.y === 0) advance(s)
    return
  }
  if (k === 4) s.slings.fill(1 - ease((t - 0.38) * 6.25))
  if (k === 16) {
    if (s.fault === 0) s.strain = 0.09 + 0.73 * ease(t)
    if (s.fault === 2) s.feed = 0.9 - 0.82 * ease(t)
    if (t >= 1) {
      trip(s, faults[s.fault][0])
      return
    }
  }
  const r = read(s)
  if (r.prod) {
    const q = (r.q * dt) / 300
    s.total += q
    s.clean = clamp(s.clean + q / 3.4)
    if (!s.makeup && k !== 16) s.feed = clamp(s.feed - q / 4.3)
    if (k !== 16) s.strain = clamp(s.strain + q * (k === 7 ? 0.21 : 0.02), 0, 0.83)
    if (s.feed <= 0.08) {
      trip(s, '原水不足')
      return
    }
    if (s.clean >= 0.99) {
      if (s.auto || k === 14) s.clean = 0.88
      else {
        trip(s, '产水罐已满')
        return
      }
    }
  }
  if (k === 7 && !s.auto) return
  if (r.reverse) {
    const q = (r.backQ * dt) / 300
    s.clean = clamp(s.clean - q / 3.4)
    s.loss += q
    s.strain = Math.max(0.055, s.strain * Math.exp(-dt * s.back * 0.00087))
    if (s.clean <= 0.035) {
      trip(s, '产水罐低液位')
      return
    }
  }
  if (r.flush) s.feed = clamp(s.feed - 0.009 * dt)
  if (r.cip) s.strain = Math.max(0.025, s.strain * Math.exp(-dt * s.strength * 0.0027))
  if (t >= 1) advance(s)
}
