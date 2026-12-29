import { createServer } from 'node:http'
import { createReadStream, readFileSync, readdirSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createAdsAPI } from './api.mjs'

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.csv': 'text/csv; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
}

export function siteServer(options = {}) {
  const root = options.root || fileURLToPath(new URL('../dist/', import.meta.url))
  const files = new Set(
    readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((d) => d.isFile() && types[extname(d.name)])
      .map((d) => resolve(d.parentPath, d.name)),
  )
  if (!files.has(resolve(root, 'index.html')))
    throw Error('Build the site before starting the server.')
  const api = createAdsAPI(options)
  const server = createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
    res.setHeader('X-Frame-Options', 'DENY')
    let url
    try {
      url = new URL(req.url, 'http://localhost')
    } catch {
      res.writeHead(400)
      res.end()
      return
    }
    const path = url.pathname
    if (path.startsWith('/api/ads/')) {
      api.handle(req, res, url).catch(() => {
        if (!res.headersSent) res.writeHead(500)
        res.end()
      })
      return
    }
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405)
      res.end()
      return
    }
    if (!path.endsWith('/') && files.has(join(root, path, 'index.html'))) {
      res.writeHead(308, { Location: '/' + path.replace(/^\/+/, '') + '/' + url.search })
      res.end()
      return
    }
    const target = join(root, path, path.endsWith('/') ? 'index.html' : '')
    const found = files.has(target)
    const file = found ? target : join(root, '404.html')
    res.setHeader('Content-Type', types[extname(file)])
    res.setHeader(
      'Cache-Control',
      found && path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    )
    if (!found) res.statusCode = 404
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    if (file === join(root, 'tools/accounts/index.html')) {
      res.setHeader('Cache-Control', 'no-store')
      const html = readFileSync(file, 'utf8').replace(
        '</head>',
        '<meta name="gfh-accounts" content="enabled"></head>',
      )
      res.end(html)
      return
    }
    createReadStream(file)
      .on('error', () => res.destroy())
      .pipe(res)
  })
  server.on('close', api.close)
  return server
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const port = Number(process.env.PORT || 3000)
  const host = process.env.HOST || '127.0.0.1'
  siteServer().listen(port, host, () =>
    console.log('GlobalFactHub Ads listening on ' + host + ':' + port),
  )
}
