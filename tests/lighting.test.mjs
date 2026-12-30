import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { normalizeLighting } from '../web/src/lighting.js'
const read = (path) => readFileSync(new URL('../web/' + path, import.meta.url))
const { views, lines, pit } = JSON.parse(read('assets/geometry.json'))
test('格栅落水入地下池，P0 潜水提升至地上混凝池', () => {
  assert.ok(views.pit)
  assert.ok(
    pit.bottom < pit.pump[2] && pit.pump[2] < pit.level && pit.level < 0,
  )
  assert.ok(lines.feed[0][2] >= 0 && lines.feed.at(-1)[2] < pit.level)
  assert.deepEqual(lines.lift[0], pit.pump)
  const outlet = lines.lift.at(-1)
  assert.ok(outlet[2] > 0 && outlet[0] > 3 && outlet[0] < 5)
  assert.ok(lines.lift.some((p) => p[2] > outlet[2]))
  assert.ok(
    lines.lift.some(
      ([x, y, z], i, path) =>
        z > 0 &&
        i > 0 &&
        path[i - 1][2] < 0 &&
        path[i - 1][0] === x &&
        path[i - 1][1] === y,
    ),
  )
})
test('自由视角的地下池网格和泵体使用相同标高', () => {
  const buf = gunzipSync(read('assets/wash.bin'))
  const n = buf.readUInt32LE(0)
  const [, groups] = JSON.parse(buf.subarray(4, 4 + n))
  let offset = 4 + n,
    low = Infinity,
    high = -Infinity,
    pump = false
  for (const [batch, , count] of groups) {
    if (batch === 'pit' || batch === 'liftPump')
      for (let i = 0; i < count; i++) {
        const z = buf.readInt16LE(offset + 6 * i + 4) / 1500
        if (batch === 'pit') {
          low = Math.min(low, z)
          high = Math.max(high, z)
        } else if (Math.abs(z - pit.pump[2]) < 0.15) pump = true
      }
    offset += 9 * count + (count % 2)
  }
  assert.ok(low <= pit.bottom + 0.05 && high < 0.1 && pump)
})
test('配置预设和损坏的本地光影值', () => {
  const cfg = JSON.parse(read('lighting.json'))
  assert.ok(cfg.presets[cfg.default])
  for (const { name, ...value } of Object.values(cfg.presets)) {
    assert.ok(name)
    assert.deepEqual(normalizeLighting(value), value)
  }
  assert.deepEqual(
    normalizeLighting({
      window: 113,
      contrast: -2,
      exposure: NaN,
      angle: -190,
    }),
    { window: 100, contrast: 75, exposure: 0, angle: -180 },
  )
})
test('每个固定视角均有同尺寸的日光和柔光渲染', () => {
  for (const [key, [, , , w, h]] of Object.entries(views)) {
    const images = ['', '-soft'].map((suffix) =>
      read('assets/views/' + key + suffix + '.webp'),
    )
    assert.notDeepEqual(images[0], images[1])
    for (const buf of images) {
      assert.equal(buf.toString('ascii', 8, 16), 'WEBPVP8X')
      assert.equal(buf.readUIntLE(24, 3) + 1, w)
      assert.equal(buf.readUIntLE(27, 3) + 1, h)
    }
  }
})
