import assert from 'node:assert/strict'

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

// Secondary transcriptions may lag corrections. Use them to corroborate a
// previously imported amount, never to override a publisher or advance its date.
export async function corroborate(groups, resolve) {
  const amounts = new Map(groups.flatMap(g => g.rows.map(r => [r.market, r.value])))
  const matched = {}
  const conflicts = []
  for (const [repo, path, parse] of references) {
    try {
      const { sha, raw } = await resolve({repo, path})
      const prices = parse(await raw(path))
      assert.ok(prices.every(([,value]) => Number.isFinite(value) && value > 0))
      for (const [market, value] of prices) {
        if (!amounts.has(market)) continue
        if (value === amounts.get(market))
          matched[market] = 'https://github.com/' + repo + '/blob/' + sha + '/' + path
        else conflicts.push(market)
      }
    } catch {
      console.warn('Secondary Lebesgue reference unavailable or changed in ' + repo)
    }
  }
  return { matched, conflicts }
}
