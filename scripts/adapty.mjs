import assert from 'node:assert/strict'
import Papa from 'papaparse'

function parseTable(text) {
  const { data, errors } = Papa.parse(text, { header: true, skipEmptyLines: true })
  assert.equal(errors.length, 0, errors[0]?.message)
  return data
}

// This adapter is specific to Adapty's 2026 edition. Review the definitions,
// population and publication terms before importing a different edition.
export function buildAdapty({ csv, taxonomy, manifest, sha, license }) {
  assert.match(sha, /^[a-f0-9]{40}$/)
  assert.match(license, /^MIT License\s+Copyright \(c\) 2026 Adapty/)
  assert.match(license, /OTHER DEALINGS IN THE\s+SOFTWARE\.\s*$/)
  assert.equal(manifest.schema_version, 2)
  assert.equal(manifest.vintage, '2026')
  assert.equal(manifest.data_period.start, '2025-01-01')
  assert.equal(manifest.data_period.end, '2025-12-31')
  assert.equal(manifest.report_url, 'https://adapty.io/apple-ads-for-subscription-apps/')
  assert.equal(manifest.sample.apps, '8000+')
  assert.equal(manifest.sample.ad_groups, '1000000+')
  assert.equal(manifest.coverage.category_country_intersections_available, false)
  const scopes = { country: 90, app_store_genre: 22, sub_niche: 59 }
  assert.deepEqual(manifest.coverage.scopes, scopes)

  const labels = new Map()
  for (const { scope, key, label } of parseTable(taxonomy)) {
    assert.ok(label && !labels.has(scope + '/' + key))
    labels.set(scope + '/' + key, label)
  }
  const rows = []
  const keys = new Set()
  const counts = { country: 0, app_store_genre: 0, sub_niche: 0 }
  for (const r of parseTable(csv)) {
    // Exclude country medians, weighted means and percentage rows.
    if (r.scope === 'overall' || !['cpa', 'cpt'].includes(r.metric)) continue
    assert.ok(Object.hasOwn(scopes, r.scope))
    assert.equal(r.stat, 'aggregate')
    assert.equal(r.unit, 'usd')
    assert.equal(r.period, '2025')
    assert.equal(r.traffic_source, 'apple_ads')
    const value = Number(r.value)
    assert.ok(Number.isFinite(value) && value > 0)
    const metric = r.metric === 'cpa' ? 'CPD' : 'CPT'
    let market = 'Global'
    let industry = 'All industries'
    if (r.scope === 'country') {
      assert.match(r.geo, /^[A-Z]{2}$/)
      assert.equal(r.category, 'all')
      assert.equal(r.sub_niche, 'all')
      market = r.geo
    } else {
      assert.equal(r.geo, 'global')
      const niche = r.scope === 'sub_niche'
      const label = labels.get(r.scope + '/' + (niche ? r.sub_niche : r.category))
      assert.ok(label)
      // A niche and a primary App Store genre may have the same published name.
      industry = niche ? label + ' (niche)' : label
    }
    const key = market + '/' + industry + '/' + metric
    assert.ok(!keys.has(key), 'Duplicate Adapty row ' + key)
    keys.add(key)
    counts[r.scope]++
    rows.push({ market, industry, metric, value })
  }
  for (const [scope, count] of Object.entries(scopes)) assert.equal(counts[scope], count * 2)
  for (const row of rows)
    assert.ok(
      keys.has(row.market + '/' + row.industry + '/' + (row.metric === 'CPT' ? 'CPD' : 'CPT')),
    )

  const source = 'https://github.com/adaptyteam/apple-ads-benchmarks/blob/' + sha
  return {
    id: 'adapty-apple-ads-2026',
    channel: 'Apple Ads',
    platform: 'apple',
    format: 'Subscription apps',
    period: 'Jan–Dec 2025',
    publisher: 'Adapty',
    url: manifest.report_url,
    table: source + '/data/2026/acquisition.csv',
    stat: 'Aggregate',
    notes:
      'Adapty’s 2026 report covers 8,000+ subscription apps and 1,000,000+ ad groups. CPD is spend per App Store download (the report’s CPA). A download does not confirm an install or a paid subscription. CPT is spend per tap. Country figures span all genres. The 22 genres and 59 niches are global only. Adapty does not disclose app counts per row.',
    currency: 'USD',
    credit: 'Apple Ads for subscription apps 2026 · Copyright (c) 2026 Adapty',
    license: source + '/LICENSE',
    licenseText: license.trim(),
    rows,
  }
}
