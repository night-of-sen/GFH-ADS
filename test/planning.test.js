import assert from 'node:assert/strict'
import test from 'node:test'
import { forecast, compareRates, currencies } from '../src/metrics.js'
import { buildLinks, inspectLink, validateUrl } from '../src/links.js'
import { createPlan } from '../src/campaign.js'
import { byId } from '../src/catalog.js'

const near = (actual, target) =>
  assert.ok(Math.abs(actual - target) < 1e-9, actual + ' differs from ' + target)
const inputs = {
  mode: 'sales',
  budget: 50,
  days: 7,
  cpc: 0.7,
  value: 80,
  rate: 2,
  margin: 40,
  currency: 'USD',
}
test('net sales scenario can lose money despite positive ROAS', () => {
  const f = forecast(inputs)
  assert.equal(f.spend, 350)
  assert.equal(f.breakEvenCPA, 32)
  assert.equal(f.breakEvenCPC, 0.64)
  assert.equal(f.breakEvenROAS, 2.5)
  near(f.scenarios[1].actions, 10)
  near(f.scenarios[1].net, -30)
  near(f.scenarios[1].roas, 800 / 350)
  assert.deepEqual(
    f.scenarios.map((s) => s.rate),
    [1.5, 2, 2.5],
  )
})
test('include lead close rates and approved affiliate commissions', () => {
  const lead = forecast({ ...inputs, mode: 'leads', success: 25 })
  assert.equal(lead.breakEvenCPA, 8)
  near(lead.scenarios[1].revenue, 200)
  const aff = forecast({ ...inputs, mode: 'affiliate', success: 70 })
  assert.equal(aff.breakEvenCPA, 56)
  near(aff.scenarios[1].revenue, 560)
  near(aff.scenarios[1].net, 210)
  assert.equal(aff.breakEvenROAS, 1)
})
test('forecast bounds and zero outcomes', () => {
  for (const patch of [
    { budget: 0 },
    { mode: 'invalid' },
    { days: 1.5 },
    { cpc: 0 },
    { rate: '' },
    { margin: 101 },
    { currency: 'abc' },
    { mode: 'leads', success: -1 },
  ])
    assert.equal(forecast({ ...inputs, ...patch }), null)
  assert.equal(forecast({ ...inputs, rate: 0 }).scenarios[1].cpa, null)
  assert.equal(forecast({ ...inputs, rate: 98 }).scenarios[2].rate, 100)
  assert.equal(forecast({ ...inputs, mode: 'affiliate', success: 0 }).breakEvenRate, null)
})
test('two-sided binary results guard against invalid counts and small samples', () => {
  assert.equal(compareRates(10, 11, 50, 1), null)
  assert.equal(compareRates('', '0', '10', '1'), null)
  assert.equal(compareRates(100, 0, 110, 3).p, null)
  assert.equal(compareRates(100, 20, 100, 20).p, 1)
  const result = compareRates(1000, 50, 1000, 75)
  assert.ok(Math.abs(result.p - 0.02092) < 0.0001)
  assert.ok(result.low > 0 && result.high > result.delta)
  assert.equal(result.p, compareRates(1000, 75, 1000, 50).p)
})
const links = {
  mode: 'build',
  source: 'google',
  medium: 'cpc',
  campaign: 'a & b',
  destinations: 'https://example.org/?v=a&utm_source=old#target\ninvalid',
}
test('bulk tracking preserves existing tags by default, fragments and non-campaign values', () => {
  const rows = buildLinks(links)
  const url = new URL(rows[0].href)
  assert.equal(url.hash, '#target')
  assert.equal(url.searchParams.get('utm_source'), 'old')
  assert.equal(url.searchParams.get('utm_campaign'), 'a & b')
  assert.equal(url.searchParams.get('v'), 'a')
  assert.ok(rows[0].warnings.some((w) => w.includes('Kept')))
  assert.equal(rows[1].href, '')
  assert.throws(() => buildLinks({ ...links, destinations: 'x\n'.repeat(101) }))
  assert.throws(() => buildLinks({ ...links, campaign: ' ' }))
})
test('inspect never rewrites approved links, warnings cover conflicting tags and copied IDs', () => {
  const raw = 'https://example.com/?s=a%20b&UTM_source=1&utm_source=2&gclid=x#utm_medium=y'
  const row = buildLinks({ ...links, mode: 'inspect', destinations: raw })[0]
  assert.equal(row.href, raw)
  for (const warning of ['click IDs', 'fragment', 'lowercase', 'Duplicate', 'Missing'])
    assert.ok(row.warnings.some((w) => w.includes(warning)))
  const tagged = buildLinks({ ...links, destinations: raw, replace: true })[0]
  assert.deepEqual(new URL(tagged.href).searchParams.getAll('utm_source'), ['google'])
  assert.ok(!tagged.href.includes('UTM_source'))
  assert.ok(inspectLink('https://example.org/?email=a%40b.co').some((w) => w.includes('personal')))
  for (const raw of [
    'javascript:alert(1)',
    'https://user@site.test',
    'https://s:a@s.test',
    'data:text/html,abc',
    'http:foo',
  ])
    assert.throws(() => validateUrl(raw))
})
test('campaign briefs use the selected currency without changing amounts', () => {
  assert.equal(new Set(currencies).size, currencies.length)
  const form = {
    ...inputs,
    goal: 'Sales',
    country: 'US',
    name: 'Demo',
    destination: 'https://example.com/?UTM_SOURCE=old',
    notes: '',
  }
  const jpy = createPlan(byId.get('google'), { ...form, currency: 'JPY' })
  assert.equal(jpy['Planned spend (JPY)'], '350')
  assert.ok(!jpy['Landing page'].includes('old'))
  assert.equal(
    createPlan(byId.get('google'), { ...form, currency: 'KWD', budget: '1.002' })[
      'Planned spend (KWD)'
    ],
    '7.014',
  )
})
