import data from '../benchmarks.json' with { type: 'json' }

export const studies = data
export const networks = [...new Set(studies.map((study) => study.network))]
export const license = 'https://creativecommons.org/licenses/by/4.0/'
export const changes = 'Category names and columns adapted. Selected figures only.'

export const metrics = {
  cpc: { name: 'Cost per click', unit: 'clicks' },
  cpl: { name: 'Cost per lead', unit: 'leads' },
  cpa: { name: 'Cost per purchase', unit: 'purchases' },
  cpm: { name: 'Cost per 1,000 impressions', unit: 'impressions' },
  ctr: { name: 'Click-through rate', rate: true },
  cvr: { name: 'Conversion rate', rate: true },
  roas: { name: 'Return on ad spend' },
  acos: { name: 'Ad cost as a share of sales', rate: true },
}
export const metricKeys = Object.keys(metrics)
export const metricTitle = (key) => (key === 'acos' ? 'ACoS' : key.toUpperCase())
export const columns = (study) =>
  metricKeys.filter((key) => study.rows.some((row) => row[key] != null))
export const costs = (row) => metricKeys.filter((key) => metrics[key].unit && row[key] > 0)
export const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
export function displayMetric(key, value) {
  if (value == null) return '—'
  if (metrics[key].unit) return usd.format(value)
  return value.toFixed(2) + (metrics[key].rate ? '%' : '×')
}

export function selection(query) {
  const study = studies.find((s) => s.id === query.get('study'))
  const row = study?.rows.find((r) => r.industry === query.get('industry'))
  return { study, row }
}

export function forecastReference(query, channel) {
  const { study, row } = selection(query)
  return row?.cpc > 0 && study.platforms.includes(channel) ? { study, row } : null
}

export const comparableSeries = {
  search: 'Google + Microsoft · Search',
  'meta-leads': 'Meta · Leads',
  'meta-traffic': 'Meta · Traffic',
}
export function priorEdition(study, industry) {
  // Only these series have consecutive editions with comparable reporting periods.
  if (!Object.hasOwn(comparableSeries, study.series)) return null
  const earlier = studies.find(
    (s) =>
      s.series === study.series &&
      s.year === study.year - 1 &&
      s.market === study.market &&
      s.stat === study.stat,
  )
  const row = earlier?.rows.find((r) => r.industry === industry)
  return row ? { year: earlier.year, row } : null
}
export function difference(key, value, earlier) {
  if (value == null || !(earlier > 0)) return null
  const rate = metrics[key].rate
  const n = rate ? value - earlier : ((value - earlier) / earlier) * 100
  return (n > 0 ? '+' : '') + n.toFixed(rate ? 2 : 1) + (rate ? ' pp' : '%')
}

export function estimate(row, key, input, byTarget) {
  if (!costs(row).includes(key)) return null
  const value = Number(input)
  if (
    !Number.isFinite(value) ||
    value <= 0 ||
    value > 1e12 ||
    (byTarget && !Number.isInteger(value))
  )
    return null
  const scale = key === 'cpm' ? 1000 : 1
  return byTarget ? (value * row[key]) / scale : (value * scale) / row[key]
}

export function sortedRows(rows, key, ascending) {
  return [...rows].sort((a, b) => {
    if (a[key] == null || b[key] == null) return Number(a[key] == null) - Number(b[key] == null)
    const diff = key === 'industry' ? a.industry.localeCompare(b.industry, 'en') : a[key] - b[key]
    return ascending ? diff : -diff
  })
}

export function benchmarkRows(reports = studies) {
  return reports.flatMap((s) =>
    s.rows.map((r) => ({
      study: s.id,
      network: s.network,
      platforms: s.platforms.join(' + '),
      report: s.label,
      goal: s.goal,
      market: s.market,
      industry: r.industry,
      period: s.period,
      statistic: s.stat,
      ...Object.fromEntries(
        metricKeys.map((key) => [
          key + (metrics[key].rate ? '_pct' : metrics[key].unit ? '_usd' : '_multiple'),
          r[key] ?? '',
        ]),
      ),
      sample: s.sample,
      notes: s.notes,
      publisher: s.publisher,
      report_url: s.url,
      publisher_snapshot: s.snapshot || '',
      data_table: s.table,
      additional_table: s.check || '',
      study_notes: s.method || '',
      credit: s.credit?.[0] || '',
      credit_url: s.credit?.[1] || '',
      compilation_license: s.credit ? license : '',
      adaptations: changes,
    })),
  )
}

export function searchIndustries(input) {
  const words = input.toLowerCase().trim().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  return studies.flatMap((study) =>
    study.rows
      .filter(
        (r) =>
          r.industry !== 'All industries' &&
          words.every((word) => r.industry.toLowerCase().includes(word)),
      )
      .map((row) => ({ study, row })),
  )
}
