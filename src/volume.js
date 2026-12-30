import { marketName } from './rateDisplay.js'
import { priorBenchmarks } from './cpcWatch.js'

// This is a display and planning rule for one inventory table. The volume
// column need not have the same cut-off as the publisher's rolling price.
export const lowVolume = r => r.feed === 'adsux' && (!Number.isSafeInteger(r.clicks) || r.clicks < 30)
export const referenceOnly = r => lowVolume(r) || Boolean(r.pending || r.early || r.provisional || r.referenceOnly ||
  r.feed === 'meta-survey' || (r.archived && r.feed === 'adkit-markets'))

// Keep network placement means separate from platform account medians.
// Do not substitute a bid, a niche campaign or a publisher payout.
export function networkCoverage(rows) {
  const coverage = new Map()
  for (const row of rows.filter(lowVolume)) {
    coverage.set(row.market, { row, CPC: [], CPM: [], platforms: [], historical: [], campaigns: [], prior: [], withdrawn: [] })
  }
  for (const r of rows) {
    const item = coverage.get(r.market)
    if (item && r.feed === 'meta-survey' && r.metric === 'CPC' && r.archived && !r.lastFailure &&
      !r.reviewRequired && r.sample?.clicks > 0 && r.sample.spend > 0) item.campaigns.push(r)
    if (!item || r.lastFailure || r.reviewRequired || r.pending ||
      !['CPC', 'CPM'].includes(r.metric) || r.industry !== 'All industries' ||
      r.priceType !== 'Observed ad costs') continue
    if (r.archived) {
      if (r.withdrawnAt && r.metric === 'CPC' && ['dao-push','dao-inpage'].includes(r.feed)) {
        const age = Date.parse(item.row.checked) - Date.parse(r.reportAt?.slice(0,10))
        if (age >= 0 && age <= 7 * 86400000) item.withdrawn.push(r)
      }
      if (['adkit-markets','adkit-mtd'].includes(r.feed) && r.accountSample && r.metric === 'CPC')
        item.historical.push(r)
      continue
    }
    if (['adkit-markets', 'adkit-mtd'].includes(r.feed) && r.accountSample) item.platforms.push(r)
    if (['dao-push', 'dao-pops', 'dao-inpage', 'dao-video'].includes(r.feed) && r.sample?.impressions)
      item[r.metric].push(r)
  }
  for (const item of coverage.values()) {
    const medians = item.platforms.filter(r => r.metric === 'CPC')
    if (medians.every(referenceOnly))
      item.prior = priorBenchmarks(item.historical, item.row.checked)
    if (item.CPC.length || item.platforms.some(r => r.metric === 'CPC')) item.historical = []
    else item.historical = item.historical.sort((a,b) =>
      (b.month ?? b.edition).localeCompare(a.month ?? a.edition) ||
      Number(Boolean(a.provisional)) - Number(Boolean(b.provisional))).slice(0,1)
    item.historical = item.historical.filter(r => !item.prior.includes(r))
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

export function referenceOnlyCpc({CPC, platforms}) {
  const prices = [...CPC, ...platforms.filter(r => r.metric === 'CPC')]
  return prices.length > 0 && prices.every(referenceOnly)
}

export function coverageRows(coverage) {
  const columns = ['google','meta','tiktok','linkedin'].map(name => ['adkit-markets',name])
  for (const name of ['google','meta','tiktok','linkedin']) {
    if (Array.from(coverage.values()).some(c => c.platforms.some(r => r.feed === 'adkit-mtd' && r.platform === name)))
      columns.push(['adkit-mtd',name])
  }
  return Array.from(coverage.values(), ({row, CPC, CPM, platforms, historical, campaigns, prior, withdrawn}) => {
    const hasCpc = CPC.length || platforms.some(r => r.metric === 'CPC')
    const data = {
      country_code: row.market, market: marketName(row.market),
      adsux_listed_clicks: row.clicks, adsux_reference_cpc_usd: row.value,
      adsux_period: row.period, adsux_source: row.table, adsux_revision: row.revision,
      adsux_checked: row.checked, adsux_failed_check: row.lastFailure || '',
      comparison: hasCpc ? 'Separate CPC' : CPM.length || platforms.length ? 'CPM only' : 'No alternative',
      separate_cpc_reference_only: hasCpc ? referenceOnlyCpc({CPC,platforms}) ? 'yes' : 'no' : '',
      cpc_evidence: CPC.length ? 'Paid network mean, click count undisclosed'
        : !hasCpc ? '' : platforms.some(r => r.metric === 'CPC' && !referenceOnly(r))
        ? 'Account median' : platforms.some(r => r.metric === 'CPC' && r.provisional)
        ? 'Includes provisional medians, reference only' : 'Only early account medians, reference only',
    }
    // One line per market. Keep each unit, placement and receipt separate.
    for (const id of ['dao-push', 'dao-inpage', 'dao-pops', 'dao-video']) {
      const r = [...CPC, ...CPM].find(entry => entry.feed === id)
      const prefix = id.replace('-', '_') + '_'
      const unit = ['dao-push', 'dao-inpage'].includes(id) ? 'cpc' : 'cpm'
      data[prefix + unit + '_usd'] = r?.value ?? ''
      data[prefix + 'impressions'] = r?.estimatedDailyVolume ? '' : r?.sample.impressions ?? ''
      data[prefix + 'estimated_daily_impressions'] = r?.estimatedDailyVolume ? r.sample.impressions : ''
      data[prefix + 'period'] = r?.period ?? ''
      data[prefix + 'source'] = r?.url ?? r?.table ?? ''
      data[prefix + 'revision'] = r?.revision ?? ''
      data[prefix + 'checked'] = r?.checked ?? ''
      if (unit === 'cpc') {
        const past = withdrawn.find(r => r.feed === id)
        data[prefix+'archived_cpc_usd'] = past?.value ?? ''
        data[prefix+'archived_report'] = past?.reportAt ?? ''
        data[prefix+'archived_source'] = past?.url ?? ''
        data[prefix+'archived_revision'] = past?.originalRevision ?? ''
        data[prefix+'withdrawn_at'] = past?.withdrawnAt ?? ''
      }
    }
    for (const [feed,name] of columns) {
      const platform = feed === 'adkit-markets' ? name : name + '_' + feed.slice(6)
      const selected = platforms.filter(r => r.platform === name && r.feed === feed)
      for (const metric of ['CPC','CPM']) {
        const r = selected.find(row => row.metric === metric)
        const prefix = platform + '_' + metric.toLowerCase()
        data[prefix + '_median_usd'] = r?.value ?? ''
        data[prefix + '_advertisers'] = r?.accountSample ?? ''
        data[prefix + '_reference_only'] = r && referenceOnly(r) ? 'yes' : ''
        data[prefix + '_p25_usd'] = r?.p25 ?? ''
        data[prefix + '_p75_usd'] = r?.p75 ?? ''
      }
      const [source] = selected
      data[platform + '_period'] = source?.period ?? ''
      data[platform + '_source'] = source?.url ?? ''
      data[platform + '_revision'] = source?.revision ?? ''
      data[platform + '_checked'] = source?.countryChecked ?? ''
      if (feed !== 'adkit-markets') data[platform + '_reported_through'] = source?.reportedThrough ?? ''
    }
    for (const name of ['google','meta','tiktok','linkedin']) {
      const r = prior.find(entry => entry.platform === name)
      const prefix = name + '_archived_20plus_cpc_'
      data[prefix+'usd'] = r?.value ?? ''
      data[prefix+'advertisers'] = r?.accountSample ?? ''
      data[prefix+'period'] = r?.period ?? ''
      data[prefix+'source'] = r?.url ?? ''
      data[prefix+'checked'] = r?.countryChecked ?? ''
      data[prefix+'revision'] = r?.revision ?? ''
    }
    const [past] = historical
    data.archived_cpc_median_usd = past?.value ?? ''
    data.archived_cpc_platform = past?.channel ?? ''
    data.archived_cpc_advertisers = past?.accountSample ?? ''
    data.archived_cpc_period = past?.period ?? ''
    data.archived_cpc_source = past?.url ?? ''
    data.archived_cpc_revision = past?.revision ?? ''
    data.archived_cpc_checked = past?.countryChecked ?? ''
    const [study] = campaigns
    data.historical_facebook_survey_cpc_usd = study?.value ?? ''
    data.survey_spend_usd = study?.sample.spend ?? ''
    data.survey_link_clicks = study?.sample.clicks ?? ''
    data.survey_period = study?.period ?? ''
    data.survey_evidence = study?.table ?? ''
    data.survey_revision = study?.revision ?? ''
    data.survey_checked = study?.checked ?? ''
    return data
  })
}
