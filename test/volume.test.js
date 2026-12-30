import test from 'node:test'
import assert from 'node:assert/strict'
import { filterRates, quote, rateRows, rates, marketPeers } from '../src/rates.js'
import { lowVolume, networkCoverage, coverageRows, coverageSummary } from '../src/volume.js'
import { emptyHistory, recordFeedChanges, validateRateHistory } from '../scripts/rate-history.mjs'

const reference = { feed: 'adsux', market: 'AI', metric: 'CPC', value: 0.02, clicks: 29 }
test('small inventory is visible and exportable but excluded from estimates and comparisons', () => {
  const ready = {...reference, clicks:30}
  assert.equal(quote(reference, 500), null)
  assert.equal(quote(ready, 500).value, 10)
  assert.ok(lowVolume({ ...reference, clicks: undefined }))
  assert.equal(quote({ ...ready, pending: { value: 2 } }, 500), null)
  assert.deepEqual(filterRates([reference, ready], {hideLowVolume:'1'}), [ready])
  assert.equal(rateRows([reference])[0].reference_only, 'yes')
  for (const r of rates.filter(r => r.feed === 'adsux')) {
    const peers = marketPeers(r)
    if (lowVolume(r)) assert.equal(peers.length,0)
    assert.ok(peers.every(p => p.clicks >= 30))
  }
})

test('other-network coverage keeps placements separate and never fabricates CPC or combines clicks', () => {
  const cpm = {market:'AI', feed:'dao-pops', metric:'CPM', value:1.04, industry:'All industries',
    sample:{impressions:4500}, priceType:'Observed ad costs', table:'https://example.org/table'}
  const cpc = {...cpm, feed:'dao-push', metric:'CPC', value:0.04}
  const list = [reference, {...reference,market:'WS'}, cpm, ...[
    {market:'Global'}, {market:'GB'}, {sample:undefined}, {archived:true}, {lastFailure:'2026-12-30'},
    {reviewRequired:'check'}, {priceType:'Bids and rate cards'}, {priceType:'Publisher earnings'},
  ].map(diff => ({ ...cpc, ...diff }))]
  const only = networkCoverage(list)
  assert.deepEqual(coverageSummary(only), {total:2, cpc:0, cpm:1, onlyCpm:1, missing:1})
  assert.equal(coverageRows(only)[0].dao_push_cpc_usd, '')
  const output = coverageRows(networkCoverage([...list,cpc]))[0]
  assert.equal(output.dao_pops_cpm_usd,1.04)
  assert.equal(output.dao_push_cpc_usd,0.04)
  assert.equal(output.dao_push_impressions,4500)
  assert.equal(output.adsux_listed_clicks,29)
  assert.equal(output.dao_push_source,cpc.table)
})

test('click history detects threshold crossings at constant CPC without pooling repeat snapshots', () => {
  const url = 'https://example.org'
  const sample = (digit, clicks) => ({
    check:{checked:'2026-12-30', url, repo:url, revision:digit.repeat(64), parent:'', rows:1},
    groups:[{id:'sample', format:'Traffic', channel:'ADSUX', publisher:'ADSUX', period:'30 days',
      stat:'Average', currency:'USD', url, rows:[{...reference,industry:'All industries', clicks}]}],
  })
  const history = emptyHistory()
  let prev = {}
  for (const next of [sample('a',29), sample('b',29), sample('c',30), sample('d',9)]) {
    recordFeedChanges(history, 'adsux', prev, next)
    validateRateHistory(history)
    if (next.check.revision.startsWith('a')) delete Object.values(history.series)[0].inventory
    prev = next
  }
  const [series] = Object.values(history.series)
  assert.equal(series.points.length,1)
  assert.deepEqual(series.inventory.map(e => e.clicks), [29,30,9])
  assert.equal(series.inventory[0].revision, 'a'.repeat(64))
  series.inventory[1].clicks = 1.5
  assert.throws(() => validateRateHistory(history), /inventory/)
})
