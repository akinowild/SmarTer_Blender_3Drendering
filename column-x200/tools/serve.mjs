import { createServer } from 'node:http'
import { readFile, readdir } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../web/', import.meta.url))
const portArg = process.argv.indexOf('--port')
const port = Number((portArg > 0 ? process.argv[portArg + 1] : process.env.PORT) || 5174)
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.bin': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
}
// Only serve regular, known files from the public web directory.
const files = new Map()
for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || !(extname(entry.name) in types)) continue
  const diskPath = join(entry.parentPath, entry.name)
  const key = diskPath.slice(root.length).replaceAll('\\', '/')
  files.set('/' + key, diskPath)
}
createServer(async (req, res) => {
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end()
    return
  }
  const path = req.url.split('?')[0]
  const file = files.get(path === '/' ? '/index.html' : path)
  if (!file) {
    res.writeHead(404).end('Not found')
    return
  }
  try {
    const body = await readFile(file)
    res.writeHead(200, {
      'Content-Type': types[extname(file)],
      'Content-Length': body.length,
      'Cache-Control': 'no-store',
    })
    res.end(req.method === 'HEAD' ? undefined : body)
  } catch {
    res.writeHead(500).end('Could not read web asset')
  }
}).listen(port, '127.0.0.1', () => console.log('SmarTer  http://127.0.0.1:' + port + '/'))
