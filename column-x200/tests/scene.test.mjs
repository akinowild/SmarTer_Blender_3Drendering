// Exercise actual Three.js geometry on CPU. Only the WebGL driver is stubbed.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { init, start, tick } from '../web/src/sim.js'
import { valves, preset, calculate, modes } from '../web/src/telemetry.js'
const file = (p) => new URL('../web/' + p, import.meta.url)
test('两种渲染配置下的所有步骤和 8 个机位', async () => {
  const source = readFileSync(file('src/scene.js'), 'utf8')
    .replace(
      "import * as T from '../vendor/three/three.module.min.js'",
      `
  import * as Three from '${file('vendor/three/three.module.min.js')}'
  const T={...Three,WebGLRenderer:class {
   shadowMap={}
   constructor({canvas}){this.canvas=canvas}
   getContext(){return {getExtension:()=>true,getParameter:()=>this.canvas.lite?'SwiftShader':'GPU'}}
   setSize(){}setPixelRatio(){}
   render(scene,cam){this.canvas.check(scene,cam)}
  },PMREMGenerator:class {fromScene(){return {texture:null}} dispose(){}}}
  `,
    )
    .replaceAll('./sim.js', file('src/sim.js').href)
  const { setup } = await import(
    'data:text/javascript;base64,' + Buffer.from(source).toString('base64')
  )
  globalThis.fetch = async () => new Response(readFileSync(file('assets/hall.bin')))
  globalThis.document = {
    querySelector: () => ({ append() {} }),
    querySelectorAll: () => [],
    createElement: () => ({ style: {} }),
  }
  globalThis.devicePixelRatio = 1
  let frames = 0
  for (const lite of [false, true]) {
    const s = init()
    const canvas = {
      lite,
      clientWidth: lite ? 360 : 980,
      clientHeight: lite ? 330 : 660,
      check(scene, cam) {
        frames++
        scene.updateMatrixWorld()
        let visible = 0
        scene.traverseVisible((o) => {
          if (o.isMesh) {
            visible++
            assert.ok(o.matrixWorld.elements.every(Number.isFinite))
          }
        })
        assert.ok(visible > 5)
        assert.ok(cam.projectionMatrix.elements.every(Number.isFinite))
      },
    }
    const world = await setup(canvas, s)
    assert.equal(world.lite, lite)
    s.valvePoints = valves.map(([key, , , xyz]) => ({ key, xyz }))
    s.openings = preset('filter')
    const d = JSON.parse(readFileSync(file('telemetry.json')))
    for (const mode in modes) {
      d.mode = mode
      s.k = modes[mode][1]
      s.openings = preset(mode)
      s.monitor = calculate(d, s.openings)
      s.selectedValve = 'product'
      world.frame(0.1)
      for (const v of s.valvePoints) assert.ok(world.project(v.xyz).every(Number.isFinite))
    }
    s.monitor = null
    for (let k = 0; k < 17; k++) {
      Object.assign(s, init(k))
      if (k !== 15) {
        start(s)
        tick(s, 0.2)
      }
      for (let i = 0; i < 8; i++) {
        world.preset(i)
        world.frame(0.1)
      }
    }
  }
  assert.equal(frames, 284)
})
