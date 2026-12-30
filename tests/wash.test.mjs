import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import {
  valves,
  validate,
  measure,
  preset,
  integrate,
  plan,
  move,
  sample,
  status,
} from '../web/src/process.js'
const read = (k) => readFileSync(new URL('../web/' + k, import.meta.url))
const data = () => validate(JSON.parse(read('telemetry.json')))
const ref = {
  count: 80,
  litres: 240,
  fresh: 40,
  capacity: 5,
  hours: 4,
  collect: 95,
  yieldPct: 90,
}
const match = (x, y) => assert.ok(Math.abs(x - y) < 1e-7)
test('资料编号与预设', () => {
  assert.deepEqual(data().valves, preset('reuse'))
  assert.equal(valves.find((a) => a[0] === 'vent')[2], 'V7')
  assert.equal(valves.find((a) => a[0] === 'drain')[2], 'V6')
  assert.equal(preset('drain').drain, 100)
  assert.equal(preset('fill').vent, 100)
})
test('阀位和产水', () => {
  let d = data(),
    v = { ...d.valves }
  d.valves.product = 0
  move(v, d.valves, 1)
  assert.equal(status(v.product, 0), '关闭中')
  match(measure(d, v).product, 4.5 * 0.45)
  move(v, d.valves, 1)
  assert.equal(measure(d, v).product, 0)
  assert.equal(measure(d, { ...v, product: 50 }).product, 2.25)
})
test('停止和关喷淋', () => {
  let d = data()
  assert.equal(measure(d, { ...d.valves, spray: 0 }).spray, 0)
  assert.equal(measure({ ...d, mode: 'stop' }, d.valves).product, 0)
})
test('低液位和 UV 保护', () => {
  let d = data()
  for (const p of [
    { feedLevel: 3 },
    { cleanLevel: 100 },
    { uv: 0 },
    { frequency: 0 },
  ])
    assert.equal(measure({ ...d, ...p }, d.valves).product, 0)
})
test('反洗隔离和耗水', () => {
  let d = data()
  d.mode = 'backwash'
  const v = preset(d.mode),
    q = measure(d, v)
  assert.equal(q.product, 0)
  assert.equal(q.bw, 6)
  integrate(d, q, 60)
  match(d.total, 12.7)
  assert.ok(d.cleanLevel < 62)
  assert.equal(measure(d, { ...v, product: 10 }).bw, 0)
})
test('化洗废液隔离', () => {
  let d = data(),
    v = preset('cip')
  assert.equal(measure(d, v).cip, 2.6)
  assert.equal(measure(d, { ...v, drain: 10 }).cip, 0)
})
test('测算案例', () => {
  let r = plan(ref)
  match(r.net, 16)
  match(r.makeup, 3.2)
  match(r.cars, 90)
  match(r.served, 80)
  match(r.saving, (100 * 5) / 6)
})
test('运行受限', () => {
  let r = plan({ ...ref, hours: 2 })
  match(r.net, 9)
  match(r.makeup, 10.2)
  match(r.shortage, 7)
  assert.equal(r.cars, 45)
})
test('水源受限', () => {
  let r = plan({ ...ref, collect: 50 })
  match(r.net, 8.64)
  assert.ok(r.insufficient)
})
test('边界和守恒', () => {
  for (let count of [0, 1, 50, 80, 500])
    for (let hours of [0, 0.5, 2, 8, 24])
      for (let collect of [0, 50, 95, 100]) {
        let r = plan({ ...ref, count, hours, collect })
        match(r.makeup + r.net, r.demand)
        assert.ok(
          r.net <= r.limit &&
            r.net <= r.available &&
            r.net <= r.required &&
            r.served <= count,
        )
      }
  assert.throws(() => plan({ ...ref, fresh: 240 }))
})
test('快照校验', () => {
  let d = data()
  for (let diff of [-16000, 6000])
    assert.throws(() =>
      validate(
        {
          ...d,
          quality: 'good',
          timestamp: new Date(Date.now() + diff).toISOString(),
        },
        true,
      ),
    )
  assert.throws(() => validate({ ...d, uv: 0.5 }))
  assert.throws(() => validate({ ...d, quality: 'bad' }, true))
  assert.throws(() => validate({ ...d, valves: {} }))
})
test('实测流量不二次折算，禁用凭据', async (t) => {
  let d = data()
  d.valves.product = 20
  d.productFlow = 3.5
  d.cipFlow = d.backwashFlow = d.drainFlow = 0
  t.mock.method(globalThis, 'fetch', async (u, opt) => {
    assert.equal(opt.credentials, 'omit')
    assert.equal(opt.redirect, 'error')
    return Response.json({
      ...d,
      quality: 'good',
      timestamp: new Date().toISOString(),
    })
  })
  let r = await sample('https://example.com/flat')
  assert.equal(measure(r, r.valves, true).product, 3.5)
  await assert.rejects(sample('http://example.com/flat'))
  await assert.rejects(sample('https://example.com/flat?q=1'))
})
for (const file of ['hall', 'wash'])
  test('三维网格 ' + file, () => {
    const buf = gunzipSync(read('assets/' + file + '.bin')),
      n = buf.readUInt32LE(0),
      [colors, groups] = JSON.parse(buf.subarray(4, 4 + n))
    let at = 4 + n
    for (const [, k, size] of groups) {
      assert.ok(colors[k])
      assert.equal(size % 3, 0)
      at += 9 * size + (size % 2)
    }
    assert.equal(at, buf.length)
    assert.ok(groups.some(([k]) => k === (file === 'hall' ? 'tower' : 'upper')))
  })
test('多机位、流向和离线依赖', () => {
  const g = JSON.parse(read('assets/geometry.json'))
  for (const k of Object.keys(g.views))
    assert.equal(read('assets/views/' + k + '.webp').toString('ascii', 8, 12), 'WEBP')
  for (const [k] of valves) assert.ok(g.lines[k])
  assert.ok(read('src/visual.js').toString().includes('window.washModel'))
  assert.ok(read('src/wash.js').toString().includes('window.washSnapshot'))
  assert.ok(read('training.html').toString().includes('index.html#membrane'))
  assert.ok(read('index.html').toString().includes('training.html'))
})
