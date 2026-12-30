import { country } from './catalog.js'

export const units = {
  CPC: ['Cost per click', 'clicks'],
  CPM: ['Cost per 1,000 impressions', 'impressions'],
  eCPM: ['Publisher earnings per 1,000 confirmed views', 'confirmed views'],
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
// ICU versions used by the server and browser disagree on these labels.
const fixedNames = new Map([
  ['MO', 'Macao'], ['PS', 'Palestinian Territories'], ['FK', 'Falkland Islands'],
  ['MF', 'Saint Martin (French part)'], ['SX', 'Sint Maarten (Dutch part)'],
])
export const marketName = (m) =>
  singleMarket(m) ? fixedNames.get(m) ?? country(m) : m === 'Unspecified' ? 'Market unspecified' : m

export const fields = [
  'priceType',
  'hideLowVolume',
  'category',
  'region',
  'market',
  'industry',
  'channel',
  'metric',
  'format',
  'q',
]

// Separate observed campaign benchmarks from rate cards, floors and earnings.
const observed = new Set([
  'lebesgue', 'remoby', 'appsflyer-gaming', 'adapty-meta', 'adapty',
  'bench-us', 'bench-ivitskiy', 'bench-sales', 'bench-amazon',
  'quote-market-mirror', 'quote-studio-kit', 'adsux', 'apptweak-apple',
  'agency-google', 'gupta-social', 'ppcmate', 'kiin', 'kiin-cpl',
  'snap-2025', 'snap-2026',
  'adkit-markets', 'adkit-mtd', 'meta-survey', 'kiin-country', 'zenabm-country',
  'tiktok-palmerston', 'tiktok-brazil-health', 'tiktok-elrow', 'tiktok-lavera',
  'tiktok-nonstop', 'tiktok-ninja', 'tiktok-itforce', 'tiktok-maskun',
  'linkedin-jp', 'linkedin-cz', 'chatgpt-synter', 'chatgpt-zoopa',
  'tiktok-mega-image', 'tiktok-profesia', 'tiktok-bite', 'tiktok-wear-balaj',
  'dao-push', 'dao-pops', 'dao-inpage', 'dao-video',
  'google-adkit', 'google-scaley', 'google-br', 'google-pl',
  'google-pl2', 'google-pl3', 'google-sk', 'google-sk2',
  'google-es', 'google-hu', 'google-cl', 'google-fr',
  'adkit-meta', 'adkit-monthly', 'giet-ghana', 'tiktok-metricool',
  'tiktok-methods-bites',
])
export function priceType(feed, category) {
  if (category === 'Affiliates') return 'Affiliate rewards'
  if (category === 'Publisher earnings') return category
  return observed.has(feed) ? 'Observed ad costs' : 'Bids and rate cards'
}

export function monthlyRate(schedule, total) {
  const cents = Math.round(total * 100)
  return schedule.tiers.reduce(
    (active, tier) => cents > Math.round(tier.over * 100) ? tier.rate : active,
    schedule.tiers[0].rate,
  )
}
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

// A validation period or subscription duration is not a tracking window.
export function trackingTerm(row) {
  return (
    row.trackingWindow ||
    row.detail?.match(/\b\d+[- ](?:day|month|year)s? (?:cookie|tracking window)\b/i)?.[0]
  )
}
