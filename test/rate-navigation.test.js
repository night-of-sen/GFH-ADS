import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  rates,
  filterRates,
  rateKey,
  rateFilters,
  ratePath,
  marketPeers,
  quote,
  rateLabel,
  facetOptions,
} from '../src/rates.js'

test('country codes, common aliases and country names match local prices only', () => {
  for (const [q, code] of [
    ['US Puzzle', 'US'],
    ['U.S. puzzle', 'US'],
    ['usa puzzle', 'US'],
    ['uk CPM', 'GB'],
    ['JP', 'JP'],
    ['UAE', 'AE'],
    ['Canada', 'CA'],
    ['United Kingdom', 'GB'],
    ['South Korea', 'KR'],
    ['puzzle in Brazil', 'BR'],
    ['IN Puzzle', 'IN'],
  ]) {
    assert.deepEqual(facetOptions({ q }, 'market'), [code], q)
  }
  assert.equal(filterRates(rates, { q: 'us puzzle', market: 'AU' }).length, 0)
})

test('linked offers survive price corrections and distinguish program tiers', () => {
  const rows = filterRates(rates, { channel: 'Google Workspace' })
  assert.ok(rows.length >= 3)
  for (const row of rows) {
    assert.equal(rateKey({ ...row, value: row.value + 1 }), row.key)
    const query = new URL(ratePath({ channel: row.channel }, row.key), 'https://example.com')
      .searchParams
    assert.deepEqual(
      filterRates([...rates].reverse(), rateFilters(query)).filter(
        (r) => r.key === query.get('rate'),
      ),
      [row],
    )
  }
  const minimum = rates.find((r) => r.id === 'openaffiliate-wp-engine' && r.value === 200)
  assert.equal(rateLabel(quote(minimum, 2)), 'From USD 400.00')
})

test('country comparisons use the same study, pricing basis and campaign context', () => {
  const [row] = filterRates(rates, { q: 'US Puzzle Android' })
  const peers = marketPeers(row)
  assert.equal(rateLabel(quote(row, 100)), 'USD 481.00')
  assert.equal(
    rateLabel(
      quote(
        peers.find((r) => r.market === 'BR'),
        100,
      ),
    ),
    'USD 49.00',
  )
  assert.deepEqual(marketPeers({ ...row, currency: 'GBP' }), [])
  assert.deepEqual(marketPeers({ ...row, market: 'Global' }), [])
  assert.deepEqual(
    marketPeers(rates.find((r) => r.category === 'Affiliates' && r.market === 'US')),
    [],
  )
  assert.ok(
    peers.every(
      (r) =>
        r.market !== 'US' &&
        r.metric === 'CPI' &&
        r.format === row.format &&
        r.industry === 'Puzzle',
    ),
  )
})
