// Read-only audit for the generated React HTML. No browser, requests or build step.
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { reportVideos } from './daily-output.mjs'

const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const origin = 'https://ads.globalfacthub.com'
const approvedMedia = new Set([...reportVideos().values()].map(v => v.public_url))
const files = new Set(readdirSync(dist, { recursive: true, withFileTypes: true })
  .filter(d => d.isFile()).map(d => join(d.parentPath, d.name).slice(dist.length).replaceAll('\\', '/')))
const html = [...files].filter(name => name.endsWith('.html')).sort()
const targets = new Set(), errors = [], ids = new Map()
const counts = { html: html.length, anchors: 0, local: 0, assets: 0, fragments: 0, external: 0, api: 0, brand: 0, nav: 0, switcher: 0 }
const read = file => readFileSync(join(dist, file), 'utf8')
const attr = (tag, key) => tag.match(new RegExp('\\s' + key + '=(["\'])(.*?)\\1', 'i'))?.[2]?.replaceAll('&amp;', '&')
const hasClass = (tag, name) => attr(tag, 'class')?.split(/\s+/).includes(name)
const links = text => [...text.matchAll(/<a\b[^>]*>/gi)].map(m => m[0])
const menu = ['/', '/daily-reports/', '/tools/', '/affiliates/', '/publishers/', '/reports/', '/guides/']
const products = ['https://seo.globalfacthub.com/', 'https://data.globalfacthub.com/', 'https://radar.globalfacthub.com/', '/', 'https://news.globalfacthub.com/']
for (const required of ['index.html', '404.html', '404/index.html']) {
  if (!files.has(required)) errors.push('Missing ' + required)
}
for (const file of html) {
  const body = read(file)
  const base = new URL(file.replace(/index\.html$/, ''), origin + '/')
  const fail = message => errors.push(file + ' — ' + message)
  const check = (raw, kind) => {
    if (!raw?.trim()) return fail('Missing ' + kind)
    try {
      const url = new URL(raw, base)
      if (['mailto:', 'tel:', 'data:', 'blob:'].includes(url.protocol)) return
      if (!['https:', 'http:'].includes(url.protocol)) return fail('Unexpected URL ' + raw)
      if (url.origin !== origin || (kind === 'a href' && approvedMedia.has(url.href))) { counts.external++; return }
      const path = decodeURIComponent(url.pathname).slice(1)
      if (path.startsWith('api/')) { counts.api++; return }
      if (kind === 'a href') counts.local++
      else counts.assets++
      const target = !path || path.endsWith('/') ? path + 'index.html' : path
      if (!files.has(target)) return fail(kind + ' ' + raw +
        (files.has(path + '/index.html') ? ' requires a trailing slash or /index.html' : ' missing target ' + target))
      targets.add(target)
      if (kind === 'a href' && url.hash && target.endsWith('.html')) {
        counts.fragments++
        if (!ids.has(target)) ids.set(target, new Set([...read(target).matchAll(/\sid="([^"]+)"/g)].map(m => m[1])))
        if (!ids.get(target).has(decodeURIComponent(url.hash.slice(1)))) fail('Missing fragment ' + raw)
      }
    } catch { fail('Invalid ' + kind + ' ' + raw) }
  }
  const switches = []
  for (const [tag, type] of body.matchAll(/<([a-z][\w:-]*)\b[^>]*>/gi)) {
    if (type === 'a') { counts.anchors++; check(attr(tag, 'href'), 'a href') }
    if (type === 'link') check(attr(tag, 'href'), 'link href')
    if (type === 'meta' && attr(tag, 'property') === 'og:image') check(attr(tag, 'content'), 'og:image')
    const src = attr(tag, 'src')
    if (src !== undefined || type === 'img') check(src, type + ' src')
    if (type === 'script' && src?.includes('gfh-switcher')) switches.push(tag)
    const srcset = attr(tag, 'srcset')
    if (srcset && !srcset.startsWith('data:')) {
      for (const entry of srcset.split(',')) check(entry.trim().split(/\s+/)[0], 'srcset')
    }
  }
  if (switches.length === 1 && attr(switches[0], 'data-site') === 'ads' &&
    attr(switches[0], 'src').split(/[?#]/)[0] === '/lumiere/gfh-switcher.js') counts.switcher++
  else fail('Expected one local GFH switcher with data-site="ads"')
  if (file === '404.html' || file === '404/index.html') continue
  const header = body.match(/<header\b[^>]*>[\s\S]*?<\/header>/)?.[0] || ''
  const footer = body.match(/<footer\b[^>]*>[\s\S]*?<\/footer>/)?.[0] || ''
  if ([header, footer].every(area =>
    links(area).some(a => hasClass(a, 'brand-main') && attr(a, 'href') === 'https://globalfacthub.com/') &&
    links(area).some(a => hasClass(a, 'word-ads') && attr(a, 'href') === '/'))) counts.brand++
  else fail('Missing GlobalFactHub home or Ads directory brand link in header/footer')
  const nav = area => links(area.match(/<nav\b[^>]*>[\s\S]*?<\/nav>/)?.[0] || '').map(a => attr(a, 'href'))
  if (nav(header).join('|') === menu.join('|') && nav(footer).join('|') === products.join('|') &&
      links(header).some(a => attr(a, 'href') === '/saved/')) counts.nav++
  else fail('Check header, Saved link or product footer order')
}
console.log(JSON.stringify({ ...counts, uniqueLocalTargets: targets.size, failures: errors.length }, null, 2))
if (errors.length) {
  console.error(errors.join('\n'))
  process.exitCode = 1
}
