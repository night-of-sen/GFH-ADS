import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import Papa from 'papaparse'
import { paths, site } from '../node_modules/.ssr/render.js'
import { validateRateHistory } from './rate-history.mjs'
import { coverage, rates, rateRows, updates } from '../src/rates.js'
import { coverageRows } from '../src/volume.js'
import { watchRows } from '../src/cpcWatch.js'

const read = (path) => readFileSync('dist' + path, 'utf8')
const routes = new Set(paths)
assert.equal(routes.size, paths.length, 'Duplicate site path')
const sitemap = [...read('/sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
assert.deepEqual(
  sitemap,
  paths.filter((path) => path !== '/saved/').map((path) => site + path),
)

const linked = new Set()
for (const path of [...paths, '/404/']) {
  const html = read(path + 'index.html')
  assert.ok(html.includes('data-route="' + path + '"'), 'Missing route for ' + path)
  assert.ok(/<main\b[^>]*>[\s\S]+?<\/main>/.test(html), 'Missing content at ' + path)
  assert.ok(/<h1\b[^>]*>.+?<\/h1>/.test(html), 'Missing title at ' + path)
  if (path === '/saved/' || path === '/404/') {
    assert.ok(html.includes('name="robots" content="noindex"'), path)
  } else {
    assert.ok(html.includes('rel="canonical" href="' + site + path + '"'), path)
  }
  for (const [, href] of html.matchAll(/\b(?:href|src)="(\/[^"]*)"/g)) {
    const target = href.split(/[?#]/)[0]
    if (linked.has(target)) continue
    if (target.endsWith('/'))
      assert.ok(routes.has(target), 'Broken link on ' + path + ' to ' + target)
    else assert.ok(statSync('dist' + target).isFile(), 'Missing asset ' + target)
    linked.add(target)
  }
}
assert.equal(read('/404.html'), read('/404/index.html'))
const entry = [...read('/index.html').matchAll(/(?:href|src)="(\/assets\/[^"]+\.js)"/g)].map(
  (m) => m[1],
)
assert.ok(entry.length > 0)
assert.ok(
  !entry.some((path) =>
    /\/(?:rates|history|benchmarks|RateExplorer|PriceTrends|AffiliateCompare|BenchmarkExplorer)-/.test(
      path,
    ),
  ),
  'The directory should not eagerly fetch price data',
)
const bytes = entry.reduce((sum, path) => sum + statSync('dist' + path).size, 0)
assert.ok(
  !entry.some((path) =>
    /\/(?:CreativeResearch|BudgetOptimizer|PolicyReview|AdAccounts)-/.test(path),
  ),
  'Campaign tools should load on demand',
)
assert.ok(
  !read('/tools/accounts/index.html').includes('name="gfh-accounts"'),
  'The static site must work without a reporting service',
)

const watch = Papa.parse(read('/tools/rates/cpc-watch.csv'), { header: true })
assert.deepEqual(watch.errors, [])
const evidence = watchRows(rates,updates)
assert.equal(watch.data.length,evidence.length)
for (const [i,row] of evidence.entries())
  for (const [key,value] of Object.entries(row)) assert.equal(watch.data[i][key],String(value))
if (coverage.size) {
  const csv = Papa.parse(read('/tools/rates/low-volume.csv'), { header: true })
  assert.deepEqual(csv.errors, [])
  assert.equal(csv.data.length, coverage.size)
  for (const [i, row] of coverageRows(coverage).entries())
    for (const [key, value] of Object.entries(row)) assert.equal(csv.data[i][key], String(value))
}
const { data, errors } = Papa.parse(read('/tools/rates/rates.csv'), { header: true })
assert.deepEqual(errors, [])
assert.equal(data.length, rates.length)
assert.equal(new Set(data.map((r) => r.rate_id)).size, rates.length, 'Ambiguous rate links')
for (const [index, row] of rateRows().entries()) {
  for (const key of [
    'rate_id', 'value', 'unit', 'period', 'source', 'publisher', 'license',
    'feed_revision', 'feed_checked', 'verification', 'evidence', 'failed_check',
    'review_required', 'corroborated_on', 'corroborating_source', 'price_type',
    'sample_ads', 'sample_spend', 'sample_impressions', 'sample_clicks', 'listed_clicks',
    'sample_status', 'reference_only', 'archived', 'sample_accounts', 'country_checked', 'p25', 'p75',
    'reporting_window', 'reported_through', 'provisional', 'estimated_daily_impressions',
      'evidence_sha256',
      'withdrawn_at', 'original_check', 'original_revision',
    'commission_cap', 'cap_currency', 'cap_unit', 'monthly_tiers',
    'brand_ceiling', 'network_ceiling', 'network_terms',
  ]) {
    assert.equal(data[index][key], String(row[key]), 'Export mismatch for ' + row.rate_id)
  }
}
const archive = JSON.parse(read('/tools/trends/history.json'))
validateRateHistory(archive)
for (const [feed, check] of Object.entries(updates)) {
  const { revisions, ...snapshot } = archive.feeds[feed]
  assert.deepEqual(snapshot, check, 'Stale history for ' + feed)
}
for (const rate of rates.filter((r) => r.feed)) {
  const series = archive.series[rate.key]
  if (rate.feed === 'adsux') assert.equal(series.inventory?.at(-1)?.clicks, rate.clicks)
  assert.ok(
    series && series.feed === rate.feed && series.period === rate.period,
    'Missing history for ' + rate.key,
  )
  const point = series.points.at(-1)
  for (const field of ['value', 'high', 'stat'])
    assert.equal(point[field], rate[field], 'Stale ' + field + ' for ' + rate.key)
}
const { datasets } = JSON.parse(read('/tools/rates/index.json'))
assert.equal(
  datasets.reduce((n, g) => n + g.rows.length, 0),
  rates.length,
)
console.log(
  'Verified ' +
    paths.length +
    ' routes plus 404, ' +
    linked.size +
    ' internal targets and ' +
    data.length +
    ' exported rates. Initial directory JS is ' +
    bytes +
    ' bytes.',
)
