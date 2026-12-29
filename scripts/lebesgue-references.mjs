import assert from 'node:assert/strict'
import { marketCode } from './market-feeds.mjs'

const source = 'https://lebesgue.io/facebook-ads/facebook-cpm-by-country'
const countries = {
  USA: 'US', SAU: 'SA', GBR: 'GB', AUS: 'AU', CAN: 'CA', ARE: 'AE', DEU: 'DE',
  NLD: 'NL', CHE: 'CH', SWE: 'SE', NOR: 'NO', SGP: 'SG', FRA: 'FR', JPN: 'JP',
  ESP: 'ES', ITA: 'IT', KOR: 'KR', POL: 'PL', MYS: 'MY', ROU: 'RO', MEX: 'MX',
  PHL: 'PH', ZAF: 'ZA', BRA: 'BR', CHL: 'CL', IND: 'IN',
}

function regionalJson(text) {
  const data = JSON.parse(text)
  assert.ok(data._source_url === source && data._period === '2026' &&
    data.channel === 'meta' && data.metric === 'cpm_usd')
  return Object.entries(countries).map(([code, market]) => [market, data.by_country[code]])
}

function mena(text) {
  const lines = text.split(/\r?\n/).filter(line =>
    line.startsWith('| Meta CPM by market (e-com) |') &&
    line.includes('[Lebesgue country CPM data, 2026](' + source + ')'))
  assert.equal(lines.length, 1)
  const [, qa, kw, eg] = lines[0].match(/Qatar \$([\d.]+) · KSA \$[\d.]+ · UAE \$[\d.]+ · Kuwait \$([\d.]+) · \*\*Egypt \$([\d.]+)\*\* \|/)
  return [['QA', Number(qa)], ['KW', Number(kw)], ['EG', Number(eg)]]
}

function colombia(text) {
  const data = JSON.parse(text)
  const entries = [...data.benchmarks, ...data.benchmarks_extended].filter(r =>
    r.source_url === source && r.region === 'brazil' && r.year === 2026 &&
    r.metric === 'cpm' && r.channel === 'facebook' && r.unit === 'usd' && r.industry === 'ecommerce')
  assert.equal(entries.length, 1)
  const [, value] = entries[0].note.match(/, Colombia \$(\d+(?:\.\d+)?), Chile \$/)
  return [['CO', Number(value)]]
}

const references = [
  ['Chiver/hachimi-ecom', 'webapp/src/data/lebesgue-cpm.json', regionalJson],
  ['growthack88/growth-marketing-os', 'benchmarks/paid-ads-benchmarks.md', mena],
  ['DarkWorldCoder/market-mirror', 'benchmarks/launch_patterns.json', colombia],
]

export const mirrors = [
  'https://marketingtoolsranked.com/benchmarks/facebook-cpm-by-country-2026.html',
  'https://adsbeast.pro/benchmarks',
]

export function parseMirror(html, url) {
  assert.ok(mirrors.includes(url))
  const page = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/\s+/g, ' ')
  assert.ok(page.includes('href="' + source + '"'), 'Missing publisher attribution')
  const twoColumns = url === mirrors[0]
  const heading = twoColumns ? 'Meta Ads CPM by country, 2026 ecommerce benchmark' : 'aria-label="Meta CPM by country"'
  const at = page.indexOf(heading)
  assert.ok(at >= 0 && at === page.lastIndexOf(heading))
  if (twoColumns) assert.match(page.slice(at, at + 450), /Lebesgue.*USD per 1,000 impressions/)
  else {
    assert.match(page, /Facebook Ads CPM by Country: 2026 Ecommerce Benchmarks/)
    assert.ok(page.slice(Math.max(0, at - 500), at).includes('Ecommerce advertisers using Lebesgue'))
  }
  const table = page.slice(at).match(/<table\b[^>]*>.*?<\/table>/)?.[0]
  assert.ok(table)
  const [header, ...rows] = [...table.matchAll(/<tr\b[^>]*>(.*?)<\/tr>/g)].map(([,row]) =>
    [...row.matchAll(/<t[hd]\b[^>]*>(.*?)<\/t[hd]>/g)].map(([,text]) => text.replace(/<[^>]*>/g, '').trim()))
  assert.deepEqual(header, twoColumns ? ['Country','CPM','Tier','Country','CPM','Tier'] : ['Country','CPM'])
  const map = new Map()
  for (const row of rows) {
    assert.equal(row.length, header.length)
    for (const index of twoColumns ? [0,3] : [0]) {
      const market = marketCode(row[index])
      assert.ok(market && !map.has(market), 'Unknown or repeated market ' + row[index])
      assert.match(row[index + 1], /^\$\d+\.\d{2}$/)
      const value = Number(row[index+1].slice(1))
      assert.ok(value > 0)
      map.set(market, value)
    }
  }
  assert.equal(map.size, 52, 'Incomplete Lebesgue transcription')
  return map
}

// Secondary transcriptions may lag corrections. Use them to corroborate a
// previously imported amount, never to override a publisher or advance its date.
export async function corroborate(groups, resolve, get) {
  const amounts = new Map(groups.flatMap(g => g.rows.map(r => [r.market, r.value])))
  const matched = {}
  const conflicts = new Set()
  const tables = []
  function compare(prices, url) {
    let count = 0
    for (const [market, value] of prices) {
      if (!amounts.has(market)) continue
      if (value !== amounts.get(market)) conflicts.add(market)
      else {
        matched[market] ??= url
        count++
      }
    }
    if (get) tables.push({url, matches:count})
  }
  if (get) for (const url of mirrors) {
    try {
      compare(parseMirror(await get(url), url), url)
    } catch {
      console.warn('Lebesgue transcription unavailable or changed at ' + url)
    }
  }
  if (Object.keys(matched).length < amounts.size) for (const [repo, path, parse] of references) {
    try {
      const { sha, raw } = await resolve({repo, path})
      const prices = parse(await raw(path))
      assert.ok(prices.every(([,value]) => Number.isFinite(value) && value > 0))
      compare(prices, 'https://github.com/' + repo + '/blob/' + sha + '/' + path)
    } catch {
      console.warn('Secondary Lebesgue reference unavailable or changed in ' + repo)
    }
  }
  for (const market of conflicts) delete matched[market]
  return { matched, conflicts: [...conflicts], ...(get && {tables}) }
}
