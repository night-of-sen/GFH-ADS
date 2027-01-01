import { coverage, datasets, rates, rateRows, updates } from '../src/rates.js'
import { watchRows } from '../src/cpcWatch.js'
import { coverageRows } from '../src/volume.js'
import { validateRates } from './rate-validation.mjs'
import Papa from 'papaparse'
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises'
import { render, paths, site } from '../node_modules/.ssr/render.js'
import { dailyHead, dailyLastmod, writeDailyFeeds } from './daily-output.mjs'

const escape = (value) =>
  value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
const template = await readFile('dist/index.html', 'utf8')
for (const path of [...paths, '/404/']) {
  const { markup, title, description, missing } = await render(path)
  const head = [
    ...dailyHead(path, site),
    '<title>' + escape(title) + ' | GlobalFactHub Ads</title>',
    '<meta name="description" content="' + escape(description) + '">',
    '<meta property="og:title" content="' + escape(title) + '">',
    '<meta property="og:description" content="' + escape(description) + '">',
    '<meta property="og:image" content="' + site + '/lumiere/ads-social.webp">',
    path === '/saved/' || missing
      ? '<meta name="robots" content="noindex">'
      : '<link rel="canonical" href="' + site + path + '">',
  ]
  const page = template
    .replace(/<title>.*?<\/title>/, () => head.join('\n    '))
    .replace(
      '<div id="root"></div>',
      () => '<div id="root" data-route="' + escape(path) + '">' + markup + '</div>',
    )
  await mkdir('dist' + path, { recursive: true })
  await writeFile('dist' + path + 'index.html', page)
}
await copyFile('dist/404/index.html', 'dist/404.html')
await copyFile('reports.json', 'dist/reports/index.json')
await writeDailyFeeds(site)
await copyFile('benchmarks.json', 'dist/tools/benchmarks/index.json')
await copyFile('rates/history.json', 'dist/tools/trends/history.json')
validateRates(datasets)
await writeFile('dist/tools/rates/index.json', JSON.stringify({ updates, datasets }))
await writeFile(
  'dist/tools/rates/rates.csv',
  '\ufeff' + Papa.unparse(rateRows(), { escapeFormulae: /^[\s\uFEFF]*[=+@＝＋－＠-]/ }),
)
if (coverage.size) await writeFile(
  'dist/tools/rates/low-volume.csv',
  '\ufeff' + Papa.unparse(coverageRows(coverage), { escapeFormulae: /^[\s\uFEFF]*[=+@＝＋－＠-]/ }),
)
await writeFile(
  'dist/tools/rates/cpc-watch.csv',
  '\ufeff' + Papa.unparse(watchRows(rates,updates), { escapeFormulae: /^[\s\uFEFF]*[=+@＝＋－＠-]/ }),
)
const urls = paths
  .filter((path) => path !== '/saved/')
  .map((path) => '<url><loc>' + site + path + '</loc>' + dailyLastmod(path) + '</url>')
await writeFile(
  'dist/sitemap.xml',
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.join('\n') +
    '\n</urlset>',
)
const dailyMap='/daily-reports/sitemap.xml'
const reportsOnly=urls.filter(row=>row.startsWith('<url><loc>'+site+'/daily-reports/'))
await writeFile('dist'+dailyMap,'<?xml version="1.0" encoding="UTF-8"?>\n'+
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+reportsOnly.join('\n')+'\n</urlset>\n')
await writeFile('dist/robots.txt', 'User-agent: *\nAllow: /\nSitemap: '+site+'/sitemap.xml\nSitemap: '+site+dailyMap+'\n')
console.log('Generated ' + paths.length + ' pages plus 404, reports feed and sitemap.')
