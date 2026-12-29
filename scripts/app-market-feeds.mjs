import assert from 'node:assert/strict'

// These are transcriptions of fixed editions. Only import corrections within
// the same table, publisher, currency, quarter and measurement scope.
const repo = 'best-trading-indicator-tools/mobile-apps-chat'
const gaming = 'content/founders/appsflyer/library.json'
const meta = 'content/founders/adapty-meta-ads/library.json'
const category = 'App acquisition'
const systems = ['iOS', 'Android']
const placements = [
  'Instagram Reels', 'Instagram Stories', 'Instagram Feed',
  'Facebook Reels', 'Facebook Feed', 'Facebook Stories',
]
const slug = (name) => name.toLowerCase().replaceAll(' ', '-')
const gamingIds = systems.map((os) => 'appsflyer-gaming-' + slug(os) + '-q3-2026')
const metaId = (name) => 'adapty-meta-' + slug(name) + '-q3-2026'
const metaIds = ['apps', 'country', ...placements, ...systems, 'category', 'video', 'image'].map(metaId)
const countries = new Map(Object.entries({
  Australia: 'AU', Brazil: 'BR', Canada: 'CA', France: 'FR', Germany: 'DE',
  India: 'IN', Indonesia: 'ID', Japan: 'JP', Malaysia: 'MY', Mexico: 'MX',
  Philippines: 'PH', Thailand: 'TH', UK: 'GB', US: 'US', Vietnam: 'VN',
  'United States': 'US', 'United Kingdom': 'GB', Norway: 'NO', Switzerland: 'CH',
  Netherlands: 'NL', Sweden: 'SE', Argentina: 'AR', Turkey: 'TR', Chile: 'CL', Colombia: 'CO',
}))

function market(name) {
  assert.ok(countries.has(name), 'Unknown reporting market ' + name)
  return countries.get(name)
}

function usd(text) {
  assert.match(text, /^\$\d{1,7}\.\d{2}$/, 'Expected a US dollar price')
  const value = Number(text.slice(1))
  assert.ok(value > 0, 'Missing prices cannot be recorded as zero')
  return value
}

function library(text, path, sha, day) {
  assert.match(sha, /^[0-9a-f]{40}$/)
  const data = JSON.parse(text)
  assert.equal(data.version, 1)
  const table = 'https://github.com/' + repo + '/blob/' + sha + '/' + path
  return (id, url, scope, columns) => {
    const matches = data.documents.filter((doc) => doc.id === id)
    assert.equal(matches.length, 1, 'Missing or ambiguous table ' + id)
    const [doc] = matches
    assert.equal(doc.url, url)
    assert.equal(doc.type, 'article')
    assert.equal(doc.evidence, 'verified')
    assert.match(doc.checkedAt, /^\d{4}-\d\d-\d\d$/)
    assert.ok(doc.checkedAt <= day && doc.checkedAt >= '2026-10-01', 'Invalid evidence date')
    assert.ok(doc.summary.startsWith(scope), 'Different report scope for ' + id)
    const [header, divider, ...rows] = doc.summary.split(/\r?\n/)
      .filter((line) => line.trim().startsWith('|')).map((line) => {
        assert.ok(line.trim().endsWith('|'), 'Truncated table ' + id)
        const parts = line.trim().slice(1, -1).split('|').map((cell) => cell.trim())
        assert.ok(parts.length === columns.length && parts.every(Boolean), 'Malformed row in ' + id)
        return parts
      })
    assert.deepEqual(header, columns, 'Unexpected columns in ' + id)
    assert.ok(divider.every((s) => /^-{3,}$/.test(s)) && rows.length, 'Invalid table ' + id)
    const at = text.indexOf('"id": "' + id + '"')
    const anchor = at < 0 ? '' : '#L' + text.slice(0, at).split('\n').length
    return { url, table: table + anchor, rows }
  }
}

// Never silently drop a reported market, move an observation to another
// segment or keep an old price when parsing a revised table fails.
function renew(previous, id, source, rows) {
  const prior = previous.find((g) => g.id === id)
  assert.ok(prior && prior.url === source.url && prior.currency === 'USD' && prior.period === 'Q3 2026',
    'Incompatible app benchmark ' + id)
  const key = (r) => [r.market, r.industry, r.metric].join('|')
  const indexed = new Map(rows.map((row) => [key(row), row]))
  assert.equal(indexed.size, rows.length, 'Duplicate observation in ' + id)
  assert.equal(indexed.size, prior.rows.length, 'Changed coverage in ' + id)
  const ordered = prior.rows.map((row) => {
    assert.ok(indexed.has(key(row)), 'Missing observation ' + key(row))
    return indexed.get(key(row))
  })
  return { ...prior, category, table: source.table, extra: prior.extra || prior.table, rows: ordered }
}

async function loadGaming(read, sha, day, previous) {
  const get = library(await read(gaming), gaming, sha, day)
  const source = get('appsflyer-gaming-q3-2026-cpi',
    'https://www.appsflyer.com/blog/measurement-analytics/gaming-app-market-benchmarks-q3/#h-cost-per-install-cpi',
    'AppsFlyer gaming app market benchmarks, Q3 2026 ',
    ['Genre', 'Country', 'iOS CPI', 'Android CPI'])
  return gamingIds.map((id, i) => {
    assert.equal(previous.find((g) => g.id === id)?.format, 'Gaming · ' + systems[i])
    const rows = source.rows.flatMap(([industry, country, ...prices]) => {
      if (prices[i] === '–') return []
      return [{ market: market(country), industry, metric: 'CPI', value: usd(prices[i]) }]
    })
    return renew(previous, id, source, rows)
  })
}

function price(metric, amount, range) {
  const row = { market: 'Global', industry: 'Subscription apps', metric, value: usd(amount) }
  if (range !== undefined) {
    const bounds = range.split('-').map(usd)
    assert.ok(bounds.length === 2 && bounds[0] <= row.value && row.value <= bounds[1],
      'Median outside reported quartiles')
    const label = metric === 'CPC' ? 'Link clicks · Middle 50% of apps ' : 'Middle 50% of apps · '
    row.detail = label + range.replace('-', '–')
  }
  return row
}

async function loadMeta(read, sha, day, previous) {
  const get = library(await read(meta), meta, sha, day)
  function report(name, page, columns) {
    const url = 'https://adapty.io/meta-ads-benchmarks/assets/meta-ads-subscription-apps-q3-2026.pdf#page=' + page
    const source = get('adapty-meta-' + name, url, 'Q3 2026 subscription apps; source page ' + page + '.', columns)
    const cells = new Map(source.rows.map(([label, ...values]) => [label, values]))
    assert.equal(source.rows.length, cells.size, 'Duplicate segment in ' + name)
    return { ...source, page, name, cells, at(label) {
      assert.ok(cells.has(label), 'Missing ' + label + ' in ' + name)
      return cells.get(label)
    } }
  }
  const groups = []
  const add = (name, source, rows) => groups.push(renew(previous, metaId(name), source, rows))
  const baseline = report('baseline', 5, ['Metric', 'Median', 'P25-P75'])
  add('apps', baseline, ['CPI', 'CPM', 'CPC (link)'].map((label) =>
    price(label.slice(0, 3), ...baseline.at(label))))
  const country = report('country-cpm', 25, ['Country', 'Median CPM'])
  add('country', country, country.rows.map(([name, cpm]) => ({ ...price('CPM', cpm), market: market(name) })))
  const slots = report('placements', 8, ['Placement', 'CPM', 'CTR (link)', 'CPI'])
  for (const name of placements) {
    const [cpm, , cpi] = slots.at(name)
    add(name, slots, [price('CPI', cpi), price('CPM', cpm)])
  }
  const os = report('platforms', 17, ['Metric', ...systems])
  systems.forEach((name, i) => add(name, os, [price('CPI', os.at('CPI')[i], os.at('CPI P25-P75')[i])]))
  const genres = report('categories', 22,
    ['App Store primary genre', 'CPM', 'D7 ROAS', 'Cost per paying user', 'Payers per $1,000'])
  add('category', genres, genres.rows.map(([industry, cpm]) => ({ ...price('CPM', cpm), industry })))
  const formats = report('formats', 12, ['Format', 'CPM', 'CTR (link)', 'D7 cost per payer', 'D7 ROAS'])
  for (const name of ['Video', 'Image']) add(name, formats, [price('CPM', formats.at(name)[0])])

  function segment(source, id, format, period, notes, rows) {
    const { url, page, table, name } = source
    const extra = groups[0].extra.replace('/baseline.webp', '/' + name + '.webp')
    assert.ok(extra.endsWith('/' + name + '.webp'))
    groups.push({
      id, channel: 'Meta Ads', platform: 'meta', category, format, period,
      publisher: 'Adapty', url, table, extra, stat: 'Reported CPM', notes, currency: 'USD',
      credit: 'Adapty State of Meta Ads 2026 · Q3 2026, p. ' + page, rows,
    })
  }
  const monthly = report('monthly', 7, ['Month (2026)', 'CPM', 'CTR (link)'])
  for (const month of ['April', 'May', 'June', 'July', 'August', 'September']) {
    segment(monthly, 'adapty-meta-monthly-' + slug(month) + '-2026', 'Subscription apps · Monthly',
      month + ' 2026', 'Monthly Meta Ads CPM for subscription apps. Adapty includes April to June for comparison.',
      [price('CPM', monthly.at(month)[0])])
  }
  const ages = report('audiences', 9, ['Age', 'CPM', 'CTR (link)'])
  segment(ages, metaId('age'), 'Subscription apps by age', 'Q3 2026',
    'Meta estimates audience age. These CPMs cover subscription apps across the study markets.',
    ['18-24', '25-34', '35-44', '45-54', '55-64', '65+'].map((band) => ({
      ...price('CPM', ages.at(band)[0]), format: 'Subscription apps · Age ' + band.replace('-', '–'),
    })))
  return groups
}

export const appMarketFeeds = [
  { file: 'appsflyer-gaming', repo, path: gaming, ids: gamingIds, load: loadGaming },
  { file: 'adapty-meta', repo, path: meta, ids: metaIds, load: loadMeta },
]
