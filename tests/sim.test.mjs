import assert from 'node:assert/strict'
import test from 'node:test'
import { read, tick, init, toggle } from '../web/src/sim.js'

function advance(s, seconds) {
  for (let i = 0; i < seconds * 30; i++) tick(s, 1 / 30)
}
for (const speed of [0.5, 1, 2, 4]) {
  test('完整生产与清洗周期 · ' + speed + '×', () => {
    const s = init()
    s.speed = speed
    toggle(s, true)
    const seen = new Set()
    for (let t = 0; t < 7000; t++) {
      seen.add(s.k)
      tick(s, 1 / 30)
      assert.ok(s.level >= 0 && s.level <= 1.92001)
      if (s.k >= 4) assert.ok(s.x === -0.49 && s.y === -0.48)
      if (s.k === 11) assert.ok(read(s).reverse && !read(s).filtering)
      if (s.k === 15) break
    }
    assert.deepEqual(
      [...seen],
      Array.from({ length: 15 }, (_, i) => i),
    )
    assert.equal(s.k, 15)
    assert.ok(!s.run && s.volume > 0 && s.before > 0 && s.pressure * 0.56 * (1 - s.dirt) > s.before)
  })
}
test('关闭补水后低水位停止抽吸', () => {
  const s = init(8)
  s.makeup = false
  toggle(s)
  advance(s, 30)
  assert.ok(s.low && !s.run && s.level === 1.76)
  assert.equal(read(s).flow, 0)
})
test('达到设定水位后停止注水，随后手动排空', () => {
  const s = init(7)
  toggle(s)
  advance(s, 18)
  assert.ok(!s.run && s.level === 1.92)
  s.drain = true
  toggle(s)
  advance(s, 18)
  assert.equal(s.level, 0)
})
test('部分挂接后完成吊装，逐步进入注水', () => {
  const s = init(1)
  s.hooks = [0, 1, 0, 1]
  s.t = 0.5
  toggle(s)
  advance(s, 6)
  assert.ok(s.k === 2 && s.hooks.every(Boolean))
  for (let k = 2; k < 7; k++) {
    toggle(s)
    advance(s, 7)
    assert.equal(s.k, k + 1)
  }
  assert.equal(s.z, -1.798)
  assert.deepEqual(s.hooks, [0, 0, 0, 0])
})
test('暂停冻结监测读数，继续后恢复产水', () => {
  const s = init(8)
  toggle(s, true)
  advance(s, 3)
  s.run = false
  s.paused = true
  const values = read(s),
    volume = s.volume
  advance(s, 9)
  assert.deepEqual(read(s), values)
  assert.equal(s.volume, volume)
  toggle(s, true)
  advance(s, 1)
  assert.ok(s.volume > volume)
})
