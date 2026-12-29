import assert from 'node:assert/strict'
import test from 'node:test'
import { appMarketFeeds } from '../scripts/app-market-feeds.mjs'

const [gaming, meta] = appMarketFeeds
const sha = 'd'.repeat(40)
const day = '2026-12-29'
const url = 'https://www.appsflyer.com/blog/measurement-analytics/gaming-app-market-benchmarks-q3/#h-cost-per-install-cpi'
const source = {
  id: 'appsflyer-gaming-q3-2026-cpi', type: 'article', evidence: 'verified',
  checkedAt: '2026-11-10', url,
  summary: [
    'AppsFlyer gaming app market benchmarks, Q3 2026 (in USD)',
    '| Genre | Country | iOS CPI | Android CPI |',
    '|---|---|---|---|',
    '| Puzzle | UK | $2.50 | $1.75 |',
    '| Puzzle | Brazil | – | $0.75 |',
  ].join('\n'),
}
const before = gaming.ids.map((id, i) => ({
  id, url, table: 'https://example.com/cpi', currency: 'USD', period: 'Q3 2026',
  format: 'Gaming · ' + ['iOS', 'Android'][i],
  rows: (i ? ['BR', 'GB'] : ['GB']).map((market) => ({ market, industry: 'Puzzle', metric: 'CPI', value: 1 })),
}))
const update = (documents, previous = before) =>
  gaming.load(() => JSON.stringify({ version: 1, documents }), sha, day, previous)

test('CPI prices match the genre, market and OS, skip missing cells and retain both references', async () => {
  const groups = await update([source])
  assert.deepEqual(groups.map((g) => g.rows.map((r) => r.value)), [[2.50], [0.75, 1.75]])
  assert.equal(groups[0].period, 'Q3 2026')
  assert.equal(groups[0].extra, before[0].table)
  assert.ok(groups[0].table.endsWith(sha + '/' + gaming.path))
  assert.deepEqual(await update([source], groups), groups)
})

test('App evidence rejects duplicate, unverified, mismatched or future reports', async () => {
  await assert.rejects(update([source, source]), /ambiguous/)
  for (const patch of [
    { evidence: 'unverified' }, { url: 'https://example.com/incorrect' }, { checkedAt: '2027-01-01' },
    { summary: source.summary.replace('Q3', 'Q4') }, { summary: source.summary.replace('iOS CPI', 'iOS CPM') },
  ]) await assert.rejects(update([{ ...source, ...patch }]))
})

test('App evidence rejects non-USD prices, partial tables and substituted industries', async () => {
  for (const value of ['€0.75', '$0.00', '–', '$0.75 per day', '$0,75']) {
    await assert.rejects(update([{ ...source, summary: source.summary.replace('$0.75', value) }]))
  }
  await assert.rejects(update([{ ...source, summary: source.summary.replace('Puzzle', 'Sports') }]))
})

test('The Adapty loader validates reported quartiles and the source page before importing', async () => {
  const baseline = {
    ...source, id: 'adapty-meta-baseline',
    url: 'https://adapty.io/meta-ads-benchmarks/assets/meta-ads-subscription-apps-q3-2026.pdf#page=5',
    summary: [
      'Q3 2026 subscription apps; source page 5.',
      '| Metric | Median | P25-P75 |',
      '|---|---|---|',
      '| CPI | $2.00 | $3.00-$4.00 |',
    ].join('\n'),
  }
  const parse = () => meta.load(() => JSON.stringify({ version: 1, documents: [baseline] }), sha, day, [])
  await assert.rejects(parse(), /quartiles/)
  baseline.summary = baseline.summary.replace('page 5', 'page 6')
  await assert.rejects(parse(), /scope/)
})
