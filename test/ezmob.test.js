import assert from 'node:assert/strict'
import test from 'node:test'
import { ezmobFeed } from '../scripts/ezmob.mjs'
import { checkRefresh } from '../scripts/rate-validation.mjs'

const row = (cells, tag = 'td') => '<tr>' + cells.map((c) =>
  '<' + tag + '><p><span>' + c + '</span></p></' + tag + '>').join('') + '</tr>'
const html = [
  '<h2>Minimum bids</h2><table>',
  row(['Format', 'Pricing', 'Tier 1', 'Tier 2', 'Tier 3'], 'th'),
  ...['Keyword', 'Push Notifications', 'In-Page Push', 'Direct Click'].map((name) =>
    row([name, 'CPC', '$0.015', '$0.009', '$0.003'])),
  ...['Video', 'Banner', 'Pop'].map((name) => row([name, 'CPM', '$0.90', '$0.60', '$0.50'])),
  '</table><p>Updated on: 15/10/2026</p>',
].join('\n')
const load = (text) => ezmobFeed.load(async () => text, null, '2026-12-29', [])

test('EZmob keeps minimum bid tiers distinct from countries and preserves sub-cent CPCs', async () => {
  const groups = await load(html)
  checkRefresh([], groups)
  assert.equal(groups.flatMap((g) => g.rows).length, 21)
  const push = groups.find((g) => g.format === 'Push Notifications')
  assert.equal(push.period, 'Rate card updated 2026-10-15')
  assert.equal(push.currency, 'USD')
  assert.deepEqual(push.rows.map((r) => r.market), ['EZmob Tier 1', 'EZmob Tier 2', 'EZmob Tier 3'])
  assert.equal(push.rows[2].value, 0.003)
  const next = await load(html.replace('$0.015', '$0.025'))
  checkRefresh(groups, next)
  assert.equal(next.find((g) => g.format === 'Keyword').rows[0].value, 0.025)
})

test('EZmob rejects invalid dates, shifted tiers, format changes, mismatched units and duplicate tables', async () => {
  for (const sample of [
    html + html, html.replace('Minimum bids', 'Average bids'), html.replace('CPC', 'CPM'),
    html.replace('Tier 1', 'Tier 2'), html.replace('Pop', 'Banner'), html.replace('$0.015', '£0.015'),
    html.replace('15/10/2026', '30/02/2026'), html.replace('15/10/2026', '15/10/2027'),
  ]) await assert.rejects(load(sample))
})
