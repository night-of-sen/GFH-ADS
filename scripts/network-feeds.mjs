import assert from 'node:assert/strict'

const ppcmate = 'https://ppcmate.com/pop-push-cpm-benchmarks-by-country/'
const kiin = 'https://kiin.co/linkedin-ads-benchmarks'
const kiinCpl = 'https://kiin.co/research/linkedin-cost-per-lead-by-industry'

const clean = (html) => html.replace(/<[^>]+>/g, ' ').replaceAll('&nbsp;', ' ')
  .replaceAll('&amp;', '&').replaceAll('&#8211;', '–').replace(/\s+/g, ' ').trim()

function report(html) {
  const body = html.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  const tables = [...body.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)].map(([, table]) =>
    [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(([, row]) =>
      [...row.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(([, cell]) => clean(cell))))
  return {
    text: clean(body),
    read(headers, minimum) {
      const matches = tables.filter(([header]) => header?.join('|') === headers)
      assert.equal(matches.length, 1, 'Missing or ambiguous table ' + headers)
      const [[header, ...rows]] = matches
      assert.ok(rows.length >= minimum && rows.every((r) => r.length === header.length),
        'Incomplete network table ' + headers)
      assert.equal(new Set(rows.map((r) => r[0])).size, rows.length, 'Duplicate network scope')
      return rows
    },
  }
}

function usd(raw) {
  assert.match(raw, /^\$\d+(?:\.\d+)?$/, 'Invalid reported USD cost')
  const n = Number(raw.slice(1))
  assert.ok(Number.isFinite(n) && n > 0 && n <= 1e6, 'Invalid network cost')
  return n
}

const markets = {
  'United States': 'US', Canada: 'CA', 'United Kingdom': 'GB', Germany: 'DE', Philippines: 'PH',
  Turkey: 'TR', Japan: 'JP', Bangladesh: 'BD', Brazil: 'BR', India: 'IN', Russia: 'RU',
  Egypt: 'EG', Algeria: 'DZ', Indonesia: 'ID', Pakistan: 'PK', Thailand: 'TH',
  Singapore: 'SG', 'New Zealand': 'NZ', Nigeria: 'NG',
}

function parsePpcmate(html) {
  const { text, read } = report(html)
  assert.match(text, /advertisers paid per 1,000 valid impressions/)
  assert.match(text, /at least 3 different advertisers/)
  assert.match(text, /All prices are in USD\. Period: September 30 – October 29, 2026\./)
  assert.match(text, /Pop \(Popunder\) CPM by Country.*Mobile vs desktop pop.*Push CPC by Country/)
  const common = {
    channel: 'PPCmate', publisher: 'PPCmate', category: 'Paid ads', currency: 'USD',
    period: '30 Sep 2026 – 29 Oct 2026', stat: 'Average advertiser cost', url: ppcmate, table: ppcmate,
    notes: 'PPCmate billed traffic after invalid impressions were excluded. A country required at least three advertisers. Device figures pool markets. Advertiser counts and campaign mix are undisclosed.',
  }
  const byMarket = (metric, min) => read('Country|Avg ' + metric, min).map(([country, value]) => {
    assert.ok(Object.hasOwn(markets, country), 'Unmapped PPCmate market')
    return { market: markets[country], industry: 'All industries', metric, value: usd(value) }
  })
  const deviceRows = read('Device|Avg CPM', 3).map(([device, value]) => {
    assert.ok(['Mobile', 'Tablet', 'Desktop'].includes(device))
    return { market: 'Pooled markets', industry: 'All industries', metric: 'CPM',
      format: 'Popunder · ' + device, value: usd(value) }
  })
  return [
    { ...common, id: 'ppcmate-pop-2026', name: 'PPCmate popunder impressions', format: 'Popunder',
      rows: [...byMarket('CPM', 15), ...deviceRows] },
    { ...common, id: 'ppcmate-push-2026', name: 'PPCmate push clicks', format: 'Push notifications',
      rows: byMarket('CPC', 8) },
  ]
}

const regions = {
  US: 'US', Canada: 'CA', UK: 'GB', 'US and Canada': 'US and Canada', DACH: 'DACH',
  Nordics: 'Nordics', Benelux: 'Benelux', 'MENA/Africa': 'MENA and Africa',
  'Europe, other single country (FR, ES, IT, IE, PT, PL…)': 'Europe',
  'Europe, multi-country': 'Europe, multi-country', 'Multi-region (US + Europe etc.)': 'Multi-region',
  APAC: 'Asia Pacific', ANZ: 'Australia and New Zealand', LATAM: 'Latin America',
}

function kiinGroup(id, name, anchor, rows, notes, url = kiin) {
  return {
    id: 'kiin-' + id + '-2026', name, channel: 'LinkedIn Ads', platform: 'linkedin',
    publisher: 'Kiin Labs', category: 'Paid ads', format: name, period: '8 Sep 2025 – 7 Sep 2026',
    currency: 'USD', stat: 'Median advertiser account', url, table: url + '#' + anchor, rows,
    notes: notes + ' Targeting describes selected audiences. An account may appear in several rows.',
  }
}

function label(value) {
  assert.match(value, /^[A-Za-z0-9][A-Za-z0-9., +()·-]{0,110}$/, 'Unexpected targeting label')
  return value
}

function parseKiin(html) {
  const { read, text } = report(html)
  assert.match(text, /8 Sep 2025 to 7 Sep 2026\. Median advertiser account, USD, LinkedIn Audience Network excluded/)
  const groups = []
  const notes = 'Kiin Labs panel excluding LinkedIn Audience Network. CPC counts landing page clicks unless marked as all clicks. Account counts refer to the table row and can vary by metric.'
  const linkedIn = (id, name, anchor, header, min, columns, dimension = 'format') => {
    const rows = []
    for (const record of read(header, min)) {
      const scope = record[0]
      const sample = record.at(-1)
      assert.match(sample, /^[1-9]\d*$/)
      const geo = dimension === 'region'
      if (geo) assert.ok(Object.hasOwn(regions, scope), 'Unknown LinkedIn region')
      else label(scope)
      // quote-studio-kit already tracks the broad Europe single-country sample.
      if (id === 'region' && regions[scope] === 'Europe') continue
      // The dedicated lead generation table is more complete than the cross-tab.
      if (id === 'setup' && scope.endsWith(' · lead generation')) continue
      const market = geo ? regions[scope] : 'Pooled markets'
      const industry = dimension === 'industry' ? scope : 'All industries'
      const title = dimension === 'format' ? name + ' · ' + scope : name
      for (const [index, metric, type] of columns) {
        if (id === 'feed' && record[index] === 'withheld' && type === 'Landing page clicks') continue
        rows.push({
          market, industry, metric, value: usd(record[index]), format: type ? title + ' · ' + type : title,
          detail: sample + ' advertiser accounts in this row.' + (geo ? ' Targeted region “' + scope + '”.' : ''),
        })
      }
    }
    groups.push(kiinGroup(id, name, anchor, rows, notes))
  }
  const pair = [[1, 'CPM'], [3, 'CPC', 'Landing page clicks']]
  const cpm = [[1, 'CPM']]
  const medians = '|CPM|LP CTR|LP CPC|Engagement rate|Accounts'
  const forms = '|CPM|form open rate|form completion (all offers)|leads per 1,000 impressions|Accounts'
  linkedIn('industry', 'Target industry', 'industry', 'Industry targeted' + medians, 145, pair, 'industry')
  linkedIn('region', 'Feed by region', 'region',
    'Region targeted (all feed formats and objectives)|CPM|LP CTR|LP CPC|engagement rate|Accounts', 14, pair, 'region')
  linkedIn('lead-region', 'Lead generation by region', 'region',
    'Region targeted, lead generation objective' + forms, 14, cpm, 'region')
  linkedIn('feed', 'Feed excluding lead generation', 'format',
    'Feed format (every objective except lead generation)|CPM|CTR total|CPC total|LP CTR|LP CPC|engagement rate|Accounts', 10,
    [[1, 'CPM'], [3, 'CPC', 'All clicks'], [5, 'CPC', 'Landing page clicks']])
  linkedIn('lead-format', 'Lead generation', 'format', 'Format on the lead generation objective' + forms, 5, cpm)
  linkedIn('setup', 'Format and objective', 'objective-rules', 'Format · objective' + medians, 26, pair)
  for (const [id, name, minimum] of [
    ['audience', 'Audience type', 3], ['size', 'Cold audience size', 5],
    ['seniority', 'Seniority targeted', 3], ['company', 'Company size targeted', 5],
  ]) linkedIn(id, name, 'audience',
    name + ' (all feed formats)|CPM|LP CTR|LP CPC|engagement rate|Accounts', minimum, pair)
  return groups
}

function parseKiinCpl(html) {
  const { text, read } = report(html)
  assert.match(text, /Median account, USD, 8 Sep 2025 to 7 Sep 2026\./)
  assert.match(text, /Cells under ten accounts are withheld/)
  const rows = []
  const data = read('Industry targeted|Accounts|Campaigns|All forms|Content offer|Demo request', 107)
  for (const [industry, total, , , content, demo] of data) {
    assert.match(total, /^\d+$/)
    assert.ok(Number(total) >= 10)
    // Exclude the blended column. Each offer type has its own sample size.
    for (const [format, cell] of [['Content offer', content], ['Demo request', demo]]) {
      if (cell === 'withheld') continue
      const match = cell.match(/^(\$\d+(?:\.\d+)?) \((\d+)\)$/)
      assert.ok(match && Number(match[2]) >= 10 && Number(match[2]) <= Number(total), 'Invalid lead sample')
      rows.push({
        market: 'Pooled markets', industry: label(industry), metric: 'CPL', value: usd(match[1]),
        format: 'Lead gen form · ' + format, detail: match[2] + ' accounts for this offer type.',
      })
    }
  }
  assert.ok(rows.length >= 30, 'Incomplete lead samples')
  return [kiinGroup('lead-industry', 'LinkedIn leads by target industry', 'full-table', rows,
    'Kiin Labs Report No. 3. Content and demo requests use separate samples. Each cell requires ten advertiser accounts. The definition of a demo lead differs in later reports.', kiinCpl)]
}

export const networkFeeds = [
  { file: 'ppcmate', url: ppcmate, load: async (read) => parsePpcmate(await read()) },
  { file: 'kiin', url: kiin, load: async (read) => parseKiin(await read()) },
  { file: 'kiin-cpl', url: kiinCpl, load: async (read) => parseKiinCpl(await read()) },
]
