import { test } from 'node:test'
import assert from 'node:assert/strict'
import { studies } from '../src/benchmarks.js'
import { rates } from '../src/rates.js'
import {
  trendFor,
  trends,
  buildTrends,
  editionRows,
  trendSummary,
  trendRequest,
  trendPath,
} from '../src/trends.js'
import { reviewNotes, sourcePath } from '../src/rateStatus.js'
import { canAllocateDaily } from '../src/match.js'
import { byId } from '../src/catalog.js'

test('comparable editions keep their exact price, source and campaign period', () => {
  const available = rates.filter((row) => row.benchmark && trendFor(row))
  assert.equal(available.length, trends.flatMap((t) => t.points).length)
  for (const t of trends) {
    for (const p of editionRows(t)) {
      assert.ok(p.source.startsWith('https://') && p.evidence.startsWith('https://'))
      assert.ok(
        available.some(
          (r) => trendFor(r) === t && r.period === p.period && r.value === p.value_usd,
        ),
      )
    }
    for (const p of t.points.slice(0, -1)) {
      const path = trendPath(t, p.study.year)
      const request = trendRequest(new URL(path, 'https://example.com').searchParams)
      assert.equal(request.trend, t)
      assert.equal(request.from, p.study.year)
      assert.equal(request.invalid, false)
    }
  }
})

test('trends exclude incompatible series, missing industries, gaps and different objectives', () => {
  const search = studies.filter((s) => s.series === 'search')
  const [recent, previous, oldest] = search
  assert.ok(buildTrends([recent, previous]).length)
  assert.deepEqual(buildTrends([recent, oldest]), [])
  for (const key of ['stat', 'market', 'network', 'goal']) {
    assert.deepEqual(buildTrends([recent, { ...previous, [key]: 'Other' }]), [])
  }
  assert.equal(
    trendFor({ series: 'meta-leads', industry: 'Automotive – For Sale', metric: 'cpc' }),
    undefined,
  )
  assert.equal(trendFor({ series: 'panel', industry: 'Automotive' }), undefined)
  assert.ok(trendRequest(new URLSearchParams('series=search&industry=missing')).invalid)
  assert.ok(trendRequest(new URLSearchParams('from=1900')).invalid)
})

test('changes use the selected baseline and whole goals, without rounding intermediate rates', () => {
  const search = studies.filter((s) => s.series === 'search' && s.year <= 2026)
  const cpc = buildTrends(search).find((t) => t.industry === 'All industries' && t.metric === 'cpc')
  assert.equal(trendSummary(cpc, 2025, 1000).impact, 16000)
  assert.equal(trendSummary(cpc, 2024, 1000).impact, 76000)
  assert.equal(trendSummary(cpc, 2025, 1000).delta, '+3.0%')
  assert.equal(trendSummary(cpc, 2025, 1.5).impact, null)
  assert.equal(trendSummary(cpc, 2025, '').impact, null)
  assert.equal(trendSummary(cpc, 1999, 2), null)
  const cpl = buildTrends(search).find((t) => t.industry === 'All industries' && t.metric === 'cpl')
  assert.equal(trendSummary(cpl, 2025, 100).impact, -34200)
})

test('reminders distinguish program approval terms, source checks and reported ad periods', () => {
  const row = { category: 'Affiliates', period: 'Checked 2025-01-01', checked: '2025-03-18' }
  assert.equal(reviewNotes(row, '2025-04-01').length, 0)
  assert.equal(reviewNotes(row, '2025-04-02').length, 2)
  assert.equal(reviewNotes({ ...row, checked: '2025-04-02' }, '2025-04-02').length, 1)
  assert.equal(
    reviewNotes({ period: 'Jan–Dec 2025', checked: '2026-12-29' }, '2026-12-29').length,
    0,
  )
  assert.equal(reviewNotes(row, '').length, 0)
  const rate = rates.find((r) => r.feed)
  assert.equal(
    new URL(sourcePath(rate.key), 'https://example.com').searchParams.get('rate'),
    rate.key,
  )
})

test('offers with only negotiated, fixed or sponsored prices stay outside per-day allocations', () => {
  for (const id of ['tldr', 'morning-brew', 'lamar'])
    assert.equal(canAllocateDaily(byId.get(id)), false)
  for (const id of ['dianomi', 'linkedin', 'google'])
    assert.equal(canAllocateDaily(byId.get(id)), true)
})
