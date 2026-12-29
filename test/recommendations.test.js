import assert from 'node:assert/strict'
import test from 'node:test'
import { catalog, byId, isAffiliate } from '../src/catalog.js'
import { createPlan } from '../src/campaign.js'
import {
  audiences,
  products,
  matchingChannels,
  shortlist,
  fit,
  recommend,
  testMix,
} from '../src/match.js'

function picks(country, goal, product, audience) {
  return recommend(matchingChannels(catalog, country, goal), goal, product, audience)
}

test('unpersonalized results keep the current market and objective shortlist', () => {
  for (const [country, goal] of [
    ['US', 'Sales'],
    ['JP', 'Sales'],
    ['PT', 'Lead generation'],
  ]) {
    assert.deepEqual(
      picks(country, goal),
      shortlist(matchingChannels(catalog, country, goal), goal),
    )
  }
  assert.deepEqual(recommend([], 'Sales', 'food', 'nearby'), [])
})

test('named signals reference actual channels and explain the top choices', () => {
  for (const rule of [...Object.values(products), ...Object.values(audiences)]) {
    for (const id of rule.profiles) assert.ok(byId.has(id), id)
  }
  const business = picks('US', 'Lead generation', 'software', 'business')
  assert.equal(business[0].id, 'linkedin')
  assert.deepEqual(fit(business[0], 'software', 'business').reasons, [
    products.software.label,
    audiences.business.label,
  ])
  assert.equal(picks('US', 'Sales', 'store', 'returning')[0].id, 'criteo')
  assert.equal(picks('BR', 'Sales', 'food', 'nearby')[0].id, 'ifood')
  assert.equal(picks('JP', 'Sales', 'marketplace', 'intent')[0].id, 'rakuten-rpp')
  assert.ok(picks('US', 'App installs', 'game', 'players').some((i) => i.id === 'unity-ads'))
})

test('preferences cannot import profiles outside the selected market, goal or category', () => {
  const allowed = matchingChannels(catalog, 'US', 'Sales').filter((i) => i.category === 'Search')
  const selected = recommend(allowed, 'Sales', 'travel', 'players')
  assert.equal(new Set(selected).size, Math.min(3, allowed.length))
  assert.ok(selected.every((i) => allowed.includes(i)))
  const partners = picks('US', 'Affiliate sales', 'travel', '')
  assert.ok(partners.every(isAffiliate))
  assert.ok(partners.some((i) => i.id === 'booking-com-affiliates'))
})

test('a channel fitting both preferences precedes partial fits and broader alternatives', () => {
  const results = recommend(
    ['meta', 'google', 'criteo', 'yelp'].map((id) => byId.get(id)),
    'Sales',
    'store',
    'returning',
  )
  assert.deepEqual(
    results.map((item) => item.id),
    ['criteo', 'google', 'meta'],
  )
  assert.deepEqual(fit(byId.get('yelp'), 'store', 'returning').reasons, [])
})

const pilot = { currency: 'USD', total: '100', days: '7', target: '35' }
test('spend targets control test breadth, whole daily amounts and the unused balance', () => {
  assert.equal(testMix({ ...pilot, total: '' }, 3), null)
  assert.equal(testMix(pilot, 0), null)
  assert.equal(testMix({ ...pilot, target: '' }, 3).slots, 1)
  assert.equal(testMix(pilot, 3).slots, 2)
  assert.equal(testMix({ ...pilot, total: '105' }, 3).slots, 3)
  assert.equal(testMix({ ...pilot, total: '105' }, 1).slots, 1)
  const mix = testMix(pilot, 3)
  assert.equal(mix.budget, '7.14')
  assert.equal(mix.reserve, 0.04)
  const brief = createPlan(byId.get('google'), {
    ...mix,
    country: 'US',
    goal: 'Sales',
    destination: 'https://example.com',
    name: 'Pilot',
    notes: '',
  })
  assert.equal(brief['Planned spend (USD)'], '49.98')
})

test('allocation respects currency precision, including minimums after rounding', () => {
  const yen = testMix({ ...pilot, currency: 'JPY', total: '1000', target: '333' }, 3)
  assert.equal(yen.slots, 2)
  assert.equal(yen.budget, '71')
  assert.equal(yen.reserve, 6)
  const fils = testMix({ ...pilot, currency: 'KWD', total: '0.021', target: '0.007' }, 3)
  assert.equal(fils.slots, 3)
  assert.equal(fils.budget, '0.001')
  for (const patch of [
    { currency: 'ABC' },
    { target: '0' },
    { days: '0' },
    { days: '1.5' },
    { days: '366' },
    { total: '0.001' },
    { target: '101' },
    { currency: 'JPY', total: '1.5' },
  ]) {
    assert.ok(testMix({ ...pilot, ...patch }, 3).error)
  }
})

test('funded shares plus the rounding reserve always reconcile to the test budget', () => {
  for (const [currency, scale] of [
    ['USD', 100],
    ['JPY', 1],
    ['KWD', 1000],
  ]) {
    for (const days of [1, 7, 28, 365]) {
      for (const target of ['', '300', '500', '999']) {
        const mix = testMix({ currency, total: '1000', days, target }, 3)
        if (mix.error) {
          assert.ok(Math.ceil((+target * scale) / days) * days > 1000 * scale)
          continue
        }
        assert.ok(mix.amount >= +target && mix.reserve >= 0)
        assert.equal(
          Math.round(mix.amount * scale) * mix.slots + Math.round(mix.reserve * scale),
          1000 * scale,
        )
      }
    }
  }
})
