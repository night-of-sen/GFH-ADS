import assert from 'node:assert/strict'

const base = 'https://dao.ad/traffic-volumes/'
const billing = 'https://wiki.dao.ad/books/billing/page/currencies-fees-exchange-rates'
const names = new Intl.DisplayNames(['en'], {type:'region', fallback:'none'})
const formats = {
  push: ['Push', 'CPC'],
  pops: ['Popunder', 'CPM'],
  inpage: ['In Page', 'CPC'],
  video: ['Video', 'CPM'],
}
const urlFor = id => id === 'push' ? base : base + '?adFormat=' + id
const plain = x => x.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()

function updated(text, day) {
  const match = text.match(/last update:\s*(\d{1,2}) ([A-Z][a-z]{2}) (\d{4}), (\d\d:\d\d) UTC/i)
  assert.ok(match, 'Missing network update date')
  const [, d, m, year, time] = match
  const month = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ').indexOf(m)+1
  const date = year + '-' + String(month).padStart(2,'0') + '-' + d.padStart(2,'0')
  const stamp = date + 'T' + time + ':00.000Z'
  assert.ok(month && Number.isFinite(Date.parse(stamp)) && new Date(stamp).toISOString() === stamp && date <= day,
    'Invalid or future network timestamp')
  assert.ok(Date.parse(day) - Date.parse(date) <= 7 * 86400000, 'Outdated DAO.AD daily report')
  return stamp
}

function dollars(text) {
  assert.match(text, /^\$\d{1,5}(?:\.\d{1,5})?$/, 'Unexpected DAO.AD price or currency')
  const n = Number(text.slice(1))
  assert.ok(n > 0, 'Incomplete network price')
  return n
}

export function parseDao(html, id, day, previous = []) {
  const [format, metric] = formats[id]
  const page = html.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
  const text = plain(page)
  assert.ok(text.includes(format + ' traffic volume by country: all platforms, all categories'),
    'Wrong DAO.AD placement or segment')
  assert.match(text, /Avg is the average price paid for the traffic of the country in the last 24 hours/i)
  const reportAt = updated(text, day)
  if (previous[0]?.reportAt) assert.ok(reportAt >= previous[0].reportAt, 'Older DAO.AD table')
  const tables = [...page.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)]
  assert.equal(tables.length,1,'Missing or ambiguous network table')
  const [heading,...entries] = [...tables[0][1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map(([,tr]) => [...tr.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([,td])=>plain(td)))
  assert.deepEqual(heading,['#','Country','Impressions per day','Avg '+metric,'Max '+metric,'Action'])
  const seen = new Set()
  const prior = previous[0]
  const byMarket = new Map(prior?.rows.map(row => [row.market, row]))
  const rows = []
  for (const [index, cells] of entries.entries()) {
    const [rank, country, volume, avg, max] = cells
    assert.ok(cells.length === 6 && Number(rank) === index + 1, 'Unexpected DAO.AD table layout')
    if (/^Undefined(?: #\d+)?$/i.test(country)) continue
    const market = country.match(/\(([A-Z]{2})\) #\d+$/)?.[1]
    assert.ok(market && !seen.has(market) && names.of(market) && !['EU','UK','ZZ'].includes(market) &&
      new Intl.Locale('en-'+market).region === market, 'Invalid or duplicate market ' + market)
    seen.add(market)
    assert.match(volume, /^[1-9]\d{0,2}(?:,\d{3})*$/)
    const impressions = Number(volume.replaceAll(',',''))
    const value = dollars(avg)
    assert.ok(Number.isSafeInteger(impressions) && value <= dollars(max), 'Network mean exceeds maximum')
    // Daily inventory can be volatile. Quarantine isolated outliers without
    // rolling other markets back or assigning a new date to an old quote.
    const old = byMarket.get(market)
    if (old && (value / old.value > 4 || value / old.value < 0.25)) {
      rows.push({
        ...old, verification:'evidence', period: old.period ?? prior.period, reportAt: old.reportAt ?? prior.reportAt,
        reviewRequired: 'DAO.AD reported a change beyond the fourfold limit. The earlier price and impression count are shown.',
        pending: { value, impressions, reportAt },
      })
      continue
    }
    rows.push({
      market, industry:'All industries', metric, value, sample:{impressions},
      detail: volume + ' estimated daily impressions for this placement across all devices and categories.' +
        (metric === 'CPC' ? ' Click count was not disclosed.' : ''),
    })
  }
  assert.ok(rows.length >= 100, 'Incomplete DAO.AD market table')
  assert.ok(rows.filter(row => row.pending).length <= rows.length * 0.1, 'Widespread DAO.AD price changes')
  const url = urlFor(id)
  return [{
    id:'dao-ad-'+id, channel:'DAO.AD', category:'Paid ads', publisher:'DAO.AD',
    currency:'USD', format, url, table:url, extra:billing, reportAt,
    period:'Previous 24 hours · network update ' + reportAt.slice(0,16).replace('T',' ') + ' UTC',
    stat:'Average paid ' + metric,
    estimatedDailyVolume:true,
    notes:'DAO.AD reports the price advertisers paid on its own network. Daily impressions are estimated traffic volume. The network does not disclose the number of buyers or clicks.',
    rows:rows.sort((a,b) => a.market.localeCompare(b.market,'en')),
  }]
}

// The default landing page can lag the explicit Push filter by one daily
// edition. The filter is the report URL. Keep the original feed identity
// so existing rate links, checks and the price history remain continuous.
export async function reconcileInventory(id, current, previous, checkpoint, day, read) {
  const [group] = current
  const [prior] = previous
  group.url = base + '?adFormat=' + id
  if (!prior) return
  const live = new Set(group.rows.map(r => r.market))
  const past = prior.rows.filter(r => !r.archived)
  const gone = past.filter(r => !live.has(r.market))
  if (gone.length) {
    assert.ok(group.reportAt > prior.reportAt, 'Market loss within one DAO.AD edition')
    assert.ok(gone.length <= past.length * 0.25, 'Widespread DAO.AD country loss')
  }
  // A large membership change needs a matching full report with the
  // all-device and all-category controls stated explicitly. Never substitute
  // a different country, advertiser price, format or day.
  if (gone.length > past.length * 0.1) {
    const url = group.url + '&osType=&categoryId='
    const [other] = parseDao(await read(url), id, day, previous)
    assert.equal(other.reportAt,group.reportAt,'DAO.AD confirmation date differs')
    assert.deepEqual(other.rows,group.rows,'DAO.AD country confirmation differs')
    group.confirmedTable = url
    console.warn('::warning::DAO.AD ' + id + ' archived ' + gone.length +
      ' withdrawn country prices after checking both all-device tables.')
  } else if (prior.reportAt === group.reportAt && prior.confirmedTable) {
    group.confirmedTable = prior.confirmedTable
  }
  for (const row of prior.rows) {
    if (live.has(row.market)) continue
    if (row.archived) {
      group.rows.push(row)
      continue
    }
    const {pending, reviewRequired, ...last} = row
    group.rows.push({...last, archived:true, referenceOnly:true,
      period:last.period ?? prior.period, reportAt:last.reportAt ?? prior.reportAt,
      url:last.url ?? prior.url, withdrawnAt:group.reportAt,
      originalCheck:pending ? null : checkpoint.checked,
      originalRevision:pending ? null : checkpoint.revision,
      tableDigest:pending ? null : checkpoint.tableDigest ?? null})
  }
  group.rows.sort((a,b) => a.market.localeCompare(b.market,'en'))
}

export const daoFeeds = Object.keys(formats).map(id => ({
  file:'dao-'+id, url:urlFor(id),
  load:async (read,sha,day,previous) => parseDao(await read(),id,day,previous),
  ...(formats[id][1] === 'CPC' && {
    reportUrl:base + '?adFormat=' + id,
    reconcile:(...args) => reconcileInventory(id,...args),
  }),
}))
