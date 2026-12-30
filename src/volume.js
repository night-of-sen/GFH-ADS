import { marketName } from './rateDisplay.js'

// This is a display and planning rule for one inventory table. The volume
// column need not have the same cut-off as the publisher's rolling price.
export const lowVolume = r => r.feed === 'adsux' && (!Number.isSafeInteger(r.clicks) || r.clicks < 30)
export const referenceOnly = r => lowVolume(r) || Boolean(r.pending || r.early || (r.archived && r.feed === 'adkit-markets'))

// Keep network placement means separate from platform account medians.
// Do not substitute a bid, a niche campaign or a publisher payout.
export function networkCoverage(rows) {
  const coverage = new Map()
  for (const row of rows.filter(lowVolume)) {
    coverage.set(row.market, { row, CPC: [], CPM: [], platforms: [], historical: [] })
  }
  for (const r of rows) {
    const item = coverage.get(r.market)
    if (!item || r.lastFailure || r.reviewRequired || r.pending ||
      !['CPC', 'CPM'].includes(r.metric) || r.industry !== 'All industries' ||
      r.priceType !== 'Observed ad costs') continue
    if (r.archived) {
      if (r.feed === 'adkit-markets' && r.accountSample && r.metric === 'CPC') item.historical.push(r)
      continue
    }
    if (r.feed === 'adkit-markets' && r.accountSample) item.platforms.push(r)
    if (['dao-push', 'dao-pops', 'dao-inpage', 'dao-video'].includes(r.feed) && r.sample?.impressions)
      item[r.metric].push(r)
  }
  for (const item of coverage.values()) {
    if (item.CPC.length || item.platforms.some(r => r.metric === 'CPC')) item.historical = []
    else item.historical = item.historical.sort((a,b) => b.month.localeCompare(a.month)).slice(0,1)
  }
  return coverage
}

export function coverageSummary(coverage) {
  const all = Array.from(coverage.values())
  const has = (item, metric) => item[metric].length > 0 || item.platforms.some(r => r.metric === metric)
  return {
    total: all.length,
    cpc: all.filter(c => has(c, 'CPC')).length,
    cpm: all.filter(c => has(c, 'CPM')).length,
    onlyCpm: all.filter(c => !has(c, 'CPC') && has(c, 'CPM')).length,
    missing: all.filter(c => !has(c, 'CPC') && !has(c, 'CPM')).length,
  }
}

export function coverageRows(coverage) {
  return Array.from(coverage.values(), ({row, CPC, CPM, platforms, historical}) => {
    const hasCpc = CPC.length || platforms.some(r => r.metric === 'CPC')
    const data = {
      country_code: row.market, market: marketName(row.market),
      adsux_listed_clicks: row.clicks, adsux_reference_cpc_usd: row.value,
      adsux_period: row.period, adsux_source: row.table, adsux_revision: row.revision,
      adsux_checked: row.checked, adsux_failed_check: row.lastFailure || '',
      comparison: hasCpc ? 'Separate CPC' : CPM.length || platforms.length ? 'CPM only' : 'No alternative',
      cpc_evidence: CPC.length ? 'Paid network mean, click count undisclosed'
        : !hasCpc ? '' : platforms.some(r => r.metric === 'CPC' && !r.early)
        ? 'Account median' : 'Only early account medians, reference only',
    }
    // One line per market. Keep each unit, placement and receipt separate.
    for (const id of ['dao-push', 'dao-inpage', 'dao-pops', 'dao-video']) {
      const r = [...CPC, ...CPM].find(entry => entry.feed === id)
      const prefix = id.replace('-', '_') + '_'
      const unit = ['dao-push', 'dao-inpage'].includes(id) ? 'cpc' : 'cpm'
      data[prefix + unit + '_usd'] = r?.value ?? ''
      data[prefix + 'impressions'] = r?.sample.impressions ?? ''
      data[prefix + 'period'] = r?.period ?? ''
      data[prefix + 'source'] = r?.table ?? ''
      data[prefix + 'revision'] = r?.revision ?? ''
      data[prefix + 'checked'] = r?.checked ?? ''
    }
    for (const platform of ['google', 'meta', 'tiktok', 'linkedin']) {
      const selected = platforms.filter(r => r.platform === platform)
      for (const metric of ['CPC','CPM']) {
        const r = selected.find(row => row.metric === metric)
        const prefix = platform + '_' + metric.toLowerCase()
        data[prefix + '_median_usd'] = r?.value ?? ''
        data[prefix + '_advertisers'] = r?.accountSample ?? ''
        data[prefix + '_reference_only'] = r?.early ? 'yes' : ''
      }
      const [source] = selected
      data[platform + '_period'] = source?.period ?? ''
      data[platform + '_source'] = source?.url ?? ''
      data[platform + '_revision'] = source?.revision ?? ''
      data[platform + '_checked'] = source?.countryChecked ?? ''
    }
    const [past] = historical
    data.archived_cpc_median_usd = past?.value ?? ''
    data.archived_cpc_platform = past?.channel ?? ''
    data.archived_cpc_advertisers = past?.accountSample ?? ''
    data.archived_cpc_period = past?.period ?? ''
    data.archived_cpc_source = past?.url ?? ''
    data.archived_cpc_revision = past?.revision ?? ''
    data.archived_cpc_checked = past?.countryChecked ?? ''
    return data
  })
}
