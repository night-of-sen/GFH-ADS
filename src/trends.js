import {
  studies,
  metrics,
  costs,
  estimate,
  difference,
  benchmarkRows,
  comparableSeries,
} from './benchmarks.js'

// Require the same measure, industry, audience and reporting basis in every edition.
export function buildTrends(reports) {
  const trends = []
  for (const [series, label] of Object.entries(comparableSeries)) {
    const editions = reports.filter((s) => s.series === series).sort((a, b) => a.year - b.year)
    const latest = editions.at(-1)
    if (
      editions.length < 2 ||
      !editions.every(
        (s, i) =>
          s.market === latest.market &&
          s.stat === latest.stat &&
          s.network === latest.network &&
          s.goal === latest.goal &&
          (!i || s.year === editions[i - 1].year + 1),
      )
    )
      continue
    for (const row of latest.rows) {
      const points = editions.map((study) => ({
        study,
        row: study.rows.find((r) => r.industry === row.industry),
      }))
      for (const metric of costs(row)) {
        if (!points.every((p) => p.row?.[metric] > 0)) continue
        trends.push({
          series,
          label,
          industry: row.industry,
          metric,
          points: points.map((p) => ({ ...p, value: p.row[metric] })),
        })
      }
    }
  }
  return trends
}
export const trends = buildTrends(studies)
export function trendFor({ series, industry, metric }) {
  const key = metric?.toLowerCase()
  return trends.find(
    (t) => t.series === series && t.industry === industry && (!key || key === t.metric),
  )
}
export function trendPath(trend, from) {
  const { series, industry, metric } = trend
  const query = new URLSearchParams({ series, industry, metric })
  if (from) query.set('from', from)
  return '/tools/trends/?' + query
}
export function trendRequest(query) {
  const criteria = Object.fromEntries(query)
  const match = trendFor(criteria)
  const trend = match || trends[0]
  const earlier = trend.points.slice(0, -1)
  const baseline = earlier.find((p) => String(p.study.year) === criteria.from)
  const invalid =
    (['series', 'industry', 'metric'].some((key) => query.has(key)) && !match) ||
    (query.has('from') && (!match || !baseline))
  return { trend, from: (baseline || earlier.at(-1)).study.year, invalid }
}
export function trendSummary(trend, from, quantity) {
  const current = trend.points.at(-1)
  const prior = trend.points.slice(0, -1).find((p) => p.study.year === from)
  if (!prior) return null
  const amount = estimate(current.row, trend.metric, quantity, true)
  const previous = estimate(prior.row, trend.metric, quantity, true)
  const change = (current.value - prior.value) / prior.value
  return {
    current,
    prior,
    amount,
    previous,
    change,
    delta: difference(trend.metric, current.value, prior.value),
    impact: amount === null ? null : Math.round(amount * 100) - Math.round(previous * 100),
    unit: metrics[trend.metric].unit,
  }
}
export function editionRows(trend) {
  return trend.points.map(({ study, row, value }) => {
    const [source] = benchmarkRows([{ ...study, rows: [row] }])
    return {
      series: trend.label,
      edition: study.year,
      industry: row.industry,
      metric: trend.metric.toUpperCase(),
      value_usd: value,
      market: study.market,
      period: study.period,
      statistic: study.stat,
      sample: study.sample,
      notes: study.notes,
      publisher: study.publisher,
      source: study.url,
      evidence: study.snapshot || study.table,
      data_table: study.table,
      credit: source.credit,
      credit_url: source.credit_url,
      license: source.compilation_license,
      adaptations: source.adaptations,
    }
  })
}
