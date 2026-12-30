import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { normalizeLighting } from '../web/src/lighting.js'
const read = (path) => readFileSync(new URL('../web/' + path, import.meta.url))
const { views, lines, pit } = JSON.parse(read('assets/geometry.json'))
test('格栅落水入地下池，地坪上的 P0 从水面下吸水并送至原混凝池入口', () => {
  assert.ok(views.pit)
  assert.ok(
    pit.bottom < lines.lift[0][2] &&
      lines.lift[0][2] < pit.level &&
      pit.level < 0 &&
      pit.pump[2] > 0,
  )
  assert.ok(lines.feed[0][2] >= 0 && lines.feed.at(-1)[2] < pit.level)
  const pumpIndex = lines.lift.findIndex((point) =>
    point.every((v, i) => v === pit.pump[i]),
  )
  assert.ok(pumpIndex > 0 && pumpIndex < lines.lift.length - 1)
  assert.ok(lines.lift.slice(pumpIndex).every((p) => p[2] > 0))
  const outlet = lines.lift.at(-1)
  assert.deepEqual(outlet, [3.31, -1.78, 1.56])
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
test('自由视角中池体保持地下，整套 P0 落在右侧地坪上', () => {
  const buf = gunzipSync(read('assets/wash.bin'))
  const n = buf.readUInt32LE(0)
  const [, groups] = JSON.parse(buf.subarray(4, 4 + n))
  let offset = 4 + n,
    low = Infinity,
    high = -Infinity,
    pumpFloor = Infinity,
    pumpLeft = Infinity,
    pumpTop = -Infinity
  for (const [batch, , count] of groups) {
    if (batch === 'pit' || batch === 'liftPump')
      for (let i = 0; i < count; i++) {
        const z = buf.readInt16LE(offset + 6 * i + 4) / 1500
        if (batch === 'pit') {
          low = Math.min(low, z)
          high = Math.max(high, z)
        } else {
          pumpFloor = Math.min(pumpFloor, z)
          pumpTop = Math.max(pumpTop, z)
          pumpLeft = Math.min(pumpLeft, buf.readInt16LE(offset + 6 * i) / 1500)
        }
      }
    offset += 9 * count + (count % 2)
  }
  assert.ok(low <= pit.bottom + 0.05 && high < 0.1)
  assert.equal(pumpFloor, 0)
  assert.ok(pumpLeft >= 2.8 && pumpTop > pit.pump[2])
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
