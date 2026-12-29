// Unlabelled rows can belong to different platforms, so only offer them individually.
export function auditScopes({ channels, rows }) {
  const groups =
    rows.length > 1
      ? channels
          .filter((row) => row.channel.toLowerCase() !== 'unspecified')
          .map((row, index) => ({ id: 'channel-' + index, label: 'Channel · ' + row.channel, row }))
      : []
  const campaigns = rows.map((row, index) => ({
    id: 'row-' + index,
    label: [index + 1, row.campaign, row.channel].join(' · '),
    row,
  }))
  return [...groups, ...campaigns]
}

export function auditMeasures(row, reference, currency, publisher) {
  if (currency !== 'USD') return []
  const measures = []
  function add(key, actual, unit, ...checks) {
    const baseline = reference[key]
    if (!Number.isFinite(actual) || !Number.isFinite(baseline)) return
    measures.push({ key, actual, baseline, unit, checks })
  }
  add('ctr', row.ctr, 'rate', 'clicks')
  add('cpc', row.cpc, 'money', 'clicks')
  add('cpm', row.cpm, 'money')
  // The audit's CPA is spend per reported action. Its meaning comes from the
  // advertiser, and a lead rate cannot stand in for a purchase rate.
  if (reference.cpl != null) {
    add('cpl', row.cpa, 'money', 'leads')
    add('cvr', row.cvr, 'rate', 'clicks', 'leads')
  } else if (reference.cpa != null || reference.roas != null || reference.acos != null) {
    add('cpa', row.cpa, 'money', 'orders')
    // Site purchase rates can use sessions instead of the ad click denominator.
    if (publisher !== 'Triple Whale') add('cvr', row.cvr, 'rate', 'clicks', 'orders')
  }
  add('roas', row.roas, 'multiple', 'revenue')
  if (row.revenue > 0) add('acos', (row.spend / row.revenue) * 100, 'rate', 'revenue')
  return measures
}

export function benchmarkDifferences(measures, confirmed) {
  if (!confirmed.context) return []
  return measures
    .filter((measure) => measure.checks.every((key) => confirmed[key]))
    .map((measure) => ({ ...measure, difference: measure.actual - measure.baseline }))
}

export function benchmarkPath(studyId, industry) {
  return (
    '/tools/benchmarks/?study=' +
    encodeURIComponent(studyId) +
    '&industry=' +
    encodeURIComponent(industry)
  )
}
