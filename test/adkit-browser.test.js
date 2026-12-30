import assert from 'node:assert/strict'
import test from 'node:test'
import { checkDashboard, dashboardRange, marketPlan, matchingTables, renderMarkets } from '../scripts/adkit-browser.mjs'

test('a missing platform stays eligible when the country has another verified report', () => {
  const skipPairs = new Set(['google-MF'])
  const plan = marketPlan('2026-11', { codes:['MF', 'SX'], skipPairs, skipCodes:new Set(['SX']) })
  assert.deepEqual(plan.pending, ['meta', 'tiktok', 'linkedin'])
  assert.equal(plan.needed('google', 'MF'), false)
  assert.equal(plan.needed('meta', 'MF'), true)
  assert.equal(plan.needed('meta', 'SX'), false)
  plan.mark('meta', 'MF')
  assert.equal(plan.needed('meta', 'MF'), false)
  assert.deepEqual([...skipPairs], ['google-MF'])
})

test('annual and partial filters keep exact labels and scope across active and background panels', () => {
  const plan = marketPlan('2026', {
    partial:true, platforms:['google','tiktok','linkedin'],
    codesByPlatform:{ google:['AI','MF'] },
  })
  assert.equal(plan.monthName, '2026 so far')
  assert.equal(plan.needed('google', 'SX'), false)
  assert.equal(plan.needed('google', 'MF'), true)
  assert.equal(plan.needed('meta', 'MF'), false)
  assert.equal(plan.needed('tiktok', 'ID'), true)
  assert.equal(plan.needed('linkedin', 'GB'), true)
  assert.equal(marketPlan('2026-12', {partial:true}).monthName, 'December 2026 so far')
  assert.equal(marketPlan('2026-11').monthName, 'November 2026')
  assert.throws(() => marketPlan('2026-13'))
  assert.throws(() => marketPlan('2026', {platforms:['unknown']}))
  assert.throws(() => marketPlan('2026', {codesByPlatform:{ google:['ALL'] }}))
})

test('fully excluded refreshes never launch a browser', async () => {
  assert.equal(await renderMarkets('2026-11', assert.fail, {
    platforms:['meta'], codesByPlatform:{meta:['MF']}, skipPairs:new Set(['meta-MF']),
  }), 0)
})

test('an expired refresh budget returns without starting another page', async t => {
  const warn = t.mock.method(console, 'warn', () => {})
  assert.equal(await renderMarkets('2026-11', assert.fail, { deadline:Date.now() - 1 }), 0)
  assert.match(warn.mock.calls[0].arguments[0], /deadline reached after 0/)
})

test('low sample counts, upstream errors and access warnings have different handling', () => {
  checkDashboard('Not enough cohort data')
  assert.throws(() => checkDashboard('The benchmarks could not load'), /could not load/)
  assert.throws(() => checkDashboard('Too many requests'), /access warning/)
})

test('only the displayed USD range can establish a reporting cut-off', () => {
  const read = (range, period = '2026-12', partial = true) =>
    dashboardRange(range + ' - Amounts in USD - Based on 20+ advertisers', period, partial)
  for (const day of [28, 29]) {
    const date = 'Dec 1 to Dec ' + day + ', 2026'
    assert.equal(read(date), date)
    assert.equal(read(date, '2026-12', false), null)
  }
  assert.equal(read('Nov 1 to Nov 30, 2026', '2026-11', false), 'Nov 1 to Nov 30, 2026')
  assert.equal(read('Jan 1 to Dec 29, 2026', '2026'), 'Jan 1 to Dec 29, 2026')
  assert.equal(read('Dec 1 to Dec 29, 2026', '2026'), null)
  assert.equal(read('Dec 1 to Dec 29, 2025'), null)
  assert.equal(read('Dec 1 to Dec 32, 2026'), null)
  assert.equal(read('Feb 1 to Feb 29, 2026', '2026-02'), null)
  assert.equal(dashboardRange('Dec 1 to Dec 29, 2026 - Amounts in EUR', '2026-12', true), null)
})

test('only the active panel owns a partial date and country labels cannot cross islands', () => {
  const item = {code:'MF', label:'St. Martin', platforms:['google','meta']}
  const name = 'December 2026 so far'
  const tables = ['Google Ads benchmarks', 'Meta Ads benchmarks (Facebook and Instagram)'].map(title => ({
    caption:title + ', ' + name + ', St. Martin: 25th percentile, median and 75th percentile per metric',
    text:'Typical range ' + name + ' early data (under 20 advertisers) St. Martin Middle 50%',
  }))
  const rendered = {visible:'Dec 1 to Dec 29, 2026 - Amounts in USD', country:item.label,
    platform:'Google Ads', industry:'All industries', tables}
  const inspect = (patch = {}, market = item) =>
    matchingTables({...rendered,...patch}, market, '2026-12', name, 'google', true)
  const { records } = inspect()
  assert.deepEqual(records.map(row => row.platform), ['google'])
  assert.equal(records[0].range, 'Dec 1 to Dec 29, 2026')
  assert.equal(records[0].url, 'https://adkit.so/benchmarks?period=2026-12&platform=google&country=MF')
  assert.equal(inspect({}, {...item,code:'SX'}).records.length, 0)
  for (const patch of [{country:'Sint Maarten'}, {industry:'Technology'}, {platform:'Meta Ads'},
    {visible:rendered.visible + ' Loading new numbers'}, {tables:[tables[1]]}])
    assert.equal(inspect(patch).records.length, 0)
  const empty = 'CPM Cost per 1,000 impressions — — — Not enough cohort data CPC Cost per click — — — Not enough cohort data'
  assert.deepEqual(inspect({tables:[{...tables[0],text:empty}]}), {records:[],insufficient:true})
})
