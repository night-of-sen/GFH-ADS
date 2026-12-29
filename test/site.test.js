import test from 'node:test'
import assert from 'node:assert/strict'
import {
  catalog,
  byId,
  country,
  countryOptions,
  marketsOf,
  filterCatalog,
  isAffiliate,
} from '../src/catalog.js'
import { createPlan, exportCSV } from '../src/campaign.js'
import reports from '../reports.json' with { type: 'json' }
import guides from '../guides.json' with { type: 'json' }

function checkUrl(href) {
  const url = new URL(href)
  assert.equal(url.protocol, 'https:', href)
  assert.equal(url.username + url.password, '', href)
}
const validSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

test('profiles have unique URLs, ISO markets, official destinations and setup content', () => {
  assert.equal(byId.size, catalog.length)
  for (const item of catalog) {
    assert.match(item.id, validSlug)
    for (const key of ['name', 'description', 'rules', 'account', 'category', 'pricing', 'url'])
      assert.ok(item[key]?.trim(), item.id + ' ' + key)
    assert.ok(item.steps.length >= 3 && item.steps.every((step) => step.trim()), item.id)
    assert.equal(item.codes.length, new Set(item.codes).size, item.id)
    for (const code of item.codes) {
      assert.match(code, /^[A-Z]{2}$/)
      assert.notEqual(country(code), code)
    }
    for (const href of [item.url, item.policy, item.launch].filter(Boolean)) checkUrl(href)
  }
})

test('editorial pages have distinct slugs, sources and valid platform references', () => {
  for (const pages of [guides, reports]) {
    assert.equal(new Set(pages.map((entry) => entry.id)).size, pages.length)
    for (const entry of pages) {
      assert.match(entry.id, validSlug)
      assert.ok(entry.title && entry.summary && entry.sections.length && entry.sources.length)
      assert.ok(entry.sections.every((section) => section.heading && section.body))
      for (const source of entry.sources) checkUrl(source.url)
    }
  }
  for (const report of reports) {
    assert.ok(report.channels.length > 0)
    for (const id of report.channels) assert.ok(byId.has(id), id)
  }
})

test('country search prioritizes exact ISO codes and aliases over substrings', () => {
  for (const [term, code] of [
    ['US', 'US'],
    ['UK', 'GB'],
    ['CA', 'CA'],
    ['in', 'IN'],
    ['USA', 'US'],
    ['UAE', 'AE'],
    ['China', 'CN'],
    ['Hong Kong', 'HK'],
  ]) {
    assert.equal(countryOptions(marketsOf(catalog), term)[0], code)
    assert.deepEqual(filterCatalog(catalog, { q: term }), filterCatalog(catalog, { market: code }))
  }
  assert.equal(filterCatalog(catalog, { q: '不存在的渠道' }).length, 0)
})
test('keyword, market, category and pricing filters intersect', () => {
  const hits = filterCatalog(catalog, {
    q: 'instagram',
    market: 'US',
    category: 'Social',
    price: 'CPM',
  })
  assert.ok(hits.some((item) => item.id === 'meta'))
  assert.equal(filterCatalog(hits, { market: 'CN' }).length, 0)
  for (const q of ['E-commerce', 'B2B', 'Native ads', 'Mobile apps'])
    assert.ok(filterCatalog(catalog, { q }).length, q)
  for (const q of ['Travel', 'Hosting', 'Software', 'Retail'])
    assert.ok(filterCatalog(catalog.filter(isAffiliate), { q }).length, q)
  assert.deepEqual(
    filterCatalog(catalog, { q: 'custom' }),
    filterCatalog(catalog, { price: 'Custom' }),
  )
})

const inputs = {
  destination: 'https://example.org/shop?variant=42&utm_source=prior#item',
  country: 'US',
  budget: '2.30',
  days: '9',
  name: 'Test campaign',
  goal: 'Sales',
  notes: '=5,"test"',
}
test('brief preserves landing parameters, adds UTMs, calculates spend and escapes spreadsheet content', () => {
  const plan = createPlan(byId.get('google'), inputs)
  assert.equal(plan['Planned spend (USD)'], '20.70')
  const link = new URL(plan['Landing page'])
  assert.equal(link.hash, '#item')
  assert.equal(link.searchParams.get('variant'), '42')
  assert.deepEqual(link.searchParams.getAll('utm_source'), ['google'])
  assert.equal(link.searchParams.get('utm_campaign'), 'Test campaign')
  assert.match(exportCSV(plan), /"'=5,""test"""/)
  for (const destination of ['javascript:alert(1)', 'file:///secret', 'https://user@example.org']) {
    assert.throws(() => createPlan(byId.get('meta'), { ...inputs, destination }))
  }
})
test('affiliate brief leaves approved tracking links intact and omits ad spend', () => {
  const plan = createPlan(byId.get('awin'), inputs)
  assert.equal(plan['Landing page'], inputs.destination)
  assert.ok(!('Daily budget (USD)' in plan))
})
