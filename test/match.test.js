import test from 'node:test'
import assert from 'node:assert/strict'
import { catalog, isAffiliate, isPublisher, marketsOf } from '../src/catalog.js'
import { matchingChannels, objectives, shortlist } from '../src/match.js'

test('channel finder keeps local options alongside distinct buying routes', () => {
  const matches = matchingChannels(catalog, 'JP', 'Sales')
  const picks = shortlist(matches, 'Sales')
  assert.ok(picks.some((item) => item.id === 'rakuten-rpp'))
  assert.ok(picks.some((item) => item.id === 'lyads'))
  assert.equal(new Set(picks.map((item) => item.category)).size, 3)
  assert.ok(!matches.some((item) => item.id === 'baidu'))
})

test('category filters allow multiple options of the same type without duplicate picks', () => {
  const matches = matchingChannels(catalog, 'US', 'App installs')
  const mobile = matches.filter((item) => item.category === 'Mobile apps')
  assert.ok(matches.some((item) => item.id === 'meta'))
  assert.ok(!matches.some((item) => item.id === 'remerge'))
  const picks = shortlist(mobile, 'App installs')
  assert.equal(new Set(picks.map((item) => item.id)).size, 3)
  assert.deepEqual(shortlist(mobile.slice(0, 1), 'App installs'), mobile.slice(0, 1))
})

test('sales commissions and qualified actions lead to different partner shortlists', () => {
  const sales = matchingChannels(catalog, 'US', 'Affiliate sales')
  const leads = matchingChannels(catalog, 'US', 'Qualified referrals')
  assert.ok(leads.some((item) => item.id === 'shopify-affiliates'))
  assert.ok(!sales.some((item) => item.id === 'shopify-affiliates'))
  assert.ok(sales.some((item) => item.id === 'walmart-affiliates'))
  assert.ok(!leads.some((item) => item.id === 'walmart-affiliates'))
})

test('every market and objective stays in scope, including sparse and empty matches', () => {
  for (const goal of Object.keys(objectives)) {
    const partnerGoal = ['Affiliate sales', 'Qualified referrals', 'Content partnership'].includes(
      goal,
    )
    for (const market of marketsOf(catalog)) {
      const matches = matchingChannels(catalog, market, goal)
      for (const item of matches) {
        assert.ok(item.codes.includes(market))
        assert.equal(isAffiliate(item), partnerGoal)
        assert.ok(!isPublisher(item))
      }
      const picks = shortlist(matches, goal)
      assert.equal(new Set(picks).size, Math.min(matches.length, 3))
      assert.ok(picks.every((item) => matches.includes(item)))
    }
  }
})
