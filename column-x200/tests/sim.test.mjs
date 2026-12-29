import test from 'node:test'
import assert from 'node:assert/strict'
import {
  init,
  start,
  pause,
  read,
  tick,
  repair,
  position,
  targetX,
  faults,
  capacity,
  gotoStage,
} from '../web/src/sim.js'
function run(s, duration) {
  for (let i = 0; i < Math.round(duration * 40); i++) tick(s, 0.025)
}
for (const speed of [0.5, 1, 2, 4])
  test('连续播放 15 步 ×' + speed, () => {
    const s = init(),
      states = new Set()
    s.speed = speed
    start(s, true)
    for (let i = 0; i < 14000 && s.run; i++) {
      states.add(s.k)
      if (s.k >= 3) {
        assert.equal(s.x, targetX)
        assert.equal(s.y, 0)
      }
      if (s.k >= 5) assert.equal(position(s).lock, 1)
      const r = read(s)
      assert.ok(Number.isFinite(r.q) && Number.isFinite(r.tmp))
      assert.ok(s.feed >= 0 && s.feed <= 1 && s.clean >= 0 && s.clean <= 1)
      assert.ok(+r.prod + +r.cip + +r.reverse <= 1)
      tick(s, 0.025)
    }
    assert.deepEqual(
      [...states],
      Array.from({ length: 15 }, (_, i) => i),
    )
    assert.equal(s.k, 15)
    assert.equal(s.alarm, '')
    assert.ok(s.total > 0 && s.loss > 0 && s.before > s.afterBW && s.afterBW > s.strain)
    assert.ok(capacity(s.hz, s.strain).q > capacity(s.hz, s.before).q)
    start(s, true)
    assert.equal(s.k, 0)
    assert.equal(s.total, 0)
    assert.equal(s.speed, speed)
  })
test('吊索、起升及偏移纠正', () => {
  const s = init()
  start(s)
  run(s, 4)
  assert.deepEqual(s.slings, [1, 1])
  assert.equal(s.k, 1)
  assert.ok(!s.run)
  start(s)
  run(s, 4)
  assert.equal(position(s).z, 0.79)
  s.x = 0.35
  s.y = -2.38
  start(s)
  run(s, 6)
  assert.equal(s.k, 3)
  assert.equal(s.x, targetX)
  assert.equal(s.y, 0)
  assert.equal(position(s).z, 0.79)
})
test('补水、暂停、排水和自动停止', () => {
  const s = init(5)
  start(s)
  run(s, 3)
  pause(s)
  const snapshot = structuredClone(s)
  run(s, 3)
  assert.deepEqual(s, snapshot)
  s.drain = true
  start(s)
  run(s, 4)
  assert.equal(s.feed, 0)
  assert.ok(!s.run)
  s.inlet = 20
  start(s)
  run(s, 42)
  assert.equal(s.k, 6)
  assert.equal(s.feed, 0.9)
})
test('手动过滤可持续运行，切换反洗时产水隔离', () => {
  const s = init(7)
  start(s)
  run(s, 19)
  assert.equal(s.k, 7)
  const q = read(s).q
  s.hz = 50
  assert.ok(read(s).q > q)
  pause(s)
  const saved = structuredClone(s)
  run(s, 2)
  assert.deepEqual(s, saved)
  gotoStage(s, 8)
  start(s)
  run(s, 4)
  assert.equal(s.k, 9)
  const water = s.clean
  start(s)
  run(s, 1)
  assert.ok(read(s).reverse && s.clean < water)
  assert.equal(read(s).q, 0)
})
test('罐满和反洗液位保护', () => {
  const s = init(7)
  s.clean = 0.986
  start(s)
  run(s, 1)
  assert.equal(s.alarm, '产水罐已满')
  repair(s)
  assert.equal(s.k, 7)
  gotoStage(s, 9)
  s.clean = 0.036
  start(s)
  run(s, 1)
  assert.equal(s.alarm, '产水罐低液位')
  repair(s)
  assert.equal(s.k, 8)
  assert.equal(s.clean, 0.72)
})
for (const [fault, [label]] of faults.entries())
  test('独立演练、停机快照和复位 · ' + label, () => {
    const s = init(16)
    s.fault = fault
    start(s, true)
    const ref = read(s)
    run(s, 10)
    assert.equal(s.alarm, label)
    assert.equal(read(s).q, 0)
    assert.ok(!s.run)
    if (!fault) assert.ok(s.lastTrip.q < ref.q * 0.5)
    if (fault === 1) assert.ok(s.lastTrip.diff > ref.diff * 2)
    if (fault === 2) assert.ok(s.feed < 0.09)
    start(s)
    assert.ok(!s.run)
    repair(s)
    assert.equal(s.k, [8, 7, 5][fault])
    assert.equal(s.alarm, '')
    assert.equal(s.lastTrip, null)
    start(s, true)
    run(s, 110)
    assert.equal(s.k, 15)
  })
