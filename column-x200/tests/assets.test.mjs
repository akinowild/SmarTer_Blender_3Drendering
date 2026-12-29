import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
const asset = (name) => readFileSync(new URL('../web/' + name, import.meta.url))
test('场景分组和三角网格完整', () => {
  const raw = gunzipSync(asset('assets/hall.bin'))
  const header = raw.readUInt32LE(0)
  const [mats, groups] = JSON.parse(raw.subarray(4, 4 + header).toString())
  let off = 0
  const set = new Set()
  for (const [group, key, n, scale] of groups) {
    set.add(group)
    assert.equal(n % 3, 0)
    assert.ok(n > 0 && scale > 0 && mats[key].every(Number.isFinite))
    off += n * 9
    off += off % 2
  }
  assert.equal(off, raw.length - header - 4)
  for (const g of 'unit brace fixed bridge car hook jointL jointR feed clean section tap roof'.split(
    ' ',
  ))
    assert.ok(set.has(g), g)
})
test('脚本入口、静态回退图和引擎版本', async () => {
  const html = asset('index.html').toString()
  for (const f of html.matchAll(/(?:href|src)="\.\/(.*?)"/g)) assert.ok(asset(f[1]).length > 0)
  for (const f of ['core', 'plan', 'hall', 'close'])
    assert.equal(
      asset('assets/' + f + '.webp')
        .subarray(8, 12)
        .toString(),
      'WEBP',
    )
  assert.equal((await import('../web/vendor/three/three.module.min.js')).REVISION, '180')
  assert.equal(typeof (await import('../web/src/scene.js')).setup, 'function')
})
