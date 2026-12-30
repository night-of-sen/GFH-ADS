import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { watchedMarkets } from '../src/cpcWatch.js'

const dashboard = 'https://adkit.so/benchmarks'
const titles = { google:'Google', meta:'Meta', tiktok:'TikTok', linkedin:'LinkedIn' }
const names = new Intl.DisplayNames('en', {type:'region', fallback:'none'})
const exceptions = { FK:'Falkland Islands (Islas Malvinas)', MO:'Macao', HK:'Hong Kong' }
const periodName = month => month.length === 4 ? month : new Date(month+'-01').toLocaleString('en-US', {
  month:'long', year:'numeric', timeZone:'UTC',
})
const clean = s => s.replaceAll('&amp;', '&').replaceAll('&#39;', "'").replace(/\s+/g,' ').trim()

export function reportMonth(html, day) {
  const text = clean(html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<[^>]*>/g,' '))
  for (const term of ['Amounts in USD', 'at least 10 advertisers', 'Every advertiser has the same weight',
    'Country follows each platform']) assert.ok(text.includes(term), 'AdKit methodology changed: ' + term)
  const date = text.match(/Google Ads benchmarks, ([A-Za-z]+ 20\d\d): 25th percentile, median and 75th percentile per metric/)
  assert.ok(date, 'Missing AdKit monthly release')
  const month = new Date('1 ' + date[1] + ' 00:00 UTC').toISOString().slice(0,7)
  assert.ok(periodName(month) === date[1] && month < day.slice(0,7) &&
    Date.parse(day) - Date.parse(month+'-01') < 75 * 86400000, 'Stale or unfinished AdKit month')
  return month
}

export function parseMarket({code, label, platform, caption, text, url:observedUrl}, month, partial = false) {
  assert.ok(Object.hasOwn(titles, platform) && /^[A-Z]{2}$/.test(code) && !['EU','UK','ZZ'].includes(code))
  assert.ok(label && (exceptions[code] ?? names.of(code)) === label, 'AdKit market mismatch: ' + code)
  const period = periodName(month) + (partial ? ' so far' : '')
  const short = titles[platform] + ' Ads benchmarks' + (platform === 'meta' ? ' (Facebook and Instagram)' : '')
  const expected = short + ', ' + period + ', ' + label + ': 25th percentile, median and 75th percentile per metric'
  assert.equal(clean(caption), expected, 'Stale or global AdKit caption')
  const table = clean(text)
  const tableDigest = createHash('sha256').update(table).digest('hex')
  assert.ok(table.includes('Metric 25th percentile Median 75th percentile Spread'), 'AdKit column order changed')
  const url = dashboard + '?period=' + month + '&platform=' + platform + '&country=' + code
  if (observedUrl) assert.equal(observedUrl, url, 'Unexpected country report link')
  const rows = []
  for (const [metric, prefix] of [['CPM', 'CPM Cost per 1,000 impressions '], ['CPC', 'CPC Cost per click ']]) {
    const parts = table.split(prefix)
    assert.equal(parts.length,2,'Missing or repeated ' + metric + ' for ' + code)
    if (parts[1].startsWith('— — — Not enough cohort data')) continue
    const match = parts[1].match(/^(\$\d{1,6}\.\d\d) (\$\d{1,6}\.\d\d) (\$\d{1,6}\.\d\d) Typical range ((?:[A-Za-z]+ )?20\d\d(?: so far)?) (early data \(under 20 advertisers\)|[\d,]+\+ advertisers) (.{1,65}?) Middle 50% (\$\d+\.\d\d) (\$\d+\.\d\d) Median (\$\d+\.\d\d) /)
    assert.ok(match, 'Missing quartiles or advertiser sample for ' + code + ' ' + metric)
    const [,low,median,high,date,sample,location,mid2,low2,high2] = match
    assert.ok(date === period && location === label && low === low2 && high === high2 && median === mid2,
      'Wrong country or conflicting AdKit numbers')
    const [p25, value, p75] = [low,median,high].map(s => Number(s.slice(1)))
    assert.ok(p25 <= value && value <= p75, 'Unordered AdKit range')
    if (!value) continue // Below published precision. Do not infer a free click.
    const early = sample.startsWith('early')
    assert.ok(early || Number(sample.split('+')[0].replaceAll(',','')) >= 20, 'Invalid advertiser count')
    rows.push({
      market:code, metric, value, industry:'All industries', url, accountSample:early ? '10–19' : sample.split(' ')[0],
      p25, p75, tableDigest, ...(early && {early:true}),
      detail:(early ? 'Early sample of 10–19 advertisers' : sample) + ' · Middle 50% of accounts ' + low + '–' + high + '.',
    })
  }
  return rows
}

// Older editions and unavailable cells keep their own date and direct source.
// A transient browser failure must never manufacture a new observation.
export function marketGroups(records, month, day, previous = []) {
  const current = new Map()
  const seen = new Set()
  for (const record of records) {
    const {platform, code} = record
    const pair = platform + '-' + code
    assert.ok(!seen.has(pair), 'Duplicate AdKit market ' + pair)
    seen.add(pair)
    const rows = parseMarket(record, month)
    if (!rows.length) continue
    const id = 'adkit-market-' + platform + '-' + month
    if (!current.has(id)) current.set(id, {
      id, platform, channel:titles[platform] + ' Ads', category:'Paid ads', publisher:'AdKit',
      currency:'USD', stat:'Median advertiser account', format:'All placements · Monthly by country',
      url:dashboard, table:dashboard, month, period:periodName(month),
      notes:'AdKit uses the platform’s location breakdown, with at least ten advertisers per published figure. Each advertiser counts once. USD conversion uses monthly exchange rates. Campaign types are combined. The advertiser count is not a click count.',
      rows:[],
    })
    current.get(id).rows.push(...rows.map(r => ({...r, countryChecked:day})))
  }
  assert.ok(current.size > 0, 'No verified AdKit country reports')
  const key = r => r.market + '-' + r.metric
  for (const prior of previous) {
    assert.ok(prior.month <= month, 'AdKit country report regressed')
    const group = current.get(prior.id)
    if (!group) {
      current.set(prior.id, prior.month === month && prior.rows.every(r => r.countryChecked === day)
        ? prior : { ...prior, archived:true })
      continue
    }
    const keys = new Set(group.rows.map(key))
    for (const row of prior.rows) if (!keys.has(key(row)))
      group.rows.push(row.countryChecked === day ? row : { ...row, archived:true })
  }
  for (const group of current.values()) group.rows.sort((a,b)=>key(a).localeCompare(key(b),'en'))
  return [...current.values()].sort((a,b)=>b.month.localeCompare(a.month) || a.id.localeCompare(b.id,'en'))
}

// A backfill can only add receipts to an earlier closed edition. Never
// change the active edition or its verification date when importing it.
export function addClosedReports(records, month, day, previous) {
  const active = previous.find(g => !g.archived)
  assert.ok(active && month < active.month && active.month < day.slice(0,7), 'Expected an earlier closed month')
  const d = new Date(month + '-01T00:00:00Z')
  const m = d.toLocaleString('en-US',{month:'short',timeZone:'UTC'})
  const last = new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()
  for (const record of records) {
    assert.equal(record.range, m + ' 1 to ' + m + ' ' + last + ', ' + d.getUTCFullYear(), 'Incomplete historical month')
    assert.ok(record.url, 'Missing historical report URL')
  }
  const earlier = marketGroups(records,month,day,previous.filter(g => g.month === month))
  return [...previous.filter(g => g.month !== month), ...earlier.map(g => ({...g,archived:true}))]
    .sort((a,b) => b.month.localeCompare(a.month) || a.id.localeCompare(b.id,'en'))
}

export const marketReportFeed = {
  file:'adkit-markets', url:dashboard,
  async load(read, sha, day, previous) {
    const month = reportMonth(await read(), day)
    const {renderMarkets} = await import('./adkit-browser.mjs')
    const records = []
    const old = previous.filter(g => g.month === month).flatMap(g => g.rows)
    // A same-day rerun checks a live control and spends the remaining time
    // on missing platform/country pairs. Each weekly sweep starts afresh.
    const skipPairs = new Set(previous.filter(g => g.month === month && !g.archived)
      .flatMap(g => g.rows.filter(r => !r.archived && r.countryChecked === day &&
        (!watchedMarkets.includes(r.market) || r.tableDigest))
        .map(r => g.platform + '-' + r.market)))
    const replay = skipPairs.size && old.every(r => r.archived || r.countryChecked === day)
    skipPairs.delete('google-FR')
    const options = {skipPairs, platforms:['linkedin','tiktok','google','meta'],
      deadline:Date.now() + (replay ? 7 : 39) * 60000}
    await renderMarkets(month, async record => { records.push(record) }, options)
    const groups = marketGroups(records, month, day, previous)
    const fresh = groups.flatMap(g => g.archived ? [] : g.rows.filter(r => !r.archived))
    assert.ok(fresh.length >= old.length * 0.9, 'Incomplete AdKit country refresh')
    if (fresh.length < previous.filter(g => !g.archived).flatMap(g => g.rows).length * 0.9)
      console.warn('::warning::AdKit has limited new-month coverage. Earlier reports retain their original period.')
    return groups
  },
}
