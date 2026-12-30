import adapty from '../rates/adapty.json' with { type: 'json' }
import affiliate from '../rates/affiliate-feed.json' with { type: 'json' }
import ethicalads from '../rates/ethicalads.json' with { type: 'json' }
import spots from '../rates/spots.json' with { type: 'json' }
import checks from '../rates/checks.json' with { type: 'json' }
import { rateKey } from './rateKey.js'
import { lowVolume, referenceOnly, networkCoverage } from './volume.js'
import { marketName, singleMarket, trackingTerm, units, monthlyRate, priceType } from './rateDisplay.js'
import { normalize, sortedUnique } from './catalog.js'
import collected from '../rates/collected.json' with { type: 'json' }
import { license as cc } from './benchmarks.js'

export { rateKey }
export * from './rateDisplay.js'

export const types = ['Paid ads', 'App acquisition', 'Affiliates', 'Native', 'Niche', 'Publisher earnings']
const areas = {
  'North America': 'US CA BM GL PM',
  'Latin America & Caribbean': 'MX BR EC CO PE PY AR DO CL PA GT BO CR HN SV KY AW BS PR TC VI BB AG UY JM TT BZ DM GD GP MQ KN LC VC NI VE CU HT AI BQ CW FK GF GY MS SR SX VG BL MF',
  Europe:
    'AL HR PT FR UA PL GR IT ES GB LV DE DK BE CZ HU SK BG NL AT IE SI FI SE CH EE NO LU IS CY RO AD FO GI GG IM JE LI MC SM VA MT LT RU BA RS XK ME MK MD BY AX SJ',
  'Middle East & North Africa': 'JO OM AE SA KW MA LB BH IQ EG QA IL DZ TR TN LY IR PS SY EH YE',
  'Sub-Saharan Africa': 'KE ZA GH SC BW MU NA RE NG CV AO CM CI GQ SZ GA LS SN TZ UG BJ BF BI CF TD KM CG DJ CD ET GN GW LR MG MW ML MR YT MZ NE RW ST SL SO SS SD TG ZM ZW ER GM SH',
  'Asia Pacific & Central Asia':
    'AZ MY VN PH MN AU NZ IN TH AM KZ ID KR UZ KH TW NP KG SG CN JP PK MO HK LK BN GU AS PF NC MP GE BD CK FJ MH PG FM PW WS TJ TO TM VU AF BT IO CX CC KI NR NU NF KP TK TV UM WF LA MM MV SB TL',
  'Antarctica & remote territories': 'AQ BV TF HM GS PN',
}
const regions = new Map(
  Object.entries(areas).flatMap(([region, list]) => list.split(' ').map((code) => [code, region])),
)
export function regionOf(market) {
  if (singleMarket(market)) return regions.get(market) || 'Other countries'
  if (market === 'Unspecified') return 'Market unspecified'
  return 'Regions & pooled markets'
}

const sources = [
  ...Object.entries(collected).map(([feed, groups]) => [groups, null, feed]),
  [spots, null, 'spots'],
  [ethicalads, null, 'ethicalads'],
  [adapty, 'App acquisition', 'adapty'],
  [affiliate, 'Affiliates', 'affiliate-feed'],
]
export const datasets = sources.flatMap(([groups, category, feed]) =>
  groups.map((s) => ({
    ...s,
    category: s.category || category,
    priceType: priceType(feed, s.category || category),
    feed,
    checked: checks[feed]?.checked,
    lastFailure: checks[feed]?.lastFailure,
    alternateSource: checks[feed]?.via,
    revision: checks[feed]?.revision,
    ...(checks[feed]?.tableDigest && {tableDigest:checks[feed].tableDigest}),
    verification: s.verification || (checks[feed]?.url ? 'publisher' : 'extracted'),
    creditUrl: feed === 'affiliate-feed' ? 'https://adtoolbench.com/' : s.creditUrl,
    license: s.license === 'CC BY 4.0' ? cc : s.license,
  })),
)
export const updates = checks
const records = datasets.flatMap(({ rows, ...group }) =>
  rows.map((r) => {
    const value = { ...group, ...r, region: regionOf(r.market) }
    const refs = checks[group.feed]?.references
    if (refs?.matched[r.market]) {
      value.corroboration = refs.matched[r.market]
      value.corroboratedOn = refs.checked || group.lastFailure
    }
    if (refs?.conflicts.includes(r.market))
      value.reviewRequired = 'A secondary source disagrees with this price. The prior publisher value is shown.'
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
export const coverage = networkCoverage(rates)
const markets = new Set(rates.map((r) => r.market).filter(singleMarket))
export const marketCount = markets.size
const marketTerms = new Map([
  ...Array.from(markets, (market) => [market.toLowerCase(), market]),
  ...Array.from(markets, (market) => [normalize(marketName(market)), market]),
  ['uk', 'GB'],
  ['st martin', 'MF'],
  ['saint martin', 'MF'],
  ['sint maarten', 'SX'],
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
export function filterRates(list, filters, skip) {
  const active = Object.entries(filters).filter(([k, v]) => v && k !== 'q' && k !== 'hideLowVolume' && k !== skip)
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
  return list.filter((r) =>
    !(filters.hideLowVolume === '1' && lowVolume(r)) &&
    active.every(([k, v]) => r[k] === v) && tests.every((test) => test(r)))
}
export function marketPeers(row) {
  if (referenceOnly(row) || !singleMarket(row.market) || row.category === 'Affiliates') return []
  const dimensions = ['id', 'channel', 'industry', 'format', 'metric', 'currency', 'period', 'stat']
  return rates
    .filter(
      (r) =>
        singleMarket(r.market) && !referenceOnly(r) &&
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
export function quote(r, input) {
  if (referenceOnly(r)) return null
  const n = Number(input)
  if (!(n > 0 && n <= 1e12) || (r.metric !== 'Commission' && !Number.isInteger(n))) return null
  const factor = r.metric === 'Commission' ? 100 : ['CPM', 'eCPM'].includes(r.metric) ? 1000 : 1
  const schedule = r.monthlyTiers
  const cap = r.commissionCap
  if ((schedule || cap) && Math.round(n * 100) / 100 !== n) return null
  const rate = schedule ? monthlyRate(schedule, n) : r.value
  return {
    ...r,
    metric: 'Amount',
    currency: schedule?.currency || cap?.currency || r.currency,
    value: Math.min((n * rate) / factor, cap?.amount ?? Infinity),
    high: !schedule && r.high != null ? (n * r.high) / factor : undefined,
  }
}
export function rateRows(list = rates) {
  return list.map((r) => ({
    category: r.category,
    price_type: r.priceType,
    region: r.region,
    market: marketName(r.market),
    country_code: singleMarket(r.market) ? r.market : '',
    industry: r.industry,
    channel: r.channel,
    placement: r.format,
    metric: r.metric,
    basis: units[r.metric][0],
    statistic: r.stat,
    listed_clicks: r.clicks ?? '',
    sample_status: lowVolume(r) ? 'Below 30 listed clicks' : r.feed === 'adsux' ? 'At least 30 listed clicks' : '',
    reference_only: referenceOnly(r) ? 'yes' : '',
    archived: r.archived ? 'yes' : '',
    sample_accounts: r.accountSample ?? '',
    country_checked: r.countryChecked ?? '',
    p25: r.p25 ?? '',
    p75: r.p75 ?? '',
    sample_ads: r.sample?.ads ?? '',
    sample_spend: r.sample?.spend ?? '',
    sample_clicks: r.sample?.clicks ?? '',
    sample_impressions: r.estimatedDailyVolume ? '' : r.sample?.impressions ?? '',
    estimated_daily_impressions: r.estimatedDailyVolume ? r.sample?.impressions : '',
    reporting_window: r.reportingWindow ?? '',
    reported_through: r.reportedThrough ?? '',
    provisional: r.provisional ? 'yes' : '',
    value: r.value,
    range_high: r.high ?? '',
    unit: r.metric === 'Commission' ? 'percent' : r.currency,
    period: r.period,
    terms: r.detail || '',
    tracking_window: r.category === 'Affiliates' ? trackingTerm(r) || '' : '',
    payout_minimum: r.payoutMinimum || '',
    payout_schedule: r.payoutSchedule || '',
    commission_cap: r.commissionCap?.amount ?? '',
    cap_currency: r.commissionCap?.currency ?? '',
    cap_unit: r.commissionCap?.unit ?? '',
    cap_basis: r.commissionCap?.basis ?? '',
    monthly_tiers: r.monthlyTiers ? JSON.stringify(r.monthlyTiers) : '',
    brand_ceiling: r.ceilingConflict?.brand.amount ?? '',
    brand_unit: r.ceilingConflict?.brand.unit ?? '',
    network_ceiling: r.ceilingConflict?.network.amount ?? '',
    network_unit: r.ceilingConflict?.network.unit ?? '',
    network_terms: r.ceilingConflict?.network.url ?? '',
    network_checked: r.ceilingConflict?.network.checked ?? '',
    notes: r.notes,
    publisher: r.publisher,
    source: r.url,
    evidence: r.table || '',
    additional_table: r.extra || '',
    dataset: r.id,
    rate_id: r.key,
    refresh: r.feed ? 'Feed' : 'Editorial',
    feed_checked: r.checked || '',
    failed_check: r.lastFailure || '',
    publisher_alternate: r.alternateSource || '',
    corroborated_on: r.corroboratedOn || '',
    corroborating_source: r.corroboration || '',
    feed: r.feed || '',
    feed_revision: r.revision || '',
    evidence_sha256: r.pending ? '' : r.tableDigest || r.sourceSha256 || '',
    withdrawn_at: r.withdrawnAt ?? '',
    original_check: r.originalCheck ?? '',
    original_revision: r.originalRevision ?? '',
    verification: r.verification,
    review_required: r.reviewRequired || '',
    credit: r.credit || '',
    credit_url: r.creditUrl || '',
    license: r.license || '',
    license_notice: r.licenseText || '',
  }))
}
