import test from 'node:test'
import assert from 'node:assert/strict'
import { addClosedReports, marketGroups } from '../scripts/adkit-markets.mjs'
import { pendingMarkets, feeds } from '../scripts/refresh-rates.mjs'
import { countryTimeline, inventoryFeeds, priorBenchmarks, substantialMonth, watchRows, watchedMarkets } from '../src/cpcWatch.js'
import { networkCoverage, coverageSummary, coverageRows, referenceOnlyCpc } from '../src/volume.js'
import { quote } from '../src/rates.js'
import { checkRefresh } from '../scripts/rate-validation.mjs'

const day = '2026-12-30'
const adsux = {market:'AI', metric:'CPC', value:0.02, feed:'adsux', checked:day, clicks:2}
const report = {market:'AI', feed:'adkit-markets', industry:'All industries', currency:'USD', accountSample:'20+',
  metric:'CPC', platform:'google', value:0.2, priceType:'Observed ad costs', archived:true,
  month:'2026-06', countryChecked:day, period:'June 2026', key:'past', id:'past', url:'https://example.com/report'}
test('a recent completed cohort never increases the current sample or reprices the latest month', () => {
  const latest = {...report, month:'2026-11', period:'November 2026', id:'current', value:0.11, key:'current',
    accountSample:'10–19', early:true, archived:false}
  const data = networkCoverage([adsux, report, latest])
  const item = data.get('AI')
  assert.equal(referenceOnlyCpc(item),true)
  assert.deepEqual(item.prior,[report])
  assert.deepEqual(item.historical,[])
  const [row] = coverageRows(data)
  assert.equal(row.google_cpc_median_usd,0.11)
  assert.equal(row.google_archived_20plus_cpc_usd,0.20)
  assert.equal(row.google_archived_20plus_cpc_period,'June 2026')
  assert.equal(row.adsux_listed_clicks,2)
  assert.equal(quote(report,100),null)
  assert.equal(quote(latest,100),null)
  assert.equal(coverageSummary(networkCoverage([adsux,report])).cpc,0)
  const full = networkCoverage([adsux,report,{...latest,early:false,accountSample:'30+'}])
  assert.equal(full.get('AI').prior.length,0)
})
test('calendar-month boundary, quality checks and distinct platform samples', () => {
  assert.ok(substantialMonth(report,day))
  assert.equal(substantialMonth(report,'2027-01-01'),false)
  assert.ok(substantialMonth({...report,month:'2026-12'},'2027-01-01'))
  for (const bad of [{accountSample:'10–19'},{accountSample:'19+'},{accountSample:undefined},{metric:'CPM'},
    {month:'2026-12'},{month:'2026-05'},{month:'2026-13'},{month:'2027-01'},{early:true},{provisional:true},
    {pending:true},{lastFailure:day},{reviewRequired:'flagged'},{currency:'EUR'},{industry:'Tourism'},{value:0}])
    assert.equal(substantialMonth({...report,...bad},day),false)
  const newer = {...report,month:'2026-09',accountSample:'1,000+'}
  const other = {...report,month:'2026-08',platform:'meta'}
  assert.deepEqual(priorBenchmarks([report,newer,other,{...other,month:'2026-10',early:true}],day),[newer,other])
})
test('the CPC evidence CSV distinguishes unavailable, suppressed, failed and historical receipts', () => {
  const meta = {...report,id:'meta',platform:'meta',metric:'CPM',archived:false}
  const checks = {'dao-push':{checked:day,url:'https://example.com/push'},'dao-inpage':{lastFailure:day}}
  const rows = watchRows([adsux,meta,report,{...report,metric:'CPM'},{...report,market:'US'}],checks)
  assert.equal(new Set(rows.map(r=>r.country_code)).size,watchedMarkets.length)
  assert.ok(!rows.some(r=>r.country_code==='US'))
  const ai = rows.filter(r=>r.country_code==='AI')
  assert.equal(ai.length,5)
  const [missing] = ai.filter(r=>r.feed==='dao-push')
  assert.ok(!missing.cpc_usd && missing.source === checks['dao-push'].url)
  assert.equal(ai.find(r=>r.feed==='dao-inpage').status,'Last check failed')
  assert.equal(ai.find(r=>r.rate_id==='past').archived,'yes')
  assert.equal(ai.find(r=>r.feed==='adsux').listed_clicks,2)
  assert.equal(ai.find(r=>r.feed==='adkit-markets'&&!r.archived).cpc_advertisers,'')
  assert.equal(ai.filter(r=>r.cpc_usd!=='').length,2)
})
test('the daily set uses registered public feeds and weekly discovery follows new gaps', () => {
  const selected = feeds.filter(f=>inventoryFeeds.includes(f.file))
  assert.equal(selected.length,3)
  assert.ok(selected.every(f=>f.collected && f.url.startsWith('https://')))
  assert.equal(new Set(watchedMarkets).size,14)
  const ads = {adsux:[{ rows:[{...adsux,market:'US'},{...adsux,market:'GB',clicks:30},adsux] }]}
  const data = {...ads, 'adkit-markets':[{ rows:[{...report,archived:false}] }]}
  assert.deepEqual(pendingMarkets(data,{}),['US'])
  assert.deepEqual(pendingMarkets(data,{'adkit-markets':{lastFailure:day}}),['US','AI'])
})

test('the monthly view cannot impute a missing price or reuse a withdrawn click price', () => {
  const partial = {...report, month:undefined, edition:'2026-12', feed:'adkit-mtd', provisional:true,
    archived:false, reportedThrough:'2026-12-29', countryChecked:day, metric:'CPM'}
  const past = {...report,month:'2026-10',platform:'meta'}
  const rows = [partial, {...partial,metric:'CPC',archived:true}, past, {...past,metric:'CPM'},
    {...report,month:'2026-05'}, {...report,market:'MF'}, {...report,month:'2026-08',lastFailure:day},
    {...report,countryChecked:'2026-12-29'}, {...report,metric:'CPM'}]
  const months = countryTimeline(rows,'AI',day)
  assert.deepEqual(months.map(m=>m.period),['2026-12','2026-10','2026-06'])
  assert.equal(months[0].google.metric,'CPM')
  assert.equal(months[0].meta,undefined)
  assert.equal(months[1].meta.metric,'CPC')
  assert.equal(months[2].google.metric,'CPM')
  assert.deepEqual(countryTimeline(rows,'US',day),[])
})

function source(name,month) {
  const label=name+' 2026'
  const caption='Google Ads benchmarks, '+label+', Anguilla: 25th percentile, median and 75th percentile per metric'
  const text=caption+' Metric 25th percentile Median 75th percentile Spread Cost CPM Cost per 1,000 impressions '+
    '— — — Not enough cohort data CPC Cost per click $0.01 $0.02 $0.05 Typical range '+label+
    ' 20+ advertisers Anguilla Middle 50% $0.02 $0.01 Median $0.05 25% pay less'
  return {caption,text,platform:'google',label:'Anguilla',code:'AI',
    url:'https://adkit.so/benchmarks?period='+month+'&platform=google&country=AI'}
}
test('historical imports require complete calendar months and keep the live edition intact', () => {
  const latest = marketGroups([source('November','2026-11')],'2026-11',day)
  const month='2026-09'
  const older={...source('September',month),range:'Sep 1 to Sep 30, 2026'}
  const next=addClosedReports([older],month,day,latest)
  assert.deepEqual(next[0],latest[0])
  assert.equal(next[1].archived,true)
  assert.match(next[1].rows[0].tableDigest,/^[a-f0-9]{64}$/)
  assert.deepEqual(addClosedReports([older],month,day,next),next)
  checkRefresh(latest,next)
  assert.throws(()=>addClosedReports([older],'2026-11',day,latest))
  for(const change of [{range:'Sep 1 to Sep 29, 2026'},{url:''},{code:'AG'},{range:'Dec 1 to Dec 31, 2026'}])
    assert.throws(()=>addClosedReports([{...older,...change}],month,day,latest))
})
