import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  calculate,
  integrate,
  move,
  status,
  validate,
  preset,
  sample,
  modes,
} from '../web/src/telemetry.js'
const config = () =>
  JSON.parse(readFileSync(new URL('../web/telemetry.json', import.meta.url), 'utf8'))
const sampleData = () => ({
  ...config(),
  quality: 'good',
  timestamp: new Date().toISOString(),
  backwashFlow: 0,
  flushFlow: 0,
  cipFlow: 0,
  fillFlow: 0,
})
test('默认模拟工况的压力、通量与点位匹配', () => {
  const d = validate(config()),
    r = calculate(d, d.valves)
  assert.equal(r.tmp, 101)
  assert.equal(r.diff, 32)
  assert.equal(r.q, d.productFlow)
  assert.equal(r.flux, (r.q * 1000) / 181.6)
  assert.ok(r.prod && !r.reverse && !r.cip)
})
test('关闭产水阀，保留回流，反向调节至半开', () => {
  const d = config(),
    a = { ...d.valves }
  d.valves.product = 0
  assert.equal(status(a.product, 0), '关闭中')
  move(a, d.valves, 1)
  assert.equal(a.product, 45)
  assert.equal(calculate(d, a).q, d.productFlow * 0.45)
  move(a, d.valves, 1)
  assert.equal(a.product, 0)
  assert.ok(calculate(d, a).prime)
  assert.equal(calculate(d, a).q, 0)
  d.valves.product = 50
  move(a, d.valves, 1)
  assert.equal(calculate(d, a).q, d.productFlow / 2)
  assert.equal(status(a.product, 50), '调节')
})
test('六种预设回路分别生效', () => {
  const d = config()
  for (const [idx, mode] of Object.keys(modes).entries()) {
    d.mode = mode
    d.valves = preset(mode)
    const r = calculate(d, d.valves)
    const flows = [r.q, r.backQ, r.flushQ, r.cipQ, r.fillQ]
    assert.equal(
      flows.findIndex((x) => x > 0),
      idx === 5 ? -1 : idx,
    )
    assert.ok(flows.filter(Boolean).length <= 1)
  }
})
test('反洗与生产冲突、进水不足、产水罐满时禁止模拟产水', () => {
  for (const change of [
    { valves: { ...config().valves, backwash: 50 } },
    { feedLevel: 4 },
    { cleanLevel: 100 },
  ]) {
    const d = { ...config(), ...change }
    const r = calculate(d, d.valves)
    assert.ok(r.issue)
    assert.equal(r.q, 0)
  }
})
test('修改压力、频率、液位和流量后联动，水量按秒累计', () => {
  const d = config()
  d.feedPressure = 150
  d.productFlow = 22
  d.frequency = 21
  const r = calculate(d, d.valves)
  assert.equal(r.q, 11)
  assert.equal(r.pin, 37.5)
  integrate(d, r, 36)
  assert.equal(d.total, config().total + 0.11)
  assert.ok(d.feedLevel < config().feedLevel && d.cleanLevel > config().cleanLevel)
})
test('拒绝不完整、超范围、过期和低质量快照', () => {
  for (const value of [
    { feedLevel: 101 },
    { turbidity: -1 },
    { valves: {} },
    { frequency: '42' },
    { mode: '__proto__' },
    { productFlow: null },
  ]) {
    assert.throws(() => validate({ ...config(), ...value }))
  }
  for (const value of [
    { quality: 'bad' },
    { timestamp: new Date(0).toISOString() },
    { timestamp: null },
  ])
    assert.throws(() => validate({ ...sampleData(), ...value }, true))
})
test('只读接入使用实测流量，禁止不安全的接口地址', async (t) => {
  const d = sampleData()
  d.frequency = 37
  d.valves.product = 42
  d.productFlow = 17.7
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.credentials, 'omit')
    assert.equal(options.method ?? 'GET', 'GET')
    return Response.json(d)
  })
  const live = await sample('https://example.invalid/snapshot')
  const r = calculate(live, live.valves, true)
  assert.equal(r.q, 17.7)
  assert.equal(r.pin, 126)
  await assert.rejects(sample('http://example.invalid'))
  await assert.rejects(sample('https://foo:bar@example.invalid/'))
  assert.equal(fetch.mock.calls.length, 1)
})
