import test from 'node:test'
import assert from 'node:assert/strict'
import { strToU8, zipSync } from 'fflate'
import Papa from 'papaparse'
import { parseSnapCosts, snapFeed, snapFeeds } from '../scripts/snap-costs.mjs'
import { checkRefresh } from '../scripts/rate-validation.mjs'

const guide = [
  'SNAPCHAT POLITICAL AD LIBRARY REPORT',
  'Spend - Amount (In local currency) spent by the advertiser over the campaign (up to the current date).',
  'Impressions - Number of times the Ad has been viewed by Snapchatters.',
  'CountryCode - Country targeting criteria used in the Ad.',
].join('\n')
const start = '2026/02/01 08:00:00Z'
const columns = ['CountryCode', 'ADID', 'OrganizationName', 'Impressions', 'Currency Code', 'StartDate', 'Spend']
const ad = (id, spend, impressions, market = 'united states', currency = 'USD', date = start) =>
  [market, id, 'private fixture, exclude\nthis field', impressions, currency, date, spend]
const archive = (rows, header = columns, info = guide) => zipSync({
  'PoliticalAds.csv': strToU8(Papa.unparse([header, ...rows])),
  'readme.txt': strToU8(info),
})

test('Snap separates account currencies and countries and weights CPM by actual impressions', async () => {
  const f = snapFeeds.find(f => f.file === 'snap-2026')
  assert.equal(f.binary, true)
  assert.ok(f.url.endsWith('/2026/PoliticalAds.zip'))
  const records = [
    ad('a', '1.25', 100), ad('b', '2.75', 900),
    ad('c', 1, 200, 'united states', 'GBP'), ad('d', 2, 300, 'united states', 'GBP'),
    ad('e', 4, 800, 'slovakia (slovak republic)'), ad('f', 1, 200, 'slovakia (slovak republic)'),
  ]
  const groups = await f.load(async () => archive(records))
  checkRefresh([], groups)
  assert.deepEqual(groups, parseSnapCosts(archive(records.toReversed()), 2026))
  assert.deepEqual(groups.map(g => g.currency), ['GBP', 'USD'])
  const [gbp, usd] = groups
  assert.equal(usd.table, f.url)
  assert.equal(usd.url, 'https://www.snap.com/political-ads')
  assert.deepEqual(usd.rows.map(r => [r.market, r.value]), [['SK', 5], ['US', 4]])
  assert.deepEqual(usd.rows[1].sample, { ads: 2, spend: 4, impressions: 1000 })
  assert.equal(gbp.rows[0].value, 6)
  assert.doesNotMatch(JSON.stringify(groups), /private fixture|OrganizationName|ADID/)
})

test('Snap removes all copies of repeated ads, singles, ambiguous scopes and invalid measures', () => {
  const rows = [
    ad('one', 1, 1000), ad('two', 2, 1000),
    ad('single', 9000, 10, 'norway'), ad('unknown', 8, 8, ''),
    ad('mixed', 10, 100, 'united states, canada'), ad('mixed2', 11, 100, 'united states, canada'),
    ad('dup', 10, 100), ad('dup', 150, 200), ad('', 10, 10),
    ad('free', 0, 10000), ad('negative', -2, 10), ad('void', 10, 0),
    ad('currency', 10, 100, 'US', 'XXX'), ad('unsettled', '10–20', 100), ad('fractional', 1, 50.5),
    ad('old', 1500, 20, 'US', 'USD', '2025/12/01 00:00:00Z'),
    ad('invalid', 50, 20, 'US', 'USD', '2026/02/30 00:00:00Z'),
  ]
  const groups = parseSnapCosts(archive(rows), 2026)
  assert.equal(groups.length, 1)
  assert.equal(groups[0].rows.length, 1)
  assert.equal(groups[0].rows[0].value, 1.5)
  assert.match(groups[0].notes, /2 qualified/)
})

test('reject Snap schema, unit and period drift and require an explicit archive year', () => {
  const rows = [ad('a', 1, 100), ad('b', 10, 1000)]
  assert.throws(() => parseSnapCosts(archive(rows, columns.slice(1)), 2026), /columns/)
  assert.throws(() => parseSnapCosts(archive(rows, columns, guide.replace('local currency', 'micros')), 2026), /dictionary/)
  assert.throws(() => parseSnapCosts(archive(rows), 2025), /start year/)
  assert.throws(() => parseSnapCosts(archive([rows[0]]), 2026), /aggregates/)
  assert.deepEqual(snapFeeds.map(f => f.file), ['snap-2025', 'snap-2026'])
  assert.equal(snapFeed(2027).file, 'snap-2027')
})
