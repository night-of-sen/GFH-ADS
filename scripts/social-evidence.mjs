import assert from 'node:assert/strict'

const kiin = 'https://kiin.co/research/linkedin-cpm-by-country'
const zen = 'https://zenabm.com/linkedin-abm-benchmarks-report'
const base = { channel: 'LinkedIn Ads', platform: 'linkedin', category: 'Paid ads', currency: 'USD' }
const countries = {
  'United States': 'US', Norway: 'NO', Australia: 'AU', 'United Kingdom': 'GB', Germany: 'DE',
  Spain: 'ES', France: 'FR', Sweden: 'SE', 'United Arab Emirates': 'AE', Israel: 'IL', Netherlands: 'NL',
  Denmark: 'DK', Brazil: 'BR', India: 'IN', Finland: 'FI', Poland: 'PL', Italy: 'IT',
  Canada: 'CA', Switzerland: 'CH', Ireland: 'IE', Portugal: 'PT', Austria: 'AT', Belgium: 'BE',
  Singapore: 'SG', Japan: 'JP', Mexico: 'MX', 'South Africa': 'ZA', 'New Zealand': 'NZ',
}
const plain = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/g, ' ')
  .replaceAll('&amp;', '&').replaceAll('&middot;', '·').replace(/\s+/g, ' ').trim()

function report(html, headers, requirements) {
  const body = html.replace(/<!--[\s\S]*?-->|<(script|style|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
  const text = plain(body)
  for (const phrase of requirements) assert.ok(text.includes(phrase), 'Changed source scope: ' + phrase)
  const tables = [...body.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)].map(([, table]) =>
    [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(([, row]) =>
      [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([, cell]) => plain(cell))))
  const matches = tables.filter(([head]) => head?.[0] === 'Country')
  assert.equal(matches.length, 1, 'Missing or duplicate country table')
  const [[head, ...rows]] = matches
  assert.deepEqual(head, headers, 'Country table columns changed')
  assert.ok(rows.every((row) => row.length === head.length), 'Truncated country row')
  assert.equal(new Set(rows.map(([label]) => label)).size, rows.length, 'Duplicate country')
  return { rows, text }
}

function price(amount) {
  assert.match(amount, /^\$\d{1,6}(?:\.\d{2})?$/, 'Expected a USD price')
  const value = Number(amount.slice(1))
  assert.ok(value > 0, 'Invalid price')
  return value
}

function observation(country, metric, format, amount, detail) {
  assert.ok(Object.hasOwn(countries, country), 'Unknown target market ' + country)
  return { market: countries[country], metric, format, industry: 'All industries', value: price(amount), detail }
}

async function kiinCountry(read) {
  const { rows } = report(await read(),
    ['Country', 'Single image CPM', 'Cost per website click', 'Cost per lead'],
    ['8 Sep 2025 to 7 Sep 2026, USD at ECB rates', 'LinkedIn Audience Network excluded',
      'Median advertiser account, single-country campaigns', 'A dot means fewer than 10 accounts'])
  const names = ['United States', 'Norway', 'Australia', 'United Kingdom', 'Germany', 'Spain', 'France',
    'Sweden', 'United Arab Emirates', 'Israel', 'Netherlands', 'Denmark', 'Brazil', 'India']
  assert.deepEqual(rows.map(([name]) => name).sort(), names.sort(), 'Kiin country coverage changed')
  const data = []
  const metrics = [['CPM', 'Single image'], ['CPC', 'Website clicks'], ['CPL', 'Leads']]
  for (const [name, ...values] of rows) {
    values.forEach((cell, i) => {
      if (cell === '·') return
      const parsed = /^(\$\d+(?:\.\d{2})?) \((\d+)\)$/.exec(cell)
      assert.ok(parsed && Number(parsed[2]) >= 10, 'Invalid Kiin price or account count for ' + name)
      const [metric, format] = metrics[i]
      data.push({...observation(name, metric, 'Single-country · ' + format, parsed[1],
        parsed[2] + ' advertiser accounts for this metric.'), accountSample:parsed[2],
        ...(Number(parsed[2]) < 20 && {early:true})})
    })
  }
  assert.deepEqual(metrics.map(([metric]) => data.filter((r) => r.metric === metric).length), [14, 10, 6],
    'Kiin metric coverage changed')
  return [{
    ...base, id: 'kiin-linkedin-country-2026', publisher: 'Kiin Labs', url: kiin, table: kiin,
    period: '8 Sep 2025 – 7 Sep 2026', format: 'Single-country campaigns', stat: 'Median advertiser account',
    credit: 'Kiin Labs Report No. 5 · LinkedIn CPM by country', creditUrl: kiin,
    notes: 'Each campaign targets one country. Kiin excludes LinkedIn Audience Network and converts account currencies to USD at ECB rates. CPM covers single images. CPC counts website clicks. Each metric has its own account sample.',
    rows: data,
  }]
}

// The public report includes the aggregate observations behind each displayed
// price. Read JSON literals only. Never evaluate the page or its scripts.
function targetData(html) {
  const chunks = [...html.matchAll(/<script\b[^>]*>self\.__next_f\.push\((\[[\s\S]*?\])\)<\/script>/gi)]
    .map(([, literal]) => JSON.parse(literal)).filter(([kind, data]) => kind === 1 && typeof data === 'string')
  const payload = chunks.map(([, data]) => data).join('')
  const parts = payload.split('"targetCountries":')
  assert.equal(parts.length, 2, 'Missing or ambiguous ZenABM country evidence')
  const data = parts[1].trimStart()
  assert.ok(data.startsWith('['))
  // Find the end of the country array without reading other report sections.
  let depth = 0
  let quoted = false
  for (let i = 0; i < data.length; i++) {
    const c = data[i]
    if (quoted && c === '\\') { i++; continue }
    if (c === '"') quoted = !quoted
    if (quoted) continue
    if (c === '[') depth++
    if (c === ']' && --depth === 0) return JSON.parse(data.slice(0, i + 1))
  }
  assert.fail('Truncated ZenABM country evidence')
}

const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
function interval(text, day) {
  const match = text.match(/([A-Z][a-z]{2}) (20\d\d)–([A-Z][a-z]{2}) (20\d\d) data · updated monthly/)
  assert.ok(match, 'Missing ZenABM reporting period')
  const [, first, from, last, to] = match
  const a = months.indexOf(first)
  const b = months.indexOf(last)
  const key = to + '-' + String(b + 1).padStart(2, '0')
  assert.ok(a >= 0 && b >= 0 && (to - from) * 12 + b - a === 11 && key < day.slice(0, 7),
    'Unexpected ZenABM reporting period')
  return { id: 'zenabm-country-' + key, period: first + ' ' + from + ' – ' + last + ' ' + to }
}

function reconcile(amount, cost, count, scale = 1) {
  assert.ok(Number.isFinite(cost) && cost > 0 && Number.isSafeInteger(count) && count > 0)
  assert.ok(Math.abs(price(amount) - cost * scale / count) <= 0.00500001,
    'Published cost disagrees with spend and delivery')
}

function verifySpend(summary, cost) {
  const match = /^\$(\d{1,3}(?:,\d{3})*)(?:\.(\d+))?([kM])?$/.exec(summary)
  assert.ok(match, 'Invalid dollar spend')
  const [, integer, fraction = '', suffix] = match
  const unit = suffix === 'M' ? 1e6 : suffix === 'k' ? 1e3 : 1
  const display = Number(integer.replaceAll(',', '') + '.' + fraction) * unit
  assert.ok(Math.abs(cost - display) <= unit / (2 * 10 ** fraction.length), 'Displayed spend mismatch')
}

const usd = (n) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
async function zenCountry(read, sha, day, previous = []) {
  const html = await read()
  const { rows, text } = report(html, ['Country', 'Accounts', 'Ad spend', 'CPM', 'CPC (all clicks)',
    'CTR (all clicks)', 'Cost per landing-page click', 'Pipeline per $1', 'ROAS', 'Deal open rate',
    'Ad spend per deal'], ['Each row covers the ad sets that target that one country only.',
    'Countries with under 5 accounts are left out.', 'spend-weighted averages'])
  const { id, period } = interval(text, day)
  const payload = targetData(html)
  const byName = new Map(payload.map((country) => [country.label, country]))
  assert.equal(rows.shift()?.[0], 'All (global)')
  assert.ok(rows.length >= 5 && rows.length === payload.length && byName.size === rows.length,
    'Country table does not match its supporting data')
  const observations = []
  for (const [name, count, spend, cpm, cpc, ctr, landingCpc] of rows) {
    const market = byName.get(name)
    assert.equal(market?.key, name.toUpperCase().replaceAll(' ', '_'), 'Mismatched ZenABM market')
    const records = market?.report?.ads
    assert.ok(Array.isArray(records), 'Missing aggregate for ' + name)
    const totals = records.filter((r) => r.month === null && r.bucket === null && r.objective === null)
    assert.equal(totals.length, 1, 'Missing or ambiguous totals for ' + name)
    const { teams, costInUsd, impressions, clicks, lpCostInUsd, lpImpressions, landingPageClicks } = totals[0]
    assert.ok(Number.isSafeInteger(teams) && teams >= 5 && String(teams) === count, 'Invalid sample for ' + name)
    verifySpend(spend, costInUsd)
    reconcile(cpm, costInUsd, impressions, 1000)
    reconcile(cpc, costInUsd, clicks)
    assert.equal(ctr, (100 * clicks / impressions).toFixed(2) + '%', 'Click-through rate mismatch')
    const sample = count + ' accounts' + (teams < 15 ? ' (small sample)' : '') + '. '
    const detail = sample + usd(costInUsd) + ' spent on ' + impressions.toLocaleString('en-US') +
      ' impressions and ' + clicks.toLocaleString('en-US') + ' clicks.'
    const counts = {accountSample:count, ...(teams < 20 && {early:true})}
    const total = {...counts, sample:{spend:costInUsd, impressions, clicks}}
    observations.push({...observation(name, 'CPM', 'Single-country · All formats', cpm, detail), ...total},
      {...observation(name, 'CPC', 'Single-country · All clicks', cpc, detail), ...total})
    if (landingCpc === '—') continue
    // Landing-page clicks use a separate spend subset. The November 2026
    // Netherlands figure exceeds total spend, so exclude that cell until fixed.
    assert.ok(Number.isSafeInteger(lpImpressions) && lpImpressions > 0)
    if (lpCostInUsd > costInUsd || lpImpressions > impressions || landingPageClicks > clicks) continue
    reconcile(landingCpc, lpCostInUsd, landingPageClicks)
    observations.push({...observation(name, 'CPC', 'Single-country · Landing-page clicks', landingCpc,
      sample + 'Landing-page subset · ' + usd(lpCostInUsd) + ' spent for ' +
      landingPageClicks.toLocaleString('en-US') + ' landing-page clicks.'), ...counts,
      sample:{spend:lpCostInUsd, impressions:lpImpressions, clicks:landingPageClicks}})
  }
  const group = {
    ...base, id, period, publisher: 'ZenABM', url: zen, table: zen, extra: zen + '/report.md',
    format: 'Single-country ad sets', stat: 'Spend-weighted rate',
    notes: 'B2B LinkedIn ad sets targeting one country. Each rate is checked against reported spend and delivery. The landing-page subset can have a different spend base. Country samples can overlap. Each period covers 12 months.',
    rows: observations,
  }
  const older = previous.filter((g) => g.id !== id)
  assert.ok(older.every((g) => g.id < id), 'ZenABM report date regressed')
  return [group, ...older]
}

export const socialEvidenceFeeds = [
  { file: 'kiin-country', url: kiin, load: kiinCountry },
  { file: 'zenabm-country', url: zen, load: zenCountry },
]
