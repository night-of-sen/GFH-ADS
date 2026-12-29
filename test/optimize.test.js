import assert from 'node:assert/strict'
import { test } from 'node:test'
import Papa from 'papaparse'
import {
  defaultOptions,
  example,
  exportRecommendations,
  fromPerformanceCsv,
  maxChannels,
  maxChannelName,
  optimizeBudget,
} from '../src/optimize.js'

const options = (changes = {}) => ({
  ...defaultOptions,
  budget: '2500',
  shift: '100',
  taper: '50',
  conservative: false,
  ...changes,
})
const channel = (name, overrides = {}) => ({
  name,
  current: '1000',
  spend: '1000',
  conversions: '100',
  ...overrides,
})

test('allocates exact minor units across decreasing marginal efficiency bands', () => {
  const result = optimizeBudget(
    [channel('Search'), channel('Social', { conversions: '75' })],
    options(),
  )
  assert.equal(result.proposed.units + result.remaining, result.budget)
  assert.equal(result.remaining, 0)
  assert.deepEqual(
    result.recommendations.map((row) => row.units),
    [150000, 100000],
  )
  assert.equal(result.current.central, 175)
  assert.equal(result.proposed.central, 200)
  const demo = optimizeBudget(example.channels, example.options)
  assert.equal(demo.proposed.units, 1_200_000)
  assert.equal(demo.recommendations.find((row) => row.name === 'TikTok Ads').units, 100000)
})

test('holds missing or zero outcome data, honors locks and exclusions, and reports spare budget', () => {
  const result = optimizeBudget(
    [
      channel('Confirmed', { current: '100', spend: '100', conversions: '10' }),
      channel('Unknown', { current: '100', conversions: '' }),
      channel('Zero outcome', { current: '100', conversions: '0' }),
      channel('Locked', { current: '100', mode: 'lock' }),
      channel('Excluded', { current: '100', mode: 'exclude', min: '500' }),
    ],
    options({ budget: '600', shift: '20' }),
  )
  assert.deepEqual(
    result.recommendations.map((row) => row.units),
    [12000, 10000, 10000, 10000, 0],
  )
  assert.equal(result.current.units, 50000)
  assert.equal(result.proposed.unknown, 20000)
  assert.equal(result.remaining, 18000)
})

test('detects infeasible bounds, lock conflicts and inaccuracies at a currency’s precision', () => {
  assert.throws(
    () => optimizeBudget([channel('Search', { min: '800', max: '500' })], options()),
    /minimum exceeds its maximum/,
  )
  assert.throws(
    () => optimizeBudget([channel('Search', { min: '800' })], options({ budget: '300' })),
    /require at least/,
  )
  assert.throws(
    () => optimizeBudget([channel('Search', { mode: 'lock', max: '900' })], options()),
    /outside its bounds/,
  )
  assert.throws(
    () => optimizeBudget([channel('Search', { min: '2000' })], options({ shift: '20' })),
    /conflict with the spend-shift limit/,
  )
  assert.throws(
    () => optimizeBudget([channel('Search')], options({ currency: 'JPY', budget: '100.4' })),
    /whole currency unit/,
  )
  const precise = optimizeBudget(
    [
      channel('Search', { current: '0.001', spend: '1', conversions: '100' }),
      channel('Social', { current: '0.001', spend: '1', conversions: '90' }),
    ],
    options({ currency: 'KWD', budget: '0.003' }),
  )
  assert.deepEqual(
    precise.recommendations.map((row) => row.units),
    [2, 1],
  )
  assert.equal(precise.proposed.units + precise.remaining, 3)
})

test('supports revenue and a marginal ROAS floor, with a correct unallocated remainder', () => {
  const rows = [
    channel('Search', { current: '100', spend: '100', revenue: '400' }),
    channel('Social', { current: '100', spend: '100', revenue: '250' }),
  ]
  const withFloor = optimizeBudget(
    rows,
    options({ objective: 'roas', budget: '250', roasFloor: '3' }),
  )
  assert.deepEqual(
    withFloor.recommendations.map((row) => row.units),
    [10000, 0],
  )
  assert.equal(withFloor.remaining, 15000)
  assert.equal(withFloor.proposed.efficiency, 4)
  const revenue = optimizeBudget(rows, options({ objective: 'revenue', budget: '250' }))
  assert.equal(revenue.remaining, 0)
  assert.equal(revenue.proposed.central, 750)
})

test('downweights sparse observations and caps a manual-assumption pilot', () => {
  const rows = [
    channel('Thin', { spend: '1', conversions: '1' }),
    channel('More evidence', { spend: '60', conversions: '50' }),
  ]
  const guarded = optimizeBudget(rows, options({ budget: '1', conservative: true }))
  assert.deepEqual(
    guarded.recommendations.map((row) => row.units),
    [0, 100],
  )
  assert.equal(guarded.recommendations[0].model.weight, 0.525)
  assert.deepEqual(
    optimizeBudget(rows, options({ budget: '1' })).recommendations.map((row) => row.units),
    [100, 0],
  )
  const pilot = optimizeBudget(
    [
      channel('New platform', {
        current: '0',
        spend: '',
        conversions: '',
        assumptions: { conversions: '5' },
      }),
    ],
    options({ budget: '150', exploration: '50', conservative: true }),
  )
  assert.equal(pilot.proposed.units, 5000)
  assert.equal(pilot.proposed.central, 10)
  assert.equal(pilot.proposed.cautious, 6)
  assert.equal(pilot.remaining, 10000)
})

test('uses the selected click or impression metric and discounts only above the observed spend', () => {
  const rows = [
    channel('Social', { current: '100', spend: '100', clicks: '70', impressions: '200' }),
    channel('Display', { current: '100', spend: '100', clicks: '40', impressions: '500' }),
  ]
  assert.deepEqual(
    optimizeBudget(rows, options({ budget: '100', objective: 'clicks' })).recommendations.map(
      (row) => row.units,
    ),
    [10000, 0],
  )
  assert.deepEqual(
    optimizeBudget(rows, options({ budget: '100', objective: 'impressions' })).recommendations.map(
      (row) => row.units,
    ),
    [0, 10000],
  )
})

test('imports real report headings, groups channels, preserves missing evidence and locks the supplied currency', () => {
  const input =
    'Campaign,Channel,Spend (EUR),Link clicks,Conversions,Revenue (EUR)\n"Brand, A",Search,31.10,100,5,80\nGeneric,search,12.20,40,,10\nVideo,Social,20,50,3,54\nTotal,,63.30,190,8,144'
  const report = fromPerformanceCsv(input, 'USD', 'EUR')
  assert.equal(report.currency, 'EUR')
  assert.equal(report.budget, '63.30')
  assert.equal(report.channels.length, 2)
  assert.equal(report.channels[0].name, 'Search')
  assert.equal(report.channels[0].current, '43.30')
  assert.equal(report.channels[0].conversions, '')
  assert.match(report.notes[0], /Skipped 1 total row/)
  assert.throws(() => fromPerformanceCsv(input, 'USD', 'GBP'), /report currency differs/)
  assert.throws(
    () => fromPerformanceCsv('Channel,Spend,Currency\nSearch,10,EUR\nSocial,10,USD', 'USD'),
    /one currency/,
  )
  const oversized =
    'Channel,Spend\n' +
    Array.from({ length: maxChannels + 1 }, (_, i) => `Channel ${i},1`).join('\n')
  assert.throws(() => fromPerformanceCsv(oversized, 'USD'), /distinct channels/)
  const longName = 'x'.repeat(maxChannelName)
  assert.equal(fromPerformanceCsv(`Channel,Spend\n${longName},1`, 'USD').channels[0].name, longName)
})

test('exports recommendations with currency, bounds and spreadsheet-safe channel labels', () => {
  const result = optimizeBudget([channel('=untrusted')], options({ budget: '1000' }))
  const csv = Papa.parse(exportRecommendations(result), { header: true })
  assert.equal(csv.errors.length, 0)
  assert.deepEqual(
    csv.data.map((line) => line.Channel),
    ["'=untrusted", 'Portfolio'],
  )
  assert.equal(csv.data[0]['Recommended allocation'], '1000.00')
  assert.equal(csv.data[0].Currency, 'USD')
  assert.equal(csv.data[1]['Unallocated budget'], '0.00')
})

test('one channel can be optimized campaign by campaign even with matching campaign names', () => {
  const csv =
    'Campaign,Channel,Spend,Conversions,Currency\nSales,Google,50,5,GBP\nSales,Google,30,7,GBP'
  const single = fromPerformanceCsv(csv, 'USD')
  const split = fromPerformanceCsv(csv, 'USD', undefined, true)
  assert.equal(single.channels.length, 1)
  assert.equal(single.budget, split.budget)
  assert.deepEqual(
    split.channels.map((r) => r.name),
    ['1. Google · Sales', '2. Google · Sales'],
  )
  assert.deepEqual(
    split.channels.map((r) => r.current),
    ['50.00', '30.00'],
  )
  assert.equal(split.currency, 'GBP')
  assert.throws(
    () => fromPerformanceCsv('Channel,Spend\n' + 'One,15\n'.repeat(33), 'USD', undefined, true),
    /32 campaign rows/,
  )
})

test('example in the allocation guide reproduces the diminishing returns crossover', () => {
  const rows = [
    channel('A', { spend: '1000', current: '1000', conversions: '50' }),
    channel('B', { spend: '1000', current: '1000', conversions: '20' }),
  ]
  const normal = optimizeBudget(
    rows,
    options({ budget: '2000', shift: '20', taper: '30', conservative: true }),
  )
  assert.equal(normal.proposed.central, 73)
  assert.deepEqual(
    normal.recommendations.map((r) => r.units),
    [120000, 80000],
  )
  const saturated = optimizeBudget(
    rows,
    options({ budget: '2000', shift: '20', taper: '70', conservative: true }),
  )
  assert.equal(saturated.proposed.central, 70)
  assert.deepEqual(
    saturated.recommendations.map((r) => r.units),
    [100000, 100000],
  )
})
