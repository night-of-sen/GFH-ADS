import test from 'node:test'
import assert from 'node:assert/strict'
import { currentGroups } from '../scripts/adkit-current.mjs'
import { networkCoverage, coverageRows, coverageSummary } from '../src/volume.js'
import { checkRefresh } from '../scripts/rate-validation.mjs'
import { filterRates, quote, rateRows, rates } from '../src/rates.js'

const day = '2026-12-30'
const month = '2026-12'
const omitted = '— — — Not enough cohort data'
function report(code = 'MF', label = 'St. Martin', platform = 'google', clicks = true) {
  const name = platform === 'google' ? 'Google' : 'TikTok'
  const caption = name + ' Ads benchmarks, December 2026 so far, ' + label +
    ': 25th percentile, median and 75th percentile per metric'
  const cell = '$0.02 $0.06 $0.24 Typical range December 2026 so far 20+ advertisers ' +
    label + ' Middle 50% $0.06 $0.02 Median $0.24 25% pay less'
  const text = caption + ' Metric 25th percentile Median 75th percentile Spread Cost CPM Cost per 1,000 impressions ' +
    cell + ' CPC Cost per click ' + (clicks ? cell : omitted)
  return {code, label, platform, caption, text, range:'Dec 1 to Dec 29, 2026',
    url:'https://adkit.so/benchmarks?period=2026-12&platform=' + platform + '&country=' + code}
}
const ratesFrom = ({rows, ...group}) => rows.map(row => ({
  ...group, ...row, feed:'adkit-mtd', priceType:'Observed ad costs',
}))

test('search keeps the two sides of Saint Martin and nearby Anguilla distinct', () => {
  for (const [q,code] of [['Saint Martin','MF'],['St. Martin','MF'],['Sint Maarten','SX'],['Anguilla','AI']])
    assert.deepEqual([...new Set(filterRates(rates,{q}).map(r => r.market))],[code])
})

test('unfinished periods have separate platform cutoffs and never provide calculator inputs', () => {
  const samples = [report(), {...report('IT','Italy','tiktok'), range:'Dec 1 to Dec 28, 2026'}]
  const groups = currentGroups(samples,month,day)
  checkRefresh([],groups)
  assert.deepEqual(groups.map(g => g.reportedThrough), ['2026-12-29','2026-12-28'])
  const [r] = ratesFrom(groups[0])
  assert.equal(quote(r, 200), null)
  const [csv] = rateRows([r])
  assert.equal(csv.provisional, 'yes')
  assert.equal(csv.sample_accounts, '20+')
  assert.equal(csv.reported_through, '2026-12-29')
  assert.equal(csv.reference_only, 'yes')
  assert.equal(csv.source, report().url)
  assert.deepEqual(currentGroups(samples,month,day,groups),groups)
})
test('refuse global, incorrect territory, wrong period, mixed and regressing cutoffs', () => {
  const r = report()
  for (const change of [{code:'SX'}, {label:'Sint Maarten'}, {url:r.url.replace('MF','SX')},
    {caption:r.caption.replace(' so far','')}, {text:r.text.replace('so far 20+', '20+')},
    ...['Dec 1 to Dec 31, 2026','Dec 1 to Dec 1, 2026','Jan 1 to Dec 29, 2026',
        'Dec 1 to Nov 30, 2026','Dec 1 to Dec 29, 2025'].map(range=>({range}))])
    assert.throws(() => currentGroups([{...r,...change}],month,day))
  const before = currentGroups([r],month,day)
  const older = {...report('AI','Anguilla'), range:'Dec 1 to Dec 28, 2026'}
  assert.throws(() => currentGroups([r,older],month,day), /Mixed dates/)
  assert.throws(() => currentGroups([older],month,day,before), /regressed/)
})
test('withheld CPC keeps the last cutoff in the archive without affecting separate current metrics', () => {
  const before = currentGroups([report('AI','Anguilla')],month,day)
  const after = currentGroups([{...report('AI','Anguilla','google',false),range:'Dec 1 to Dec 30, 2026'}],
    month,'2026-12-31',before)
  checkRefresh(before,after)
  const rows = ratesFrom(after[0])
  const old = rows.find(r => r.metric === 'CPC')
  assert.ok(old.archived)
  assert.equal(old.reportedThrough,'2026-12-29')
  assert.equal(old.countryChecked,day)
  const adsux = {feed:'adsux',market:'AI',clicks:2}
  const now = networkCoverage([adsux, ...rows])
  assert.equal(coverageSummary(now).onlyCpm,1)
  assert.equal(coverageRows(now)[0].google_mtd_cpc_median_usd,'')
  assert.equal(coverageRows(now)[0].google_mtd_cpm_median_usd,0.06)
  const [csv] = coverageRows(networkCoverage([adsux, ...ratesFrom(before[0])]))
  assert.equal(csv.google_mtd_cpc_median_usd,0.06)
  assert.equal(csv.google_mtd_cpc_reference_only,'yes')
  assert.equal(csv.separate_cpc_reference_only,'yes')
  assert.equal(csv.google_mtd_cpc_p25_usd,0.02)
  assert.equal(csv.google_mtd_reported_through,'2026-12-29')
  assert.equal(csv.google_cpc_median_usd,'')
  assert.equal(csv.adsux_listed_clicks,2)
})
test('estimated impression volume stays separate from actual campaign delivery in both exports', () => {
  const dao = {feed:'dao-push',market:'AI',sample:{impressions:500},estimatedDailyVolume:true,
    metric:'CPC',value:0.01,industry:'All industries',priceType:'Observed ad costs'}
  const [full] = rateRows([dao])
  const [small] = coverageRows(networkCoverage([dao,{feed:'adsux',market:'AI',clicks:2}]))
  assert.equal(full.sample_impressions,'')
  assert.equal(full.estimated_daily_impressions,500)
  assert.equal(small.dao_push_impressions,'')
  assert.equal(small.dao_push_estimated_daily_impressions,500)
  assert.equal(small.separate_cpc_reference_only,'no')
})
test('recruitment links are historical evidence only, even with hundreds of clicks', () => {
  const study = {market:'AI', feed:'meta-survey', industry:'Survey recruitment', priceType:'Observed ad costs',
    metric:'CPC', sample:{clicks:853,spend:614.76}, value:0.7207034, archived:true}
  const coverage = networkCoverage([study,{feed:'adsux',market:'AI',clicks:2}])
  const [small] = coverageRows(coverage)
  assert.equal(small.survey_link_clicks,853)
  assert.equal(small.adsux_listed_clicks,2)
  assert.equal(small.separate_cpc_reference_only,'')
  assert.equal(coverageSummary(coverage).cpc,0)
  assert.equal(quote(study, 100),null)
})
test('a change of month archives interim prices without advancing collection dates', () => {
  const r = report()
  const old = currentGroups([r],month,day)
  const next = {...r, range:'Jan 1 to Jan 4, 2027', url:r.url.replace(month,'2027-01'),
    caption:r.caption.replace('December 2026','January 2027'),
    text:r.text.replaceAll('December 2026','January 2027')}
  const groups = currentGroups([next],'2027-01','2027-01-05',old)
  checkRefresh(old,groups)
  assert.equal(groups[1].archived,true)
  assert.equal(groups[1].rows[0].countryChecked,day)
  assert.equal(groups[1].reportedThrough,'2026-12-29')
  assert.equal(groups[0].reportedThrough,'2027-01-04')
})
