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
const fixedNames = new Map([['MO', 'Macao'], ['PS', 'Palestinian Territories']])
export const marketName = (m) =>
  singleMarket(m) ? fixedNames.get(m) ?? country(m) : m === 'Unspecified' ? 'Market unspecified' : m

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
