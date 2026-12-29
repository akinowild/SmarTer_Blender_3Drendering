import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'

test('解压场景并验证每个网格批次的长度、材质和名称', async () => {
  const buf = gunzipSync(await readFile(new URL('../web/assets/hall.bin', import.meta.url)))
  const end = 4 + buf.readUInt32LE(0)
  const [colors, groups] = JSON.parse(buf.toString('utf8', 4, end))
  let offset = 0
  const names = new Set()
  for (const [name, material, n] of groups) {
    assert.equal(colors[material].length, 5)
    assert.ok(Number.isInteger(n) && n > 0 && n % 3 === 0)
    names.add(name)
    offset += 9 * n
    offset += offset % 2
  }
  assert.equal(end + offset, buf.length)
  for (const name of ['fixed', 'cut', 'rig', 'bridge', 'crane', 'tower', 'locator'])
    assert.ok(names.has(name), name)
})
test('前端入口与离线打包依赖一致', async () => {
  const text = (file) => readFile(new URL('../web/' + file, import.meta.url), 'utf8')
  const scene = await text('src/scene.js')
  assert.ok(scene.includes('../vendor/three/three.module.min.js'))
  assert.ok(scene.includes('./assets/hall.bin'))
  assert.ok((await text('vendor/three/three.module.min.js')).includes('./three.core.min.js'))
})
