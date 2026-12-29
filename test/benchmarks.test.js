import test from 'node:test'
import assert from 'node:assert/strict'
import { byId } from '../src/catalog.js'
import {
  studies,
  searchIndustries,
  columns,
  costs,
  metricKeys,
  benchmarkRows,
  license,
  estimate,
  selection,
  forecastReference,
  difference,
  displayMetric,
  priorEdition,
  sortedRows,
} from '../src/benchmarks.js'
import { benchmarkPath } from '../src/auditBenchmark.js'

const get = (id) => studies.find((s) => s.id === id)
const search = get('search-2026')
const restaurant = search.rows.find((r) => r.industry === 'Restaurants & Food')

test('every dataset has an explicit scope, sources, valid profiles and unique category values', () => {
  assert.equal(new Set(studies.map((s) => s.id)).size, studies.length)
  for (const s of studies) {
    for (const key of [
      'id',
      'series',
      'year',
      'network',
      'goal',
      'market',
      'period',
      'sample',
      'stat',
      'publisher',
      'notes',
      'label',
    ])
      assert.ok(s[key], key)
    for (const url of [s.url, s.table, s.snapshot, s.method, s.check])
      if (url) assert.equal(new URL(url).protocol, 'https:')
    assert.ok(s.url && s.table)
    assert.ok(s.platforms.length && s.platforms.every((id) => byId.has(id)))
    assert.equal(new Set(s.rows.map((r) => r.industry)).size, s.rows.length)
    assert.ok(s.rows.length > 0)
    for (const { industry, ...metrics } of s.rows) {
      assert.ok(industry && costs(metrics).length)
      for (const [key, v] of Object.entries(metrics)) {
        assert.ok(metricKeys.includes(key), key)
        assert.ok(Number.isFinite(v) && v > 0, industry)
      }
    }
  }
})

test('separate click, lead and purchase prices stay tied to their denominators', () => {
  assert.deepEqual(search.platforms, ['google', 'microsoft'])
  assert.equal(search.rows.length, 24)
  assert.deepEqual(search.rows[0], {
    industry: 'All industries',
    cpc: 5.42,
    cpl: 66.69,
    ctr: 6.64,
    cvr: 8.18,
  })
  assert.equal(restaurant.cpc, 2.05)
  assert.equal(restaurant.cpl, 30.57)
  assert.equal(get('meta-leads-2026').rows[0].cpl, 27.39)
  assert.deepEqual(costs(get('meta-traffic-2026').rows[0]), ['cpc'])
  assert.deepEqual(costs(get('meta-sales-2025').rows[0]), ['cpa', 'cpm'])
  assert.equal(
    get('tiktok-sales-2025').rows.find((r) => r.industry === 'Pets & Animals').roas,
    undefined,
  )
  assert.equal(displayMetric('cpm', undefined), '—')
  assert.equal(displayMetric('ctr', 6.64), '6.64%')
  assert.equal(displayMetric('cpc', 5.42), '$5.42')
  assert.equal(displayMetric('roas', 1.86), '1.86×')
})

test('edition changes use percentage points for rates and skip unavailable comparisons', () => {
  const prev = priorEdition(search, 'All industries')
  assert.equal(prev.year, 2025)
  assert.equal(prev.row.cpc, 5.26)
  assert.equal(difference('cpc', 5.42, 5.26), '+3.0%')
  assert.equal(difference('ctr', 6.64, 6.66), '-0.02 pp')
  assert.equal(difference('ctr', 5, undefined), null)
  assert.equal(priorEdition(search, 'Fake'), null)
  assert.equal(priorEdition(get('panel-2026'), 'Automotive'), null)
  assert.equal(priorEdition(get('meta-leads-2025'), 'Real Estate'), null)
  assert.equal(priorEdition(get('meta-traffic-2026'), 'Real Estate').row.cpl, undefined)
})

test('independent budget and target estimates include CPM scaling and input validation', () => {
  assert.equal(estimate(restaurant, 'cpl', 10, true), 305.7)
  assert.equal(estimate(restaurant, 'cpl', 305.7, false), 10)
  const sale = get('tiktok-sales-2025').rows[0]
  assert.equal(estimate(sale, 'cpm', 2000, true), 26.52)
  assert.equal(estimate(sale, 'cpm', 26.52, false), 2000)
  assert.equal(estimate(sale, 'cpa', 2, true), 65.48)
  assert.equal(estimate(sale, 'cpl', 500, false), null)
  assert.equal(estimate(sale, 'ctr', 500, false), null)
  assert.equal(estimate(sale, 'cpa', 2.5, true), null)
  for (const input of ['', 'abc', -50, 0, Infinity, 1e13])
    assert.equal(estimate(sale, 'cpa', input, false), null)
})

test('missing cells sort last both ways, never turn into zeros or mutate source rows', () => {
  const study = get('search-2024')
  const original = structuredClone(study.rows)
  assert.ok(columns(study).includes('ctr'))
  for (const asc of [true, false]) {
    assert.equal(sortedRows(study.rows, 'ctr', asc).at(-1).industry, 'Physicians & Surgeons')
  }
  assert.deepEqual(study.rows, original)
  const rows = benchmarkRows()
  assert.equal(
    rows.length,
    studies.reduce((n, s) => n + s.rows.length, 0),
  )
  assert.equal(
    rows.find((r) => r.study === study.id && r.industry === 'Physicians & Surgeons').ctr_pct,
    '',
  )
  for (const r of rows) {
    assert.ok(r.report_url && r.data_table && r.period && r.sample)
    if (r.credit) assert.equal(r.compilation_license, license)
  }
  assert.equal(benchmarkRows([search])[0].publisher_snapshot, search.snapshot)
})

test('a benchmark link only prefills a verified CPC for an included platform', () => {
  const query = new URL(benchmarkPath(search.id, restaurant.industry), 'https://example.com')
    .searchParams
  assert.equal(selection(query).row, restaurant)
  query.set('cpc', '0.01')
  assert.equal(forecastReference(query, 'microsoft').row.cpc, 2.05)
  assert.equal(forecastReference(query, 'meta'), null)
  query.set('study', 'tiktok-sales-2025')
  query.set('industry', 'All industries')
  assert.equal(forecastReference(query, 'tiktok'), null)
  query.set('study', 'does-not-exist')
  assert.equal(forecastReference(query, 'google'), null)
})

test('cross-report search returns the matching industry and study without pooling costs', () => {
  const matches = searchIndustries('  ELECTRONICS  ')
  assert.equal(matches.length, 5)
  assert.equal(new Set(matches.map((m) => m.study.network)).size, 3)
  assert.ok(matches.every((m) => m.row.industry === 'Electronics' && m.study.rows.includes(m.row)))
  assert.deepEqual(searchIndustries(' '), [])
  assert.deepEqual(searchIndustries('all industries'), [])
  assert.ok(
    searchIndustries('food restaurants').every((m) => m.row.industry === 'Restaurants & Food'),
  )
})
