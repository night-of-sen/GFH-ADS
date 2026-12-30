import test from 'node:test'
import assert from 'node:assert/strict'
import { reportMonth, parseMarket, marketGroups } from '../scripts/adkit-markets.mjs'
import { checkRefresh } from '../scripts/rate-validation.mjs'
import { coverageRows, coverageSummary, networkCoverage, referenceOnly } from '../src/volume.js'
import { quote } from '../src/rates.js'

const release = 'Amounts in USD. Every advertiser has the same weight. Country follows each platform. ' +
  'Requires at least 10 advertisers. Google Ads benchmarks, November 2026: 25th percentile, median and 75th percentile per metric'
const month = '2026-11'
const day = '2026-12-04'
const caption = 'Google Ads benchmarks, November 2026, France: 25th percentile, median and 75th percentile per metric'
const cpc = '$0.25 $0.82 $2.15 Typical range November 2026 early data (under 20 advertisers) France Middle 50% $0.82 $0.25 Median $2.15 25% pay less'
const text = caption + ' Metric 25th percentile Median 75th percentile Spread Cost CPM Cost per 1,000 impressions ' +
  '$8.47 $55.86 $182.63 Typical range November 2026 200+ advertisers France Middle 50% $55.86 $8.47 Median $182.63 25% pay less CPC Cost per click ' + cpc
const record = { code:'FR', label:'France', caption, platform:'google', text }
test('AdKit release detection rejects stale, incomplete and redefined reports', () => {
  assert.equal(reportMonth(release,day), month)
  assert.throws(() => reportMonth(release,'2026-11-30'))
  assert.throws(() => reportMonth(release,'2027-02-01'))
  for (const term of ['USD','10 advertisers','same weight','Country follows'])
    assert.throws(() => reportMonth(release.replace(term,'changed'),day))
})
test('each location, header, sample, dollar amount and repeated median must agree', () => {
  const [mean, click] = parseMarket(record, month)
  assert.deepEqual([mean.p25,mean.value,mean.p75], [8.47,55.86,182.63])
  assert.equal(mean.accountSample,'200+')
  assert.equal(click.value,0.82)
  assert.equal(click.url,'https://adkit.so/benchmarks?period=2026-11&platform=google&country=FR')
  assert.ok(referenceOnly(click))
  assert.equal(quote(click,500),null)
  for (const diff of [{code:'BR'}, {platform:'tiktok'}, {caption:caption.replace(', France','')},
    {url:click.url.replace('FR','BR')},
    {text:text.replace('200+ advertisers France', '200+ advertisers Spain')},
    {text:text.replace('200+ advertisers France', '200+ advertisers')},
    {text:text.replace('Typical range November', 'Typical range September')},
    {text:text.replace('$8.47','€8.47')}, {text:text.replace('$55.86','$15.30')},
    {text:text.replaceAll('$55.86','$5.86')}, {text:text.replace('200+', '9+')},
    {text:text.replace('Median 75th','Average 75th')}])
    assert.throws(() => parseMarket({...record, ...diff}, month))
  assert.throws(() => marketGroups([record,record],month,day), /Duplicate/)
})
test('AdKit lacks a CPC cell when advertisers are insufficient and archives older editions', () => {
  const limited = {...record, text:text.replace(cpc,'— — — Not enough cohort data')}
  const before = marketGroups([limited],month,day)
  assert.deepEqual(before[0].rows.map(r => r.metric),['CPM'])
  const next = marketGroups([record],month,day,before)
  checkRefresh(before,next)
  assert.equal(next[0].rows.length,2)
  const nextMonth = {...limited, caption:caption.replace('November','December'),
    text:limited.text.replaceAll('November','December')}
  const later = marketGroups([nextMonth],'2026-12','2027-01-12',next)
  checkRefresh(next,later)
  assert.equal(later[1].archived,true)
  assert.equal(later[1].rows[0].countryChecked,day)
  assert.throws(() => marketGroups([record],month,day,later), /regressed/)
})
test('the small-sample export never presents early country medians as paid network means', () => {
  const inputs = [{feed:'adsux',market:'FR',clicks:4,value:0.01}, ...parseMarket(record,month).map(r=>({
    ...r,feed:'adkit-markets', platform:'google', priceType:'Observed ad costs',
  }))]
  const map = networkCoverage(inputs)
  const [row] = coverageRows(map)
  assert.equal(row.google_cpc_median_usd,0.82)
  assert.equal(row.google_cpc_reference_only,'yes')
  assert.equal(row.dao_push_cpc_usd,'')
  assert.equal(row.adsux_listed_clicks,4)
  assert.equal(coverageSummary(map).cpc,1)
  inputs[2].lastFailure = day
  assert.equal(coverageSummary(networkCoverage(inputs)).onlyCpm,1)
})

test('same-day replay reuses matched cells and later misses keep the old country check', () => {
  const other = { ...record, code:'IT', label:'Italy',
    caption:caption.replace('France','Italy'), text:text.replaceAll('France','Italy') }
  const all = marketGroups([record,other], month,day)
  assert.deepEqual(marketGroups([record],month,day,all),all)
  const [later] = marketGroups([record],month,'2026-12-11',all)
  assert.ok(later.rows.filter(r => r.market === 'IT').every(r => r.archived && r.countryChecked === day))
  assert.ok(later.rows.filter(r => r.market === 'FR').every(r => !r.archived && r.countryChecked === '2026-12-11'))
})

test('an archived CPC can be cited in a gap without entering current coverage or the calculator', () => {
  const [impression, click] = parseMarket(record, month).map(row => ({
    ...row, month, feed:'adkit-markets', platform:'google', priceType:'Observed ad costs',
  }))
  const old = { ...click, archived:true, early:false }
  const rows = [{ feed:'adsux', market:'FR', clicks:3 }, impression, old]
  const coverage = networkCoverage(rows)
  assert.equal(coverageSummary(coverage).onlyCpm,1)
  assert.equal(coverageRows(coverage)[0].archived_cpc_median_usd,click.value)
  assert.equal(coverageRows(coverage)[0].google_cpc_median_usd,'')
  assert.equal(quote(old, 100), null)
  assert.equal(networkCoverage([...rows,click]).get('FR').historical.length,0)
})
