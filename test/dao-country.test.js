import test from 'node:test'
import assert from 'node:assert/strict'
import { daoFeeds, parseDao, reconcileInventory } from '../scripts/dao-country.mjs'
import { networkCoverage, coverageRows, coverageSummary } from '../src/volume.js'
import { quote } from '../src/rates.js'
import { checkRefresh } from '../scripts/rate-validation.mjs'
import { rateKey } from '../src/rateKey.js'

const day = '2026-12-30'
const check = {checked:day, revision:'a'.repeat(64), tableDigest:'b'.repeat(64)}
const names = new Intl.DisplayNames(['en'], { type: 'region' })
const codes = (
  'US GB MX AR CA BR CO CL EC PE VE CR PA UY PY BO JM DO TT GT HN SV NI PR BS ' +
  'DE IT ES FR NL BE CH AT PT IE DK FI NO SE GR HU CZ PL RU RO SK BG HR SI LT ' +
  'AU NZ CN IN JP KR PH TH SG MY ID VN PK KH LK NP TW HK BD MM KZ MN MO AE SA ' +
  'ZA KE NG EG GH DZ MA TN ET UG TZ CM SN CI AO ZM MZ RW BW NA BJ TG MG LB JO'
).split(' ')
const placements = [
  ['push', 'Push', 'CPC'], ['inpage', 'In Page', 'CPC'],
  ['pops', 'Popunder', 'CPM'], ['video', 'Video', 'CPM'],
]
const row = (cells, tag = 'td') =>
  '<tr>' + cells.map(v => '<' + tag + '>' + v + '</' + tag + '>').join('') + '</tr>'

function fixture(format = 'Push', metric = 'CPC', markets = codes) {
  return [
    '<script>last update: 2 Jan 2030, 10:15 UTC <table>invalid</table></script>',
    '<!-- <table>other placements</table> -->',
    '<h1>' + format + ' traffic volume by country: all platforms, all categories</h1>',
    '<p>Avg is the average price paid for the traffic of the country in the last 24 hours</p>',
    '<p>last update: 30 Dec 2026, 08:15 UTC</p>',
    '<table class="prices">',
    row(['#', 'Country', 'Impressions per day', 'Avg ' + metric, 'Max ' + metric, 'Action'], 'th'),
    ...markets.map((code, index) => row([
      index + 1,
      code ? '<b>' + names.of(code) + '</b> (' + code + ') #' + (200 + index) : 'Undefined #999',
      '1,234,567', metric === 'CPC' ? '$0.01234' : '$2.45', '$9.80', '<button>Buy</button>',
    ])),
    '</table>',
  ].join('\n')
}

test('DAO.AD separates four placements, keeps the paid mean and excludes undefined countries', async () => {
  assert.equal(codes.length, 100)
  for (const [id, format, metric] of placements) {
    const feed = daoFeeds.find(f => f.file === 'dao-' + id)
    const groups = await feed.load(async () => fixture(format, metric, [null, ...codes]), null, day, [])
    checkRefresh([], groups)
    const [group] = groups
    assert.equal(group.format, format)
    assert.equal(group.currency, 'USD')
    assert.equal(group.url, feed.url)
    assert.equal(group.table, feed.url)
    assert.equal(group.reportAt, '2026-12-30T08:15:00.000Z')
    assert.match(group.period, /Previous 24 hours/)
    assert.deepEqual(group.rows.map(r => r.market), codes.toSorted())
    const uk = group.rows.find(r => r.market === 'GB')
    assert.equal(uk.metric, metric)
    assert.equal(uk.value, metric === 'CPC' ? 0.01234 : 2.45)
    assert.equal(uk.high, undefined)
    assert.deepEqual(uk.sample, { impressions: 1234567 })
    assert.equal(/Click count/.test(uk.detail), metric === 'CPC')
  }
})

test('DAO.AD rejects stale, impossible, future and regressing reports, including same-day reversals', () => {
  const html = fixture()
  const previous = parseDao(html, 'push', day)
  assert.deepEqual(parseDao(html, 'push', day, previous), previous)
  for (const date of ['29 Dec 2026, 23:59', '30 Dec 2026, 08:14', '31 Dec 2026, 00:00',
    '30 Feb 2026, 08:15', '30 Dec 2026, 25:15', 'missing']) {
    assert.throws(() => parseDao(html.replace('30 Dec 2026, 08:15', date), 'push', day, previous))
  }
  assert.throws(() => parseDao(html, 'push', '2027-01-07'), /Outdated/)
  const next = parseDao(html.replace('08:15', '08:16').replace('$0.01234', '$0.015'), 'push', day, previous)
  checkRefresh(previous, next)
  const us = ([g]) => ({ ...g, ...g.rows.find(r => r.market === 'US') })
  assert.equal(us(next).value, 0.015)
  assert.equal(rateKey(us(previous)), rateKey(us(next)))
})

test('DAO.AD isolates extreme changes, preserves the prior evidence date and recovers per country', () => {
  const first = parseDao(fixture(), 'push', day)
  const html = fixture().replace('08:15', '10:15').replace('$0.01234', '$1.20').replace('$0.01234', '$0.02')
  const next = parseDao(html, 'push', day, first)
  checkRefresh(first, next)
  const us = next[0].rows.find(r => r.market === 'US')
  assert.ok(us.reviewRequired)
  assert.equal(us.verification,'evidence')
  assert.equal(quote(us,100),null)
  assert.equal(us.pending.value, 1.20)
  assert.equal(us.value, 0.01234)
  assert.equal(us.period, first[0].period)
  assert.equal(next[0].rows.find(r => r.market === 'GB').value, 0.02)
  const later = parseDao(html.replace('10:15','12:15').replace('$1.20','$0.02'), 'push', day, next)
  assert.equal(later[0].rows.find(r => r.market === 'US').reviewRequired, undefined)
  assert.equal(later[0].rows.find(r => r.market === 'US').verification, undefined)
  assert.throws(() => parseDao(html.replaceAll('$0.01234', '$2.00'), 'push', day, first), /Widespread/)
})

test('DAO.AD rejects missing rows, repeated or unknown markets, ambiguous tables and shifted columns', () => {
  const html = fixture()
  for (const bad of [
    fixture('Push', 'CPC', codes.slice(1)), html + '<table></table>',
    html.replace('(GB) #201', '(US) #201'), html.replace('(GB) #201', '(ZZ) #201'),
    html.replace('(GB) #201', '(UK) #201'), html.replace('(GB) #201', 'GB'),
    html.replace('<td>2</td>', '<td>3</td>'), html.replace('<td>1,234,567</td>', ''),
    html.replace('1,234,567', '1,23,456'), html.replace('1,234,567', '0'),
  ]) assert.throws(() => parseDao(bad, 'push', day))
})

test('DAO.AD rejects substituted metrics, segments, currencies, invalid prices and means exceeding maxima', () => {
  const html = fixture()
  for (const bad of [
    fixture('Push', 'CPM'), fixture('In Page', 'CPC'),
    html.replace('Max CPC', 'Max CPM'), html.replace('all platforms', 'mobile only'),
    html.replace('last 24 hours', 'last week'), html.replace('$0.01234', '€0.01234'),
    html.replace('$9.80', '£9.80'), html.replace('$0.01234', '$0'),
    html.replace('$0.01234', '$-0.1'), html.replace('$0.01234', '$9.81'),
    html.replace('$0.01234', '$1e-2'), html.replace('$0.01234', '$0.01 to $0.02'),
  ]) assert.throws(() => parseDao(bad, 'push', day))
})

test('a withdrawn CPC remains dated and cannot become a live substitute or estimate', async () => {
  const old = parseDao(fixture('Push','CPC',[...codes, 'AI']), 'push',day)
  const current = fixture().replace('08:15','09:15')
  const next = parseDao(current,'push',day,old)
  await reconcileInventory('push',next,old,check,day,assert.fail)
  checkRefresh(old,next)
  const archived = next[0].rows.find(r=>r.market==='AI')
  assert.ok(archived.archived)
  assert.equal(archived.reportAt,old[0].reportAt)
  assert.equal(archived.originalRevision,check.revision)
  assert.equal(archived.tableDigest,check.tableDigest)
  assert.equal(quote(archived,200),null)
  const view = networkCoverage([{feed:'adsux',market:'AI',clicks:2,checked:day},
    {...archived,feed:'dao-push',priceType:'Observed ad costs'}])
  assert.equal(coverageSummary(view).cpc,0)
  assert.equal(coverageRows(view)[0].dao_push_cpc_usd,'')
  assert.equal(coverageRows(view)[0].dao_push_archived_cpc_usd,archived.value)
  const replay = parseDao(current,'push',day,next)
  await reconcileInventory('push',replay,next,check,day,assert.fail)
  assert.deepEqual(replay,next)
  const recovered = parseDao(fixture('Push','CPC',[...codes,'AI']).replace('08:15','10:15'),'push',day,next)
  await reconcileInventory('push',recovered,next,check,day,assert.fail)
  assert.equal(recovered[0].rows.find(r=>r.market==='AI').archived,undefined)
})

test('a large inventory loss requires a second matching publication and cannot mask a broken report', async () => {
  const extra = 'AI AG BM KN LC MF SC SX TC VC VI WS YT GF'.split(' ')
  const old = parseDao(fixture('Push','CPC',[...codes,...extra]),'push',day)
  const h = fixture().replace('08:15','10:00')
  const parse = () => parseDao(h,'push',day,old)
  const confirm = read => reconcileInventory('push',parse(),old,check,day,read)
  await assert.rejects(confirm(async()=>h.replace('10:00','10:01')), /date differs/)
  await assert.rejects(confirm(async()=>h.replace('$0.01234','$0.015')), /country confirmation differs/)
  await assert.rejects(reconcileInventory('push',parseDao(fixture(),'push',day),old,check,day,assert.fail),
    /one DAO.AD edition/)
  const next = parse()
  await reconcileInventory('push',next,old,check,day,async url=>{
    assert.equal(url,'https://dao.ad/traffic-volumes/?adFormat=push&osType=&categoryId=')
    return h
  })
  assert.equal(next[0].rows.filter(r=>r.archived).length,extra.length)
  checkRefresh(old,next)
  const replay = parseDao(h,'push',day,next)
  await reconcileInventory('push',replay,next,check,day,assert.fail)
  assert.deepEqual(replay,next)
})
