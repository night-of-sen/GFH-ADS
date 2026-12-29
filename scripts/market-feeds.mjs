import assert from 'node:assert/strict'

const lebesgue = 'https://lebesgue.io/facebook-ads/facebook-cpm-by-country'
export const articleJson = 'https://lebesgue.io/wp-json/wp/v2/posts/305'
const adflex = 'https://adflex.network/pricing'
const remoby = 'https://remoby.com/traffic-chart/'
const ids = ['meta-lebesgue-2026', 'meta-lebesgue-2026-mena', 'meta-lebesgue-2026-co']
const names = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' })
const codes = new Map([['Czech Republic', 'CZ'], ['Hong Kong', 'HK']])
for (const a of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
  for (const b of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    const name = names.of(a + b)
    if (name && new Intl.Locale('en-' + a + b).region === a + b) codes.set(name, a + b)
  }
}

function tableRows(block, pattern, minimum, count, transform) {
  const matches = [...block.matchAll(pattern)]
  assert.ok(matches.length >= minimum && matches.length === count, 'Incomplete country rate table')
  const rows = matches.map(transform)
  assert.equal(new Set(rows.map(r => r.market)).size, rows.length, 'Duplicate market')
  for (const row of rows) {
    assert.match(row.market, /^[A-Z]{2}$/)
    assert.ok(row.value > 0 && Number.isFinite(row.value), 'Invalid country rate')
  }
  return rows
}

export function parseLebesgue(html, previous, json = false) {
  if (json) {
    const post = JSON.parse(html)
    assert.ok(post.id === 305 && post.link === lebesgue && post.status === 'publish' &&
      post.type === 'post' && post.content?.protected === false, 'Unexpected publisher article')
    assert.match(post.content.rendered, /Facebook Ads CPM by Country \(2026 Update\)/)
    html = '<title>' + post.yoast_head_json.title + '</title>' + post.content.rendered
  }
  const body = html.replace(/\s+/g, ' ')
  assert.match(body, /<title>Facebook Ads CPM by Country: 2026 Ecommerce Benchmarks<\/title>/i)
  const table = body.match(/<th>Country<\/th>\s*<th>Facebook Ads CPM<\/th>\s*<th>Relative Cost<\/th>.*?<\/table>/)?.[0]
  assert.ok(table, 'Missing Lebesgue ecommerce table')
  const rows = tableRows(table,
    /<td data-label="Country">([^<]+)<\/td>\s*<td data-label="Facebook Ads CPM">\$([0-9]+(?:\.[0-9]+)?)<\/td>/g,
    50, (table.match(/<tr\b/g) ?? []).length,
    ([, country, price]) => ({
      market: codes.get(country.trim()), industry: 'Ecommerce', metric: 'CPM', value: Number(price),
    }))
  // Retain the old deep links even though all three groups now have one primary source.
  const buckets = new Map(previous.flatMap(g => g.rows.map(r => [r.market, g.id])))
  assert.ok([...buckets.keys()].every(m => rows.some(r => r.market === m)), 'Lost Lebesgue market')
  return ids.map(id => ({
    ...previous.find(g => g.id === id),
    table: lebesgue,
    notes: 'Lebesgue ecommerce benchmark table. Collection dates, weighting and country sample sizes were not disclosed. Extracted from the country table, excluding article previews and rankings.',
    rows: rows.filter(r => (buckets.get(r.market) || ids[0]) === id),
  }))
}

export function marketCode(name) {
  return codes.get(name === 'Hong Kong SAR China' ? 'Hong Kong' : name)
}

export function parseRemoby(html, day) {
  const body = html.replace(/\s+/g, ' ')
  assert.match(body, /previous 24 hours/i)
  assert.match(body, /CPM Rates \(USD\)/i)
  const rows = tableRows(body,
    /<span class="country-code">([A-Z]{2})<\/span>\s*<\/td>\s*<td class="col-impressions">([\d,]+)<\/td>\s*<td class="col-cpm">\$([\d.]+)<\/td>/g,
    25, (body.match(/<td class="col-cpm">/g) ?? []).length,
    ([, market, impressions, price]) => {
      assert.match(impressions, /^[1-9]\d{0,2}(?:,\d{3})*$/)
      return {market, industry:'All industries', metric:'CPM', value:Number(price),
        detail: impressions + ' impressions reported in the network sample.'}
    })
  return [{
    id: 'remoby-network', category: 'Paid ads', channel: 'Remoby', publisher: 'Remoby',
    format: 'Network traffic', currency: 'USD', stat: 'Network-reported CPM',
    url: remoby, table: remoby, period: 'Previous 24 hours as reported · retrieved ' + day,
    notes: 'Public portion of the Remoby auction table. This network reports a rolling sample. The exact cutoff time and format mix are unspecified. Use as a planning reference only.',
    rows,
  }]
}

export function parseAdflex(html, day) {
  const body = html.replace(/\s+/g, ' ')
  assert.match(body, /publisher CPM/i)
  assert.match(body, /per 1,000 confirmed views/i)
  const rows = tableRows(body,
    /<span class="badge badge-slate">([A-Z]{2})<\/span><\/td>\s*<td class="num">\$([\d.]+)<\/td>/g,
    200, (body.match(/<td class="num">/g) ?? []).length,
    ([, market, value]) => ({market, industry:'All industries', metric:'eCPM', value:Number(value)}))
  return [{
    id: 'adflex-publisher', category: 'Publisher earnings', channel: 'AdFlex', publisher: 'AdFlex',
    format: 'Confirmed website views', currency: 'USD', stat: 'Listed publisher payout',
    url: adflex, table: adflex, period: 'Rate card retrieved ' + day,
    notes: 'AdFlex publishes earnings per 1,000 confirmed views by visitor location. A listed rate does not establish available traffic, actual revenue or advertiser cost.',
    rows,
  }]
}

export const marketFeeds = [
  { file: 'lebesgue', url: lebesgue, ids, load: async (read, sha, day, prev) => parseLebesgue(await read(), prev) },
  { file: 'remoby', url: remoby, load: async (read, sha, day) => parseRemoby(await read(), day) },
  { file: 'adflex', url: adflex, load: async (read, sha, day) => parseAdflex(await read(), day) },
]
