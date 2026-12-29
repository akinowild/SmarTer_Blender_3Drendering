// Deterministic illustrative simulator. Distances in metres, flow in m³/h.
// Process time is compressed by 120, independently of the presentation speed.
export const steps = [
  [
    '安装定位支架',
    '将定位支架装入 01 号膜池的 A21 工位。切到池内视角可查看底脚。',
    '安装支架',
    2.6,
  ],
  ['挂接四根吊索', '点击四个吊点逐一挂接钢索，也可以一次完成挂接。', '全部挂接', 3.2],
  ['起升膜塔', '控制卷扬机，吊梁与膜塔将一起上升。', '起升到转运高度', 3],
  ['横移对位', '移动小车和桥架，让膜塔中心对准青色定位框。', '自动对位', 4.3],
  ['下放就位', '沿定位框下放膜塔，观察底脚与导轨接合。', '下放至支架', 5],
  ['锁定并脱钩', '锁定底脚，松开四根吊索并收回吊梁。', '锁定并收绳', 4],
  ['接通集水管', '连接两侧产水支管，完成膜塔安装。', '连接管路', 2.4],
  ['膜池注水', '开启进水阀，观察水面上升。达到演示水位后自动关阀。', '开启进水', 12],
  ['负压抽吸', '启动产水泵。青色流线显示水穿过膜片、汇入集水管的方向。', '启动抽吸', 16],
  ['停止产水', '关闭产水泵，切换至清洗回路。', '停泵隔离', 2],
  ['曝气擦洗', '池底气泡沿膜片间隙上升，带走膜面附着物。', '开启曝气', 7],
  ['清水反洗', '反洗水从产水管反向进入膜塔，由膜内流向膜外。', '启动反洗', 7],
  ['排水与喷淋', '降低液位，打开绿色支管喷淋，冲走残留物。', '排水喷淋', 8],
  ['排污与补水', '排走剩余冲洗水，再注入新水至演示水位。', '排污并补水', 11],
  ['恢复过滤', '恢复抽吸，对比清洗前后的模拟产水流量。', '恢复产水', 6],
  ['演示完成', '膜塔已安装，清洗周期结束。可以继续过滤或重新体验任一环节。', '重新演示', 0],
]
export const chapters = [0, 7, 8, 9]
export const chapter = (k) => (k < 7 ? 0 : k < 8 ? 1 : k < 9 ? 2 : 3)
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
export const ease = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t))
export function init(k = 0) {
  return {
    k,
    t: 0,
    run: false,
    auto: false,
    paused: false,
    speed: 1,
    clock: 0,
    hooks: [0, 0, 0, 0].map(() => +(k > 1 && k < 6)),
    x: k > 3 ? -0.49 : -1.05,
    y: k > 3 ? -0.48 : -2.22,
    z: k > 4 ? -1.798 : k > 2 ? 0.98 : 0.16,
    level: k > 7 ? 1.92 : 0,
    rate: 80,
    pressure: 25,
    volume: 0,
    dirt: k >= 9 ? 0.48 : 0.08,
    air: true,
    makeup: true,
    intensity: 80,
    drain: false,
    low: false,
    before: k === 9 ? 7.28 : 0,
    elapsed: 0,
  }
}
export function read(s) {
  const { k, t, level, clock, dirt } = s,
    run = s.run || s.paused
  const filtering = (k === 8 || k === 14) && run
  const factor = k === 8 ? clamp(s.elapsed / 1.4) : k === 14 ? clamp(t * 6) : 0
  const pressure = filtering ? s.pressure * factor : k === 9 && run ? s.pressure * (1 - t) : 0
  const flow = filtering ? pressure * 0.56 * (1 - dirt) : 0
  const reverse = k === 11 && run,
    air = run && (k === 10 || (filtering && s.air)),
    spray = k === 12 && run && t > 0.29
  const filling =
    run && ((k === 7 && !s.drain) || (k === 13 && t > 0.26) || (filtering && s.makeup))
  const draining = run && ((k === 7 && s.drain) || k === 12 || (k === 13 && t < 0.26))
  return { pressure, flow, reverse, air, spray, filling, draining, filtering }
}
export function next(s) {
  const k = s.k
  if (k === 15) {
    Object.assign(s, init(), { speed: s.speed })
    return
  }
  if (k === 1) s.hooks.fill(1)
  if (k === 2) s.z = 0.98
  if (k === 3) {
    s.x = -0.49
    s.y = -0.48
  }
  if (k === 4) s.z = -1.798
  if (k === 5) s.hooks.fill(0)
  if (k === 7 || k === 13) s.level = 1.92
  if (k === 12) s.startDrain = s.level
  if (k === 8) s.before = s.pressure * 0.56 * (1 - s.dirt)
  s.paused = false
  s.k++
  s.t = 0
  s.elapsed = 0
  s.drain = false
  s.low = false
  if (s.k === 15) s.auto = false
  s.run = s.auto
}
export function toggle(s, auto = false) {
  if (s.k === 15) next(s)
  s.paused = false
  s.auto = auto
  if (auto) {
    s.drain = false
    s.makeup = true
  }
  if (s.k === 1)
    s.hooks.forEach((h, i) => {
      if (h < 1) s.t = Math.min(s.t, i / 4)
    })
  s.run = true
}
export function tick(s, dt) {
  if (!s.run) return
  dt *= s.speed
  s.clock += dt
  s.elapsed += dt
  const k = s.k
  if (k === 7) {
    s.level = clamp(s.level + dt * (s.drain ? -0.19 : 0.002 * s.rate), 0, 1.92)
    s.t = s.level / 1.92
    if (s.drain && s.level === 0) s.drain = s.run = false
    if (s.level >= 1.92 && !s.drain) {
      s.run = false
      if (s.auto) next(s)
    }
    return
  }
  if (k === 8 || k === 14) {
    const { flow } = read(s),
      q = (flow * dt) / 30
    s.volume += q
    if (!s.makeup) s.level -= q / 11.36
    s.dirt = clamp(s.dirt + q * (s.air ? 0.068 : 0.11), 0, 0.82)
    if (s.level < 1.76) {
      s.level = 1.76
      s.low = true
      s.run = s.auto = false
      return
    }
  }
  if (k === 8 && !s.auto) {
    s.t = clamp(s.elapsed / 16)
    return
  }
  let t = (s.t = clamp(s.t + dt / steps[k][3]))
  if (k === 1) {
    s.hooks.forEach((v, i) => (s.hooks[i] = Math.max(v, ease(4 * t - i))))
  }
  if (k === 2) s.z = 0.16 + 0.82 * ease(t)
  if (k === 3) {
    const move = (v, target) => v + clamp(target - v, -dt * 0.54, dt * 0.54)
    s.x = move(s.x, -0.49)
    s.y = move(s.y, -0.48)
    if (s.x === -0.49 && s.y === -0.48) {
      next(s)
      return
    }
    return
  }
  if (k === 4) s.z = 0.98 - 2.778 * ease(t)
  if (k === 5) s.hooks = s.hooks.map((h) => Math.min(h, 1 - ease((t - 0.12) * 4)))
  if (k === 10 || k === 11 || k === 12) {
    s.dirt = Math.max(0.03, s.dirt * Math.exp(-dt * s.intensity * 0.00165))
    if (k === 11) s.level = Math.min(1.92, s.level + dt * 0.013)
    if (k === 12) s.level = 1.92 - 1.5 * clamp(t / 0.8)
  }
  if (k === 13) s.level = t < 0.26 ? s.startDrain * (1 - t / 0.26) : (1.92 * (t - 0.26)) / 0.74
  if (t >= 1) next(s)
}
