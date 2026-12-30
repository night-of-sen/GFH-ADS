import assert from 'node:assert/strict'
import { parseMarket, reportMonth } from './adkit-markets.mjs'
import { watchedMarkets } from '../src/cpcWatch.js'

const dashboard = 'https://adkit.so/benchmarks'
const names = { google:'Google', meta:'Meta', linkedin:'LinkedIn', tiktok:'TikTok' }
const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
const two = n => String(n).padStart(2, '0')
const key = r => r.market + '-' + r.metric

// The active platform supplies its own cut-off. For example, TikTok can
// finish reporting a day earlier than Google in the same dashboard.
function cutoff(range, period, day) {
  const parts = /^([A-Z][a-z]{2}) 1 to ([A-Z][a-z]{2}) ([1-9]|[12]\d|3[01]), (20\d\d)$/.exec(range)
  assert.ok(parts, 'Unrecognized AdKit partial period')
  const [, from, to, date, year] = parts
  const end = year + '-' + two(months.indexOf(to)+1) + '-' + two(date)
  assert.ok(day.startsWith(period + '-') && end.startsWith(period + '-') &&
    from === to && end <= day &&
    Date.parse(day) - Date.parse(end) <= 7 * 86400000 &&
    new Date(end).toISOString().slice(0,10) === end, 'Stale or invalid AdKit reporting window')
  return end
}

export function currentGroups(records, period, day, previous = []) {
  assert.equal(period, day.slice(0,7), 'Expected the current month')
  const window = 'Month to date'
  const groups = new Map()
  const seen = new Set()
  for (const record of records) {
    const { code, platform, range } = record
    const id = 'adkit-mtd-' + platform + '-' + period
    const pair = platform + '-' + code
    assert.ok(!seen.has(pair), 'Repeated provisional report ' + pair)
    seen.add(pair)
    const through = cutoff(range, period, day)
    const rows = parseMarket(record, period, true)
    if (!rows.length) continue
    if (!groups.has(id)) groups.set(id, {
      id, platform, channel:names[platform] + ' Ads', category:'Paid ads', publisher:'AdKit',
      currency:'USD', stat:'Median advertiser account', format:'All placements · ' + window,
      provisional:true, reportingWindow:window, edition:period, period:range + ' · provisional',
      reportedThrough:through, url:dashboard, table:dashboard,
      notes:'An unfinished period. Each advertiser has equal weight. The platform reports location. AdKit requires at least ten advertisers per figure. Account counts do not measure clicks. This window overlaps other reports and is excluded from estimates.',
      rows:[],
    })
    const group = groups.get(id)
    assert.equal(group.reportedThrough, through, 'Mixed dates within one platform')
    group.rows.push(...rows.map(row => ({...row, countryChecked:day})))
  }
  assert.ok(groups.size, 'No verified provisional AdKit observations')
  for (const prior of previous) {
    assert.ok(prior.edition <= period, 'AdKit provisional edition regressed')
    const group = groups.get(prior.id)
    if (!group) {
      groups.set(prior.id, {...prior, archived:true})
      continue
    }
    assert.ok(group.reportedThrough >= prior.reportedThrough, 'AdKit cutoff regressed')
    const keys = new Set(group.rows.map(key))
    for (const row of prior.rows) if (!keys.has(key(row))) {
      group.rows.push({...row, archived:true, period:row.period ?? prior.period,
        reportedThrough:row.reportedThrough ?? prior.reportedThrough})
    }
  }
  for (const group of groups.values()) group.rows.sort((a,b) => key(a).localeCompare(key(b),'en'))
  return [...groups.values()].sort((a,b) => b.edition.localeCompare(a.edition) || a.id.localeCompare(b.id,'en'))
}

export function provisionalFeed() {
  return {
    file:'adkit-mtd', url:dashboard,
    async load(read, sha, day, previous, gaps = []) {
      reportMonth(await read(), day)
      const period = day.slice(0,7)
      const active = previous.filter(g => !g.archived && g.edition === period)
        .flatMap(g => g.rows.filter(r => !r.archived))
      if (active.length && active.every(row => row.countryChecked === day)) return previous
      const {renderMarkets} = await import('./adkit-browser.mjs')
      const records = []
      const focus = [...new Set([...watchedMarkets, ...gaps])]
      await renderMarkets(period, async record => { records.push(record) }, {
        partial:true, platforms:['google','meta','tiktok','linkedin'], deadline:Date.now()+9*60000,
        codesByPlatform:{google:focus,meta:focus},
      })
      const groups = currentGroups(records, period, day, previous)
      const fresh = groups.filter(g => !g.archived).flatMap(g => g.rows.filter(r => !r.archived))
      if (fresh.length < active.length * 0.9)
        console.warn('::warning::AdKit ' + period + ' partial coverage declined. Missing observations kept as archives.')
      return groups
    },
  }
}
