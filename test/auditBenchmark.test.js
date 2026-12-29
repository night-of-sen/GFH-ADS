import test from 'node:test'
import assert from 'node:assert/strict'
import {
  auditMeasures,
  auditScopes,
  benchmarkDifferences,
  benchmarkPath,
} from '../src/auditBenchmark.js'
import { auditCampaigns } from '../src/performance.js'

const report = auditCampaigns([
  {
    channel: 'Search',
    campaign: 'Brand',
    spend: 120,
    clicks: 60,
    impressions: 1200,
    conversions: 6,
    revenue: 600,
  },
  { channel: 'Search', campaign: 'Generic', spend: 30, clicks: 40, conversions: 0 },
  { channel: 'Social', spend: 200, clicks: 50 },
  { spend: 50 },
  { spend: 70 },
])
const campaign = report.rows[0]
const leads = { ctr: 4, cpc: 3.5, cvr: 12, cpl: 25 }
const purchases = { cpm: 50, cpa: 10, cvr: 5, roas: 4, acos: 10 }

test('scopes offer named channels and individual campaigns without pooling unknown traffic', () => {
  const scopes = auditScopes(report)
  assert.equal(scopes.length, 2 + report.rows.length)
  assert.ok(!scopes.some(({ row }) => row === report.total))
  const search = scopes.find(({ id }) => id === 'channel-0')
  assert.equal(search.row.cpc, 1.5)
  assert.equal(search.row.ctr, null)
  assert.equal(scopes.find(({ id }) => id === 'row-0').row.cpc, 2)
  assert.equal(auditScopes(auditCampaigns([{ spend: 1 }])).length, 1)
})

test('dollar measures require an audit in USD and comparable channel context', () => {
  assert.deepEqual(auditMeasures(campaign, leads, 'EUR'), [])
  assert.deepEqual(
    benchmarkDifferences(auditMeasures(campaign, leads, 'USD'), {
      clicks: true,
      leads: true,
    }),
    [],
  )
})

test('lead cost requires explicit lead confirmation and CVR also requires matching clicks', () => {
  const measures = auditMeasures(campaign, leads, 'USD')
  const differences = (flags) =>
    benchmarkDifferences(measures, { context: true, ...flags }).map((item) => [
      item.key,
      item.difference,
    ])
  assert.deepEqual(differences({ orders: true }), [])
  assert.deepEqual(differences({ leads: true }), [['cpl', -5]])
  assert.deepEqual(differences({ clicks: true }), [
    ['ctr', 1],
    ['cpc', -1.5],
  ])
  assert.deepEqual(differences({ clicks: true, leads: true }), [
    ['ctr', 1],
    ['cpc', -1.5],
    ['cpl', -5],
    ['cvr', -2],
  ])
})

test('purchase cost, return and sales cost share use separate confirmations and units', () => {
  const measures = auditMeasures(campaign, purchases, 'USD')
  const differences = (flags) => benchmarkDifferences(measures, { context: true, ...flags })
  assert.deepEqual(
    differences({ leads: true }).map((m) => m.key),
    ['cpm'],
  )
  assert.deepEqual(
    differences({ orders: true }).map((m) => m.key),
    ['cpm', 'cpa'],
  )
  assert.deepEqual(
    differences({ revenue: true }).map((m) => [m.key, m.unit, m.difference]),
    [
      ['cpm', 'money', 50],
      ['roas', 'multiple', 1],
      ['acos', 'rate', 10],
    ],
  )
})

test('missing counts, ambiguous rates and zero denominators stay out of the comparison', () => {
  assert.deepEqual(auditMeasures(campaign, { cvr: 4 }, 'USD'), [])
  assert.deepEqual(auditMeasures(report.rows[3], leads, 'USD'), [])
  const zero = auditCampaigns([{ spend: 1, conversions: 0, clicks: 5, revenue: 0 }]).rows[0]
  const measured = auditMeasures(zero, purchases, 'USD')
  assert.deepEqual(
    measured.map((m) => [m.key, m.actual]),
    [
      ['cvr', 0],
      ['roas', 0],
    ],
  )
})

test('benchmark details retain the chosen industry including punctuation', () => {
  const industry = 'Apparel / Fashion & Jewelry'
  const path = benchmarkPath('search-2026', industry)
  assert.ok(path.startsWith('/tools/benchmarks/?study=search-2026&industry='))
  assert.equal(new URL(path, 'https://example.org').searchParams.get('industry'), industry)
})

test('site purchase rates stay separate from ad-click conversion rates', () => {
  const measures = auditMeasures(campaign, purchases, 'USD', 'Triple Whale')
  assert.ok(measures.some((m) => m.key === 'cpa'))
  assert.ok(!measures.some((m) => m.key === 'cvr'))
})
