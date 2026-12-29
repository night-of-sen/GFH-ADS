import test from 'node:test'
import assert from 'node:assert/strict'
import { rates } from '../src/rates.js'
import {
  offers,
  initialOffers,
  searchOffers,
  trackingTerm,
  exampleScenario,
  earnings,
  comparisonRows,
} from '../src/affiliateCompare.js'

const scenario = { events: '10', sale: '120', currency: 'USD', clicks: '1000' }
const find = (channel, market) =>
  offers.find((row) => row.channel === channel && (!market || row.market === market))

test('only affiliate rates can be selected and each rate link opens a usable pair', () => {
  assert.equal(offers.length, rates.filter((r) => r.category === 'Affiliates').length)
  assert.equal(initialOffers(rates.find((r) => r.category !== 'Affiliates').key).missing, true)
  for (const row of offers) {
    const { a, b, missing } = initialOffers(row.key)
    assert.equal(a, row)
    assert.notEqual(b, a)
    assert.equal(missing, false)
    for (const offer of [a, b]) {
      const result = earnings(offer, exampleScenario(a))
      assert.ok(!result.error, offer.key)
      assert.ok(result.gross.every(Number.isFinite))
    }
  }
})

test('search combines program, country, industry, product and payout filters', () => {
  const results = searchOffers('amazon japan tools', 'Commission')
  assert.equal(results.length, 1)
  assert.equal(results[0].market, 'JP')
  assert.equal(searchOffers('google workspace standard usd', 'Payout').length, 1)
  assert.equal(searchOffers('wise UK', 'Payout').length, 1)
  assert.equal(searchOffers('amazon japan', 'Payout').length, 0)
  assert.equal(searchOffers('zzzzzz').length, 0)
})

test('sales and per-event offers use separate bases, currencies and limits', () => {
  const share = find('Sakari', 'US')
  const payout = find('UENI.com', 'GB')
  const fixed = earnings(payout, { ...scenario, sale: '' })
  assert.equal(fixed.currency, 'GBP')
  assert.equal(fixed.sale, null)
  assert.deepEqual(fixed.gross, [1000])
  assert.deepEqual(fixed.epc, [1])
  const pct = earnings(share, scenario)
  assert.deepEqual(pct.perEvent, [12])
  assert.deepEqual(pct.gross, [120])
  assert.deepEqual(pct.epc, [0.12])
  assert.equal(earnings(find('Wise'), scenario).qualifier, 'From ')
  assert.equal(earnings(find('CapCut'), scenario).qualifier, 'Up to ')
  assert.deepEqual(earnings(find('UENI.com', 'US'), scenario).gross, [1000, 1500])
})

test('volume bands, monthly sales thresholds and individual cash caps stay explicit', () => {
  const krystal = offers.find((row) => row.format.startsWith('6–10'))
  assert.deepEqual(earnings(krystal, scenario).gross, [500])
  assert.match(earnings(krystal, { ...scenario, events: '11' }).error, /tier/)
  assert.match(earnings(find('Google Workspace'), { ...scenario, events: '201' }).error, /200/)
  const vps = offers.find((row) => row.id === 'openaffiliate-vpsbg')
  assert.match(earnings(vps, scenario).error, /EUR/)
  for (const [sale, gross] of [
    ['10', 5],
    ['50', 50],
    ['200', 300],
    ['201', 402],
  ]) {
    assert.deepEqual(earnings(vps, { ...scenario, currency: 'EUR', sale }).gross, [gross])
  }
  const capped = earnings(find('ScrapingBee'), { ...scenario, sale: '1000' })
  assert.deepEqual(capped.gross, [622.5])
  assert.match(capped.notes.join(' '), /62.25/)
  assert.match(earnings(find('ScrapingBee'), { ...scenario, currency: 'JPY' }).error, /USD/)
})

test('blank clicks, zero events, invalid sale precision, and missing tracking windows', () => {
  const row = find('Sakari')
  const zero = earnings(row, { ...scenario, events: '0', clicks: '' })
  assert.equal(zero.epc, null)
  assert.deepEqual(zero.gross, [0])
  assert.equal(trackingTerm(row), undefined)
  assert.equal(trackingTerm(find('Google Workspace')), undefined)
  assert.equal(trackingTerm(find('Oh Dear')), '30 days')
  assert.equal(trackingTerm({ detail: '30-day cookie' }), '30-day cookie')
  assert.equal(trackingTerm(find('HubSpot')), '180 days · last-click')
  for (const bad of [
    { clicks: '0' },
    { events: '-1' },
    { events: '1.5' },
    { sale: '12.345' },
    { sale: '1.1', currency: 'JPY' },
  ]) {
    const input = { ...scenario, ...bad }
    assert.ok(earnings(row, input).error)
    assert.deepEqual(comparisonRows([row, find('Wise')], input), [])
  }
})

test('export carries the selected observations, source credits and scenario data', () => {
  const pair = [find('CapCut'), find('UENI.com', 'US')]
  const rows = comparisonRows(pair, scenario)
  assert.equal(rows.length, 2)
  assert.equal(rows[0].qualifier, 'Up to')
  assert.equal(rows[1].gross_high, 1500)
  assert.equal(rows[1].earnings_per_click_high, 1.5)
  rows.forEach((row, i) => {
    assert.equal(row.rate_id, pair[i].key)
    assert.equal(row.source, pair[i].url)
    assert.equal(row.credit, pair[i].credit)
    assert.equal(row.approved_events, 10)
  })
})

test('single-currency minimum payout rules are applied independently of gross earnings', () => {
  const sakari = find('Sakari', 'US')
  const pair = [sakari, find('HubSpot')]
  const small = { ...scenario, events: '1' }
  const [a, b] = comparisonRows(pair, small)
  assert.equal(a.gross, 12)
  assert.equal(a.payout_minimum, 'USD 30')
  assert.match(a.payout_schedule, /do not roll over/)
  assert.match(a.threshold_note, /would not meet/)
  assert.equal(b.tracking_window, '180 days · last-click')
  assert.equal(b.payout_minimum, 'USD 10')
  assert.equal(b.threshold_note, '')
  assert.equal(earnings(sakari, { ...small, currency: 'EUR' }).thresholdNote, undefined)
  const exact = { ...scenario, sale: '30' }
  assert.equal(earnings(sakari, exact).thresholdNote, undefined)
  assert.ok(earnings({ ...sakari, payoutMinimum: 'Over USD 30' }, exact).thresholdNote)
  assert.equal(
    earnings({ ...sakari, payoutMinimum: 'USD 100 or EUR 80' }, exact).thresholdNote,
    undefined,
  )
})

test('offer selectors separate named markets from unspecified programs and filter known terms', () => {
  const local = searchOffers('', '', { market: 'US', terms: 'minimum' })
  assert.ok(local.length && local.every((r) => r.market === 'US' && r.payoutMinimum))
  const detailed = searchOffers('', 'Commission', { terms: 'all' })
  assert.ok(
    detailed.length &&
      detailed.every((r) => trackingTerm(r) && r.payoutMinimum && r.payoutSchedule),
  )
  assert.equal(searchOffers('HubSpot', '', { market: 'US' }).length, 0)
})
