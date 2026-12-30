import { mkdir, readFile, writeFile, cp, rm } from 'node:fs/promises'
const web = new URL('../web/', import.meta.url)
const out = new URL('../dist/', import.meta.url)
const text = (p) => readFile(new URL(p, web), 'utf8')
const source = {}
// Embed the same modules used by the static build. Keep training and monitoring in one file.
for (const path of [
  'src/app.js',
  'src/app.css',
  'src/scene.js',
  'src/sim.js',
  'vendor/three/three.core.min.js',
  'vendor/three/three.module.min.js',
  'assets/hall.bin',
  'assets/wash.bin',
  'src/wash.js',
  'src/wash.css',
  'src/lighting.js',
  'src/visual.js',
  'lighting.json',
  'src/process.js',
  'assets/geometry.json',
  'telemetry.json',
  'training.html',
  'index.html',
  ...['all', 'bay', 'pit', 'plant', 'film'].flatMap((k) =>
    ['', '-soft'].map((mode) => 'assets/views/' + k + mode + '.webp'),
  ),
]) {
  const key = path.replace(/^(src|vendor\/three)\//, '')
  source[key] = await readFile(new URL(path, web), 'base64')
}
async function boot(packed) {
  const bytes = (k) => Uint8Array.from(atob(packed[k]), (c) => c.charCodeAt(0)),
    code = (k) => new TextDecoder().decode(bytes(k))
  const blob = (data, type = 'text/javascript') =>
    URL.createObjectURL(new Blob([data], { type }))
  const training = location.hash === '#training'
  window.addEventListener('hashchange', () => location.reload())
  const template = new DOMParser().parseFromString(
    code(training ? 'training.html' : 'index.html')
      .replace('src="assets/views/all.webp"', '')
      .replace(/<link[^>]+>/g, ''),
    'text/html',
  )
  const style = document.createElement('style')
  style.textContent = code(training ? 'app.css' : 'wash.css')
  document.head.appendChild(style)
  document.title = template.title
  template.body.querySelector('script').remove()
  template.body.querySelector('a').href = training ? '#membrane' : '#training'
  const view = (k) =>
    'data:image/webp;base64,' + packed['assets/views/' + k + '.webp']
  if (!training) template.querySelector('#render').src = view('all')
  document.body.replaceChildren(...template.body.childNodes)
  const mods = {}
  for (const k of ['hall', 'wash'])
    mods['assets/' + k + '.bin'] = blob(
      bytes('assets/' + k + '.bin'),
      'application/octet-stream',
    )
  window.washSnapshot = (p) => JSON.parse(code(p))
  window.washModel = (f) => mods['assets/' + f + '.bin']
  window.washImage = view
  for (const file of [
    'three.core.min.js',
    'three.module.min.js',
    ...(training
      ? ['sim.js', 'scene.js', 'app.js']
      : ['process.js', 'lighting.js', 'visual.js', 'wash.js']),
  ]) {
    let body = code(file)
    for (const [k, path] of Object.entries(mods)) {
      const prefix = k === 'three.module.min.js' ? '../vendor/three/' : './'
      body = body.replaceAll(prefix + k, path)
    }
    mods[file] = blob(body)
  }
  await import(mods[training ? 'app.js' : 'wash.js'])
}
const page =
  '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>水务精灵 · 洗车废水回用</title></head><body>正在启动…<!--' +
  (await text('vendor/three/LICENSE.txt')) +
  '--><script type="module">await (' +
  boot.toString() +
  ')(' +
  JSON.stringify(source) +
  ')</script></body></html>'
await mkdir(out, { recursive: true })
await rm(new URL('web/', out), { recursive: true, force: true })
await cp(web, new URL('web/', out), { recursive: true })
await writeFile(new URL('SmarTer-offline.html', out), page)
console.log('Built dist/web/ and dist/SmarTer-offline.html')
