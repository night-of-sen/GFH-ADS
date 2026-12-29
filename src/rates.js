import paid from '../rates/paid.json' with { type: 'json' }
import installs from '../rates/installs.json' with { type: 'json' }
import adapty from '../rates/adapty.json' with { type: 'json' }
import commissions from '../rates/commissions.json' with { type: 'json' }
import affiliate from '../rates/affiliate-feed.json' with { type: 'json' }
import traffic from '../rates/traffic.json' with { type: 'json' }
import ethicalads from '../rates/ethicalads.json' with { type: 'json' }
import spots from '../rates/spots.json' with { type: 'json' }
import checks from '../rates/checks.json' with { type: 'json' }
import { country, normalize, sortedUnique } from './catalog.js'
import { studies, costs, license as cc } from './benchmarks.js'

export const types = ['Paid ads', 'App acquisition', 'Affiliates', 'Native', 'Niche']
export const units = {
  CPC: ['Cost per click', 'clicks'],
  CPM: ['Cost per 1,000 impressions', 'impressions'],
  CPL: ['Cost per lead', 'leads'],
  CPA: ['Cost per purchase', 'purchases'],
  CPI: ['Cost per install', 'installs'],
  CPT: ['Cost per tap', 'taps'],
  CPD: ['Cost per download', 'downloads'],
  Commission: ['Share of qualifying sales', 'eligible sales'],
  Payout: ['Payout per qualifying event', 'qualifying events'],
  Post: ['Price per sponsored post', 'posts'],
  Week: ['Price per week', 'weeks'],
  Month: ['Price per month', 'months'],
  Package: ['Price per package', 'packages'],
}
export const singleMarket = (m) => /^[A-Z]{2}$/.test(m)
export const marketName = (m) =>
  m === 'MO'
    ? 'Macao'
    : singleMarket(m)
      ? country(m)
      : m === 'Unspecified'
        ? 'Market unspecified'
        : m
const areas = {
  'North America': 'US CA',
  'Latin America & Caribbean': 'MX BR EC CO PE PY AR DO CL PA GT BO CR HN SV',
  Europe:
    'AL HR PT FR UA PL GR IT ES GB LV DE DK BE CZ HU SK BG NL AT IE SI FI SE CH EE NO LU IS CY RO',
  'Middle East & North Africa': 'JO OM AE SA KW MA LB BH IQ EG QA IL DZ TR',
  'Sub-Saharan Africa': 'KE ZA GH',
  'Asia Pacific & Central Asia':
    'AZ MY VN PH MN AU NZ IN TH AM KZ ID KR UZ KH TW NP KG SG CN JP PK MO HK LK',
}
const regions = new Map(
  Object.entries(areas).flatMap(([region, list]) => list.split(' ').map((code) => [code, region])),
)
export function regionOf(market) {
  if (singleMarket(market)) return regions.get(market) || 'Other countries'
  if (market === 'Unspecified') return 'Market unspecified'
  return 'Regions & pooled markets'
}

// Carry over monetary observations from the original industry reports. Keep the pooled search panel intact.
const historical = studies.map((s) => ({
  id: s.id,
  benchmark: true,
  channel:
    s.series === 'search'
      ? 'Google + Microsoft Ads'
      : s.series === 'panel'
        ? 'Google Ads'
        : s.network,
  platform: s.platforms.length === 1 ? s.platforms[0] : undefined,
  format:
    s.series === 'panel'
      ? 'Agency search panel'
      : s.label.split(' · ')[0] + (s.network === 'Amazon Ads' ? ' · ' + s.publisher : ''),
  period: s.period,
  publisher: s.publisher,
  url: s.url,
  table: s.snapshot || s.table,
  extra: s.snapshot ? s.table : undefined,
  stat: s.stat,
  notes: s.sample + '. ' + s.notes,
  currency: 'USD',
  credit: s.credit?.[0],
  creditUrl: s.credit?.[1],
  license: s.credit ? cc : undefined,
  rows: s.rows.flatMap((r) =>
    costs(r).map((key) => ({
      market:
        s.market === 'United States'
          ? 'US'
          : s.market === 'Geography unspecified'
            ? 'Unspecified'
            : 'Mixed markets, mostly Eastern Europe',
      industry: r.industry,
      metric: key.toUpperCase(),
      value: r[key],
    })),
  ),
}))
const sources = [
  [paid, 'Paid ads'],
  [installs, 'App acquisition'],
  [commissions, 'Affiliates'],
  [spots, null, 'spots'],
  [traffic],
  [ethicalads, null, 'ethicalads'],
  [adapty, 'App acquisition', 'adapty'],
  [affiliate, 'Affiliates', 'affiliate-feed'],
  [historical, 'Paid ads'],
]
export const datasets = sources.flatMap(([groups, category, feed]) =>
  groups.map((s) => ({
    ...s,
    category: s.category || category,
    feed,
    checked: checks[feed]?.checked,
    creditUrl: feed === 'affiliate-feed' ? 'https://adtoolbench.com/' : s.creditUrl,
    license: s.license === 'CC BY 4.0' ? cc : s.license,
  })),
)
export const updates = checks
// A link identifies the offer, not its position or the current price.
export function rateKey(row) {
  const scope = [row.market, row.industry, row.metric, row.format, row.currency]
  return row.id + '-' + normalize(scope.join(' ')).replaceAll(' ', '-')
}
const records = datasets.flatMap(({ rows, ...group }) =>
  rows.map((r) => {
    const value = { ...group, ...r, region: regionOf(r.market) }
    if (r.metric === 'Commission') delete value.currency
    return {
      ...value,
      key: rateKey(value),
      keywords: normalize(
        [
          r.market,
          marketName(r.market),
          value.category,
          value.channel,
          value.industry,
          value.format,
          value.metric,
          value.publisher,
          value.period,
        ].join(' '),
      ),
    }
  }),
)
// Start the unfiltered list with one example of each kind of price.
const first = types.map((kind) => records.find((r) => r.category === kind)).filter(Boolean)
export const rates = [...first, ...records.filter((r) => !first.includes(r))]
const markets = new Set(rates.map((r) => r.market).filter(singleMarket))
export const marketCount = markets.size
const marketTerms = new Map([
  ...Array.from(markets, (market) => [market.toLowerCase(), market]),
  ...Array.from(markets, (market) => [normalize(marketName(market)), market]),
  ['uk', 'GB'],
  ['britain', 'GB'],
  ['usa', 'US'],
  ['america', 'US'],
  ['uae', 'AE'],
  ['korea', 'KR'],
  ['turkey', 'TR'],
])
const marketNames = new RegExp(
  '\\b(' + [...marketTerms.keys()].filter((word) => word.includes(' ')).join('|') + ')\\b',
  'g',
)
export const channelCount = new Set(rates.map((r) => r.channel)).size
export const fields = [
  'category',
  'region',
  'market',
  'industry',
  'channel',
  'metric',
  'format',
  'q',
]
export const blank = Object.fromEntries(fields.map((k) => [k, '']))
export function rateFilters(query) {
  return Object.fromEntries(fields.map((k) => [k, (query.get(k) || '').slice(0, 180)]))
}
export function ratePath(filters, key) {
  const query = new URLSearchParams()
  for (const k of fields) if (filters[k]) query.set(k, filters[k])
  if (key) query.set('rate', key)
  return '/tools/rates/' + (query.size ? '?' + query : '')
}
export function filterRates(list, filters, skip) {
  const active = Object.entries(filters).filter(([k, v]) => v && k !== 'q' && k !== skip)
  const search = (filters.q || '')
    .replace(/\s+in\s+/g, ' ')
    .replace(/\b([a-z])\.([a-z])\b/gi, '$1$2')
  const words = normalize(search)
    .replace(marketNames, (term) => marketTerms.get(term).toLowerCase())
    .split(' ')
    .filter(Boolean)
  const tests = words.map((word) => {
    const market = marketTerms.get(word)
    if (market) return (r) => r.market === market
    if (word.length === 2) return (r) => (' ' + r.keywords + ' ').includes(' ' + word + ' ')
    return (r) => r.keywords.includes(word)
  })
  return list.filter((r) => active.every(([k, v]) => r[k] === v) && tests.every((test) => test(r)))
}
export function marketPeers(row) {
  if (!singleMarket(row.market) || row.category === 'Affiliates') return []
  const dimensions = ['id', 'channel', 'industry', 'format', 'metric', 'currency', 'period', 'stat']
  return rates
    .filter(
      (r) =>
        singleMarket(r.market) &&
        r.market !== row.market &&
        dimensions.every((key) => r[key] === row[key]),
    )
    .sort((a, b) => marketName(a.market).localeCompare(marketName(b.market), 'en'))
}
export function facetOptions(filters, key) {
  const selected = filters[key]
  const list = filterRates(rates, filters, key)
  const values = sortedUnique([...list.map((r) => r[key]), ...(selected ? [selected] : [])])
  if (key === 'market')
    values.sort(
      (a, b) =>
        Number(singleMarket(b)) - Number(singleMarket(a)) ||
        marketName(a).localeCompare(marketName(b), 'en'),
    )
  return values
}
export function rateQualifier(rate) {
  if (/maximum|up to|ceiling/i.test(rate.stat)) return 'Up to '
  if (/minimum|starting/i.test(rate.stat)) return 'From '
  return ''
}
const number = (v, dp = 2) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 5, minimumFractionDigits: dp }).format(v)
export function rateLabel(r) {
  const pct = r.metric === 'Commission'
  const fmt = (v) =>
    pct ? number(v, 0) + '%' : number(v, ['KRW', 'JPY'].includes(r.currency) ? 0 : 2)
  return (
    rateQualifier(r) +
    (pct || !r.currency ? '' : r.currency + ' ') +
    fmt(r.value) +
    (r.high != null ? '–' + fmt(r.high) : '')
  )
}
export function quote(r, input) {
  const n = Number(input)
  if (!(n > 0 && n <= 1e12) || (r.metric !== 'Commission' && !Number.isInteger(n))) return null
  const factor = r.metric === 'Commission' ? 100 : r.metric === 'CPM' ? 1000 : 1
  return {
    ...r,
    metric: 'Amount',
    value: (n * r.value) / factor,
    high: r.high != null ? (n * r.high) / factor : undefined,
  }
}
export function rateRows(list = rates) {
  return list.map((r) => ({
    category: r.category,
    region: r.region,
    market: marketName(r.market),
    country_code: singleMarket(r.market) ? r.market : '',
    industry: r.industry,
    channel: r.channel,
    placement: r.format,
    metric: r.metric,
    basis: units[r.metric][0],
    statistic: r.stat,
    value: r.value,
    range_high: r.high ?? '',
    unit: r.metric === 'Commission' ? 'percent' : r.currency,
    period: r.period,
    terms: r.detail || '',
    notes: r.notes,
    publisher: r.publisher,
    source: r.url,
    evidence: r.table || '',
    additional_table: r.extra || '',
    dataset: r.id,
    rate_id: r.key,
    refresh: r.feed ? 'Feed' : 'Editorial',
    feed_checked: r.checked || '',
    credit: r.credit || '',
    credit_url: r.creditUrl || '',
    license: r.license || '',
    license_notice: r.licenseText || '',
  }))
}
