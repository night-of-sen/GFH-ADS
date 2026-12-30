import { marketName } from './rateDisplay.js'

// Keep following these markets after a temporary improvement. Membership is
// independent of the number of clicks currently shown by a particular network.
export const watchedMarkets = 'AI AG BM GF KN LC MF SC SX TC VC VI WS YT'.split(' ')
export const inventoryFeeds = ['adsux', 'dao-push', 'dao-inpage']

const monthIndex = date => {
  const match = /^(20\d\d)-(0[1-9]|1[0-2])(?:-\d\d)?$/.exec(date)
  return match ? Number(match[1])*12 + Number(match[2]) : NaN
}

export function substantialMonth(row, checked) {
  const age = monthIndex(checked) - monthIndex(row.month)
  const accounts = /^(\d{1,3}(?:,\d{3})*|\d+)\+$/.exec(row.accountSample)
  return row.feed === 'adkit-markets' && row.metric === 'CPC' && row.currency === 'USD' &&
    row.industry === 'All industries' && !row.early && !row.provisional && !row.lastFailure &&
    !row.reviewRequired && !row.pending && row.value > 0 && age >= 1 && age <= 6 &&
    Boolean(accounts && Number(accounts[1].replaceAll(',','')) >= 20)
}

// One actual observation per platform. Repeated or overlapping samples are
// never added together. A newer small cohort cannot rewrite the earlier one.
export function priorBenchmarks(archives, checked) {
  const best = new Map()
  for (const r of archives) {
    if (!r.archived || !substantialMonth(r,checked)) continue
    const old = best.get(r.platform)
    if (!old || old.month < r.month) best.set(r.platform,r)
  }
  return [...best.values()].sort((a,b) => b.month.localeCompare(a.month) ||
    a.platform.localeCompare(b.platform,'en'))
}

export function countryTimeline(rows, market, asOf) {
  if (!watchedMarkets.includes(market)) return []
  const months = new Map()
  for (const r of rows) {
    if (r.market !== market || !['google','meta'].includes(r.platform) ||
        !['adkit-markets','adkit-mtd'].includes(r.feed) || r.lastFailure || r.pending || r.reviewRequired ||
        !['CPC','CPM'].includes(r.metric) || r.currency !== 'USD' || r.industry !== 'All industries') continue
    const period = r.month || r.edition
    const age = monthIndex(asOf) - monthIndex(period)
    if (!Number.isInteger(age) || (r.provisional ? r.archived || age !== 0 : age < 1 || age > 6)) continue
    if (!months.has(period)) months.set(period,{period,partial:Boolean(r.provisional)})
    const month = months.get(period)
    const prior = month[r.platform]
    // A price withdrawn after the last observation belongs to the archive.
    // Show a fresher CPM-only report as a gap, even if a prior CPC existed.
    if (!prior || r.countryChecked > prior.countryChecked ||
        (r.countryChecked === prior.countryChecked && r.metric === 'CPC')) month[r.platform] = r
  }
  return [...months.values()].sort((a,b) => b.period.localeCompare(a.period))
}

function status(row) {
  if (row.lastFailure) return 'Last check failed'
  if (row.pending || row.reviewRequired) return 'Held for review'
  if (row.withdrawnAt) return 'No longer listed, archived price'
  if (row.metric !== 'CPC') return 'No verified CPC in this table'
  if (row.feed === 'adsux') return row.clicks >= 30 ? 'At least 30 listed clicks' : 'Below 30 listed clicks'
  if (row.feed.startsWith('dao-')) return 'Paid placement mean, clicks undisclosed'
  if (row.provisional) return 'Provisional'
  if (row.early) return 'Under 20 advertisers'
  return 'Closed month, 20+ advertisers'
}

// Export the actual country table even when only a CPM can be verified.
// An empty CPC field never means a zero price. Never infer CPC from CPM/CTR.
export function watchRows(rates, checks) {
  const output = []
  const watched = new Set(watchedMarkets)
  const byMarket = new Map(watchedMarkets.map(market => [market,new Map()]))
  for (const r of rates) {
    if (!watched.has(r.market)) continue
    const report = ['adkit-markets','adkit-mtd'].includes(r.feed)
    if (!report && !inventoryFeeds.includes(r.feed)) continue
    if (!['CPC','CPM'].includes(r.metric)) continue
    const cells = byMarket.get(r.market)
    // Keep an archived CPC separate if the current table only reports CPM.
    const key = [r.id,r.countryChecked,r.archived ? 'past' : 'current',r.period].join('|')
    if (r.metric === 'CPC' || !cells.has(key)) cells.set(key,r)
  }
  for (const [market,cells] of byMarket) {
    const entries = [...cells.values()]
    for (const feed of inventoryFeeds) {
      if (!checks[feed] || entries.some(r => r.feed === feed)) continue
      const {url, revision, checked, lastFailure} = checks[feed]
      entries.push({market, feed, url, revision, checked, lastFailure,
        channel:feed === 'adsux' ? 'ADSUX' : 'DAO.AD', format:feed === 'dao-push' ? 'Push' :
          feed === 'dao-inpage' ? 'In Page' : 'Network auction traffic'})
    }
    for (const row of entries) {
      const cpc = row.metric === 'CPC' && !row.pending && !row.reviewRequired
      output.push({
        country_code:market, market:marketName(market), channel:row.channel, placement:row.format,
        period:row.period ?? '', reported_through:row.reportedThrough ?? row.reportAt ?? '',
        archived:row.archived ? 'yes' : '', status:status(row),
        cpc_usd:cpc ? row.value : '', p25_usd:cpc ? row.p25 ?? '' : '', p75_usd:cpc ? row.p75 ?? '' : '',
        cpc_advertisers:cpc ? row.accountSample ?? '' : '', listed_clicks:row.clicks ?? '',
        source:row.url, checked:row.withdrawnAt ? row.originalCheck ?? '' : row.countryChecked ?? row.checked,
        failed_check:row.lastFailure ?? '', feed:row.feed,
        feed_revision:row.withdrawnAt ? row.originalRevision ?? '' : row.revision,
        evidence_sha256:row.pending ? '' : row.withdrawnAt ? row.tableDigest ?? '' : row.tableDigest ?? checks[row.feed]?.tableDigest ?? '',
        rate_id:cpc ? row.key : '',
      })
    }
  }
  return output
}
