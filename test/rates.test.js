import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Papa from 'papaparse'
import {
  datasets,
  types,
  units,
  rates,
  updates,
  ratePath,
  rateRows,
  rateFilters,
  filterRates,
  facetOptions,
  marketName,
  quote,
  rateLabel,
} from '../src/rates.js'
import { validateRates, checkRefresh } from '../scripts/rate-validation.mjs'
import { refresh, feeds } from '../scripts/refresh-rates.mjs'
import { parseAffiliates } from '../scripts/affiliate-feed.mjs'
import { parseEthicalAds } from '../scripts/ethicalads.mjs'
import { parseSpots } from '../scripts/ad-spots.mjs'
const find = (filters) => filterRates(rates, filters)
const revision = 'a'.repeat(40)

test('all rate rows have sources, explicit market scope, recognized units and valid dimensions', () => {
  validateRates(datasets)
  assert.equal(rates.length, new Set(rates.map((r) => r.key)).size)
  for (const r of rates) {
    assert.ok(types.includes(r.category))
    assert.ok(Object.hasOwn(units, r.metric))
    assert.ok(r.market && marketName(r.market))
    assert.ok(r.region !== 'Other countries', 'Add a region for ' + r.market)
    assert.ok(r.category === 'Affiliates' || r.currency)
    assert.ok(!rateLabel(r).includes('undefined'))
  }
  for (const feed of feeds) {
    const check = updates[feed.file]
    const rows = rates.filter((r) => r.feed === feed.file)
    assert.equal(rows.length, check.rows)
    assert.ok(rows.every((r) => r.checked === check.checked && r.revision === check.revision))
    if (check.url) {
      assert.match(check.revision, /^[a-f0-9]{64}$/)
      assert.ok(rows.every(r => r.table.split('#')[0] === check.url))
    } else {
      assert.ok(rows.every(r => r.reviewRequired ? /\/blob\/[a-f0-9]{40}\//.test(r.table) : r.table.includes(check.revision)), feed.file)
    }
  }
})

test('country, industry, format, channel and unit are intersected without inventing cross-sections', () => {
  const usa = { market: 'US', metric: 'CPI', channel: 'Mobile app ads', industry: 'Puzzle' }
  assert.deepEqual(
    find(usa).map((r) => r.format),
    ['Gaming · iOS', 'Gaming · Android'],
  )
  assert.equal(find({ ...usa, format: 'Gaming · iOS' }).length, 1)
  assert.equal(find({ ...usa, category: 'Native' }).length, 0)
  const usApple = find({ market: 'US', channel: 'Apple Ads' })
  const adapty = usApple.filter(r => r.feed === 'adapty')
  assert.equal(adapty.length, 2)
  assert.ok(adapty.every((r) => r.industry === 'All industries'))
  const education = find({ market: 'US', channel: 'Apple Ads', industry: 'Education' })
  assert.ok(education.every(r => r.feed === 'apptweak-apple'))
  assert.deepEqual(education.map(r => r.metric).sort(), ['CPI','CPT'])
  assert.ok(find({ market: 'Global', channel: 'Apple Ads', industry: 'Education' }).length)
  assert.ok(find({ channel: 'Apple Ads', metric: 'CPI' }).every(r => r.feed === 'apptweak-apple'))
  assert.ok(find({ market: 'US' }).every((r) => r.market === 'US'))
  assert.ok(find({ region: 'Europe' }).some((r) => r.market === 'DE'))
  assert.ok(find({ region: 'Europe' }).every((r) => r.market !== 'Global'))
  assert.equal(marketName('MO'), 'Macao')
  assert.equal(marketName('PS'), 'Palestinian Territories')
})

test('query round trip, searching and facet values preserve distinct market labels', () => {
  const query = new URL(
    ratePath({ region: 'Latin America & Caribbean', industry: 'Books', market: 'BR', q: 'amazon' }),
    'https://example.com',
  ).searchParams
  const selected = rateFilters(query)
  assert.equal(selected.region, 'Latin America & Caribbean')
  assert.equal(find(selected)[0].industry, 'Books')
  assert.equal(find(selected)[0].feed, 'amazon-brazil')
  assert.ok(
    facetOptions(
      { category: 'App acquisition', market: 'US', industry: 'Puzzle' },
      'format',
    ).includes('Gaming · iOS'),
  )
  assert.ok(find({ q: 'brazil puzzle' }).every((r) => r.market === 'BR'))
})

test('budgets use the original units and preserve the direction of floors, ceilings and ranges', () => {
  const [base] = find({ market: 'US', industry: 'Ecommerce', channel: 'Meta Ads', metric: 'CPM' })
  assert.equal(rateLabel(quote({...base,value:16.08}, 2000)), 'USD 32.16')
  assert.ok(Math.abs(quote(base,2000).value - base.value * 2) < 1e-8)
  assert.equal(
    rateLabel(quote({...find({ market: 'US', metric: 'CPI', industry: 'Puzzle' })[0], value:9.48}, 100)),
    'USD 948.00',
  )
  assert.equal(quote(base, '0'), null)
  assert.equal(quote(base, 1.2), null)
  assert.equal(quote(base, '-5'), null)
  const fee = {metric:'Commission', stat:'Maximum', value:35}
  assert.equal(rateLabel(quote(fee, 200)), 'Up to 70.00')
  assert.equal(quote(fee, '50.5').value, 17.675)
  const floor = {...find({ channel: 'Kakao Moment', metric: 'CPC' })[0], value:10}
  assert.equal(rateLabel(quote(floor, 30)), 'From KRW 300')
  assert.equal(
    rateLabel(quote({ value: 2, high: 4, currency: 'EUR', metric: 'Payout', stat: 'Tiered' }, 5)),
    'EUR 10.00–20.00',
  )
})

test('the export keeps the unit, bounds, reporting period, terms, and credit', () => {
  const csv = Papa.unparse(rateRows(), { escapeFormulae: true })
  const parsed = Papa.parse(csv, { header: true })
  assert.equal(parsed.errors.length, 0)
  assert.equal(parsed.data.length, rates.length)
  assert.equal(parsed.data.find((r) => r.channel === 'CapCut').unit, 'percent')
  assert.ok(
    parsed.data.find((r) => r.channel === 'Apple Ads' && r.feed === 'adapty').license_notice.includes('MIT License'),
  )
  assert.ok(parsed.data.every((r) => r.source && r.period && r.unit && r.statistic))
})

test('affiliate import keeps ceilings and ranges, skips uncertain and malformed terms', () => {
  const base = {
    name: 'Test',
    slug: 'test',
    category: 'Tools',
    affiliate_program: 'true',
    affiliate_commission: '50%',
    affiliate_terms: 'Partner tiers up to 50%',
    affiliate_checked_date: '2026-09-02',
    adtoolbench_url: 'https://adtoolbench.com/tools/test',
  }
  const read = (changes) => parseAffiliates(Papa.unparse([{ ...base, ...changes }]), revision)
  assert.match(read({})[0].stat, /maximum/)
  assert.equal(
    read({ affiliate_commission: '5-20%', affiliate_terms: 'Tiered' })[0].rows[0].high,
    20,
  )
  assert.equal(read({ affiliate_terms: 'Unverified, up to 50%' }).length, 0)
  assert.equal(read({ affiliate_commission: '150%' }).length, 0)
  assert.equal(read({ adtoolbench_url: 'http://example.com/tools/test' }).length, 0)
  assert.equal(read({ affiliate_checked_date: '2026-02-31' }).length, 0)
  assert.throws(() => parseAffiliates('broken', revision))
})

test('unfamiliar schemas, duplicate datasets, implausible repricing and incomplete feeds are rejected', () => {
  const [one] = datasets
  assert.throws(() => parseEthicalAds('DEFAULT_METADATA = {bad}', revision, '2026-01-01'))
  assert.throws(() => parseSpots('rate chart unavailable', revision))
  assert.throws(() => validateRates([one, one]))
  assert.throws(() => validateRates([{ ...one, url: 'javascript:void(0)' }]))
  const changed = structuredClone(one)
  changed.rows[0].value *= 10
  assert.throws(() => checkRefresh([one], [changed]), /Large change/)
  assert.throws(() => checkRefresh([one], [{ ...one, rows: one.rows.slice(1, 4) }]), /disappeared/)
})

test('failed batch leaves last successful files and timestamps intact', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'gfh-rates-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const get = async () => JSON.stringify([{ sha: revision }])
  const first = {
    repo: 'example/source',
    file: 'prices',
    path: 'data.csv',
    load: async () => [datasets[0]],
  }
  const failed = {
    ...first,
    file: 'other',
    load: async () => {
      throw new Error('source unavailable')
    },
  }
  const inputs = [first, failed]
  await writeFile(join(dir, 'prices.json'), '[]')
  await writeFile(join(dir, 'checks.json'), '{}')
  await assert.rejects(refresh({ dir, get, inputs }), /source unavailable/)
  assert.equal(await readFile(join(dir, 'prices.json'), 'utf8'), '[]')
  assert.equal(await readFile(join(dir, 'checks.json'), 'utf8'), '{}')
  const result = await refresh({ dir, get, day: '2026-09-01', inputs: [first] })
  assert.equal(result.prices.checked, '2026-09-01')
  assert.equal(result.prices.revision, revision)
})
