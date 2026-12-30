import { mkdir, readFile, writeFile } from 'node:fs/promises'
const base = new URL('../', import.meta.url)
const web = new URL('web/', base)
const out = new URL('build/', base)
const read = (path, enc = 'utf8') => readFile(new URL(path, web), enc)
const encode = (path) => read(path, 'base64')
await mkdir(out, { recursive: true })
const html = await read('index.html')
const css = await read('src/app.css')
const license = await read('vendor/three/LICENSE.txt')
const imports = {
  core: 'vendor/three/three.core.min.js',
  three: 'vendor/three/three.module.min.js',
  telemetry: 'src/telemetry.js',
  monitor: 'src/monitor.js',
  config: 'telemetry.json',
  sim: 'src/sim.js',
  scene: 'src/scene.js',
  app: 'src/app.js',
  hall: 'assets/hall.bin',
}
const data = {}
for (const [key, file] of Object.entries(imports)) data[key] = await encode(file)
data.posters = {}
for (const name of ['plan', 'core', 'close'])
  data.posters[name] = 'data:image/webp;base64,' + (await encode('assets/' + name + '.webp'))
// Resolve the module graph in memory, including binary data for file:// use.
async function launch(data) {
  window.__fallback = { ...data.posters, hall: document.getElementById('poster').src }
  const bytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
  const code = (text) => new TextDecoder().decode(bytes(text))
  const js = (text) => URL.createObjectURL(new Blob([text], { type: 'text/javascript' }))
  const core = js(code(data.core))
  const three = js(code(data.three).replaceAll('./three.core.min.js', core))
  window.__snapshot = JSON.parse(code(data.config))
  const telemetry = js(code(data.telemetry))
  const monitor = js(code(data.monitor).replaceAll('./telemetry.js', telemetry))
  const sim = js(code(data.sim))
  const model = URL.createObjectURL(new Blob([bytes(data.hall)]))
  const scene = js(
    code(data.scene)
      .replaceAll('./sim.js', sim)
      .replaceAll('../vendor/three/three.module.min.js', three)
      .replaceAll('./assets/hall.bin', model),
  )
  await import(
    js(
      code(data.app)
        .replaceAll('./monitor.js', monitor)
        .replaceAll('./sim.js', sim)
        .replaceAll('./scene.js', scene),
    )
  )
}
const packed = html
  .replace('./assets/hall.webp', 'data:image/webp;base64,' + (await encode('assets/hall.webp')))
  .replace(/<link[^>]+href="\.\/src\/app\.css"[^>]*>/, () => '<style>' + css + '</style>')
  .replace(
    /<script[^>]+src="\.\/src\/app\.js"[^>]*><\/script>/,
    () =>
      '<!--' +
      license +
      '-->\n<script type="module">await (' +
      launch.toString() +
      ')(' +
      JSON.stringify(data) +
      ')</script>',
  )
if (!packed.includes('await (async function launch') || !packed.includes('<style>'))
  throw Error('Check index.html entry points.')
await writeFile(new URL('X200-offline.html', out), packed)
console.log('Built build/X200-offline.html')
