import assert from 'node:assert/strict'

const countryReport = 'https://adkit.so/resources/how-much-do-facebook-ads-cost'
const dashboard = 'https://adkit.so/benchmarks'
const plain = (s) => s.replace(/<[^>]+>/g, ' ').replaceAll('&#39;', "'")
  .replaceAll('&nbsp;', ' ').replace(/\s+/g, ' ').trim()
const source = (s) => s.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
const cells = (s) => [...s.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(([, tr]) =>
  [...tr.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([, td]) => plain(td)))

function usd(s) {
  assert.match(s, /^\$\d{1,6}\.\d\d$/, 'Invalid AdKit amount')
  const value = Number(s.slice(1))
  assert.ok(value > 0, 'Missing AdKit price')
  return value
}

function observation(market, metric, median, low, high) {
  const row = { market, metric, industry: 'All industries', value: usd(median) }
  if (low !== undefined || high !== undefined) {
    assert.ok(usd(low) <= row.value && row.value <= usd(high), 'AdKit median outside quartiles')
    row.detail = 'Middle 50% of accounts · ' + low + '–' + high
  }
  return row
}

const countryCodes = ('US IL AU DE IE CH GB AT ES CA AE NZ JP NL DK SE BE LU KW QA GR MT FI MY NO SI IT LV ' +
  'CZ EE HR PL PT BR HU BG RO SK SA FR IS ZA MX TH CO CL RS UA AR KE VN EG TN ID PH PK IN').split(' ')
const region = new Intl.DisplayNames('en', { type: 'region' })

// Use the published country table. The dashboard's country picker is rendered
// client-side. A country parameter on a server response can still return global data.
async function countries(read) {
  const html = source(await read())
  const text = plain(html)
  assert.ok(text.includes('800+ ad accounts running Meta ads (Facebook and Instagram) in September 2026') &&
    text.includes('Each account counts once') && text.includes('fewer than 10 advertisers'),
  'AdKit country sample or period changed')
  const tables = [...html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)]
    .map(([, table]) => cells(table)).filter((rows) => rows[0]?.[0] === 'Country')
  assert.equal(tables.length, 1, 'Missing or duplicate AdKit country table')
  const [[header, ...data]] = tables
  assert.deepEqual(header, ['Country', 'Median cost per click', 'Typical range', 'Median CPM'])
  const keyed = new Map(data.map(([country, ...values]) => [country, values]))
  assert.ok(keyed.size === countryCodes.length && data.length === keyed.size, 'AdKit country coverage changed')
  const rows = countryCodes.flatMap((market) => {
    const values = keyed.get(region.of(market))
    assert.equal(values?.length, 3, 'Missing AdKit country ' + market)
    const [click, range, cpm] = values
    const bounds = range.split(' to ')
    assert.equal(bounds.length, 2, 'Invalid CPC quartile interval')
    return [observation(market, 'CPC', click, ...bounds), observation(market, 'CPM', cpm)]
  })
  return [{
    id: 'adkit-meta-country-2026-09', category: 'Paid ads', publisher: 'AdKit',
    channel: 'Meta Ads', platform: 'meta', format: 'All placements · Country',
    period: 'September 2026', stat: 'Median', currency: 'USD', url: countryReport,
    table: countryReport + '#:~:text=57%20countries', extra: dashboard,
    notes: 'AdKit reports 800+ Meta ad accounts across the sample. Each account has equal weight. Every published value represents at least 10 accounts. Country follows the platform’s delivery breakdown. The report combines placements and gives quartiles for CPC only.',
    rows,
  }]
}

const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December']
const platforms = [
  ['Meta', ['CPM', 'CPC', 'CPL', 'CPA', 'CPI']],
  ['Google', ['CPM', 'CPC', 'CPL', 'CPA']],
  ['TikTok', ['CPM', 'CPC', 'CPA']],
  ['LinkedIn', ['CPM', 'CPC']],
]
const cost = { CPA: 'cost per purchase', CPI: 'cost per app install', CPL: 'cost per lead' }
const captionSuffix = ': 25th percentile, median and 75th percentile by month'
const caption = (name, metric) => name === 'Meta' && metric === 'CPC'
  ? 'What is a good CPC for Meta Ads?' : name + ' Ads ' + (cost[metric] || metric)

function monthKey(period) {
  const match = /^([A-Za-z]+) (20\d\d)$/.exec(period)
  assert.ok(match && months.includes(match[1]), 'Invalid AdKit month')
  return match[2] + '-' + String(months.indexOf(match[1]) + 1).padStart(2, '0')
}

// Each platform's summary table contains monthly tables. Scope the observations
// to their own captions, stopping at the innermost closing tag.
function monthlyTables(html) {
  const tables = new Map()
  let start = 0
  for (const match of html.matchAll(/<caption\b[^>]*>([\s\S]*?)<\/caption>/gi)) {
    const label = plain(match[1])
    const context = plain(html.slice(start, match.index))
    start = match.index + match[0].length
    if (!label.endsWith(captionSuffix)) continue
    const title = label.slice(0, -captionSuffix.length)
    assert.ok(!tables.has(title), 'Duplicate AdKit monthly caption')
    const end = html.indexOf('</table>', start)
    assert.ok(end > start && !html.slice(start, end).includes('<table'), 'Invalid monthly table')
    const sample = context.match(/Typical range ([A-Za-z]+ 20\d\d) ([\d,]+\+) advertisers/)
    tables.set(title, { data: cells(html.slice(start, end)), sample })
  }
  return tables
}

async function monthly(read, sha, day, previous = []) {
  const html = source(await read())
  const text = plain(html)
  assert.ok(text.includes('Country All countries') && text.includes('Amounts in USD') &&
    text.includes('Every advertiser has the same weight') && text.includes('at least 10 advertisers'),
  'AdKit filters, units or weights changed')
  const tables = monthlyTables(html)
  const prior = new Map(previous.map((group) => [group.id, group]))
  const current = new Map()
  let window
  for (const [name, metrics] of platforms) {
    const platform = name.toLowerCase()
    for (const metric of metrics) {
      const title = caption(name, metric)
      const found = tables.get(title)
      assert.ok(found, 'AdKit missing ' + title)
      const { data: [head, ...rows], sample } = found
      assert.deepEqual(head, ['Month', '25th percentile', 'Median', '75th percentile'])
      assert.equal(rows.length, 12, 'Incomplete months for ' + title)
      const keys = rows.map(([month]) => monthKey(month))
      window ??= keys
      assert.deepEqual(keys, window, 'AdKit reporting periods differ')
      assert.ok(sample && sample[1] === rows[0][0] && Number(sample[2].replace(/[+,]/g, '')) >= 10,
        'Missing or mismatched latest AdKit sample for ' + title)
      for (const [i, values] of rows.entries()) {
        assert.equal(values.length, 4, 'Malformed AdKit quartiles')
        const [period, low, median, high] = values
        const key = keys[i]
        assert.ok(key < day.slice(0, 7), 'Incomplete or future month in AdKit')
        const id = 'adkit-' + platform + '-' + key
        if (!current.has(id)) current.set(id, {
          id, platform, channel: name + ' Ads', category: 'Paid ads', publisher: 'AdKit', period,
          url: dashboard, table: dashboard + '#:~:text=' + encodeURIComponent(name + ' Ads CPM'),
          currency: 'USD', stat: 'Median', format: 'All countries · Monthly',
          notes: 'AdKit weights each ad account equally and publishes metrics with at least 10 accounts. These figures pool countries and placements. Lead, purchase and install costs use total account spend divided by the corresponding results.',
          rows: [],
        })
        const row = observation('Global', metric, median, low, high)
        const old = prior.get(id)?.rows.find((r) => r.metric === metric)
        // The page gives a sample count for its newest month only.
        const accounts = i === 0 ? sample[2] : old?.accountSample
        if (accounts) {
          row.accountSample = accounts
          row.detail += ' · ' + accounts + ' ad accounts'
        }
        current.get(id).rows.push(row)
      }
    }
  }
  const latest = Date.parse(window[0] + '-01')
  window.forEach((key, i) => {
    const date = new Date(latest)
    date.setUTCMonth(date.getUTCMonth() - i)
    assert.equal(date.toISOString().slice(0, 7), key, 'Gap in AdKit monthly history')
  })
  // Keep older observations under their original period and ID after they
  // leave the 12-month report. Never replace a current month with an older one.
  const archived = previous.filter((group) => !current.has(group.id))
  for (const group of archived) {
    assert.ok(monthKey(group.period) < window.at(-1), 'AdKit monthly coverage regressed')
  }
  return [...current.values(), ...archived.map(group => ({ ...group, archived: true }))]
}

const ghanaUrl = 'https://gietworldwide.com/ghana-facebook-instagram-ads-benchmarks-2026/'

async function ghana(read) {
  const html = source(await read()).replaceAll('&ndash;', '–')
  const text = plain(html)
  assert.ok(text.includes('200 Facebook and Instagram campaigns run for 29 businesses in Ghana') &&
    text.includes('1 January to 20 September 2026') && text.includes('Meta Ads Manager'), 'GIET scope changed')
  const tables = [...html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)]
    .map(([, body]) => cells(body)).filter((rows) => rows[0]?.[0] === 'Cost to reach 1,000 people (CPM)')
  assert.equal(tables.length, 1, 'Missing or duplicate GIET CPM table')
  const [[header, typical, range, weighted]] = tables
  assert.deepEqual(header, ['Cost to reach 1,000 people (CPM)', 'GHS', 'USD'])
  assert.deepEqual([typical[0], range[0], weighted[0]],
    ['Typical campaign (median)', 'Middle half of campaigns', 'Across all spend (weighted)'])
  const price = (s) => {
    assert.match(s, /^GHS \d+\.\d\d$/)
    const value = Number(s.slice(4))
    assert.ok(value > 0)
    return value
  }
  const [lo, hi] = range[1].split(' – ').map(price)
  assert.ok(lo <= price(typical[1]) && price(typical[1]) <= hi)
  const summary = {
    channel: 'Meta Ads', platform: 'meta', category: 'Paid ads', publisher: 'GIET', url: ghanaUrl,
    credit: 'GIET · Ghana Facebook & Instagram Ads Benchmarks 2026',
    period: '1 Jan–20 Sep 2026', currency: 'GHS',
    notes: 'GIET exported Meta Ads Manager results for 200 campaigns from 29 Ghanaian businesses. Ghana identifies the businesses. Delivery locations are unspecified. GIET reports amounts in cedis using its own conversion rates.',
  }
  const observation = (value) => ({ market: 'GH', industry: 'All industries', metric: 'CPM', value: price(value) })
  return [
    { ...summary, id: 'giet-ghana-median-2026', stat: 'Campaign median', format: 'Ghanaian advertisers · Campaigns',
      rows: [{ ...observation(typical[1]), detail: 'Middle 50% of campaigns · ' + range[1] }] },
    { ...summary, id: 'giet-ghana-weighted-2026', stat: 'Spend per 1,000 impressions',
      format: 'Ghanaian advertisers · Pooled impressions', rows: [observation(weighted[1])] },
  ]
}

export const metaCountryFeeds = [
  { file: 'adkit-meta', url: countryReport, load: countries },
  { file: 'adkit-monthly', url: dashboard, load: monthly },
  { file: 'giet-ghana', url: ghanaUrl, load: ghana },
]
