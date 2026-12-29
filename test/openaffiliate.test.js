import test from 'node:test'
import assert from 'node:assert/strict'
import { strToU8, zipSync } from 'fflate'
import { extractPlan, parseCommission, parseOpenAffiliate } from '../scripts/openaffiliate.mjs'
import { rateKey } from '../src/rateKey.js'

const sha = 'b'.repeat(40)
const day = '2026-12-29'
const program = {
  name: 'Fixture',
  category: 'Software',
  status: 'active',
  kind: 'affiliate',
  verified: true,
  signup_url: 'https://brand.example.org/partners',
  last_verified_at: '2026-10-28',
  commission: {
    type: 'recurring', rate: '25%', value: 25, mode: 'percentage',
    conditions: '25% of qualifying subscription payments for twelve months.',
  },
  cookie_days: 60,
  payout: { minimum: 10, currency: 'USD', frequency: 'monthly' },
}

function source(records, rev = sha) {
  const root = 'open-affiliate-' + rev + '/'
  const files = { [root + 'README.md']: strToU8('License MIT') }
  for (const [slug, fields] of Object.entries(records))
    files[root + 'programs/' + slug + '.yaml'] = strToU8(JSON.stringify({ ...program, slug, ...fields }))
  return zipSync(files)
}

test('OpenAffiliate only accepts explicit percentages, cash units and consistent bounds', () => {
  const read = (rate, value, mode = 'tiered', currency = 'USD') =>
    parseCommission({ mode, rate, value, currency })
  assert.equal(read('up to 35%', 35).stat, 'Published maximum commission')
  assert.equal(read('from 25%', 25).stat, 'Published starting commission')
  assert.equal(read('15%–30%', 30).value, 15)
  assert.equal(read('10-15%', 15).high, 15)
  assert.equal(read('$15 to $1,000', 1000, 'flat').high, 1000)
  assert.equal(read('£15 per sale', 15, 'flat', 'GBP').currency, 'GBP')
  for (const [rate, value] of [
    ['20% then 5%', 20], ['35%', 25], ['120%', 120], ['90-10%', 10],
    ['20% + $50', 20], ['up to 10%-30%', 30], ['£25', 25], ['$5 in credits', 5],
  ]) assert.equal(read(rate, value), undefined)
})

test('registry records retain their verification date, linked evidence and unchanged rate ID', () => {
  const [first] = parseOpenAffiliate(source({ fixture: {} }), sha, day, [], [])
  assert.equal(first.period, 'Checked 2026-10-28')
  assert.ok(first.table.endsWith('/' + sha + '/programs/fixture.yaml'))
  assert.equal(first.trackingWindow, '60 days')
  assert.equal(first.payoutMinimum, 'USD 10')
  assert.equal(first.rows[0].market, 'Unspecified')
  const rev = 'c'.repeat(40)
  const update = { ...program.commission, value: 30, rate: '30%', conditions: '30% on paid sales.' }
  const [second] = parseOpenAffiliate(source({ fixture: { commission: update } }, rev), rev, day, [first], [])
  assert.equal(second.rows[0].value, 30)
  assert.equal(rateKey({ ...first, ...first.rows[0] }), rateKey({ ...second, ...second.rows[0] }))
  assert.throws(() => parseOpenAffiliate(source({ fixture: {} }), rev, day))
})

test('ambiguous, stale, inactive or dangerous offers cannot enter the registry', () => {
  const records = {
    good: { name: 'Approved' }, inactive: { status: 'paused' }, unknown: { verified: false },
    future: { last_verified_at: '2027-04-01' }, invalid: { last_verified_at: '2026-02-31' },
    credentials: { signup_url: 'https://owner:secret@brand.example.org/' },
    formula: { name: '=1+1' }, script: { signup_url: 'javascript:alert(1)' },
    conflict: { commission: { ...program.commission, conditions: 'Pays 30% for renewals.' } },
    duplicate: { name: 'Existing Tool' },
  }
  const results = parseOpenAffiliate(source(records), sha, day, [], [{ channel: 'ExistingTool' }])
  assert.deepEqual(results.map(g => g.channel), ['Approved'])
})

test('preserve a prior offer and its original evidence when a replacement needs review', () => {
  const previous = parseOpenAffiliate(source({ fixture: {} }), sha, day, [], [])
  const rev = 'd'.repeat(40)
  const zip = source({ fixture: { status: 'discontinued' }, active: { name: 'Active' } }, rev)
  const rows = parseOpenAffiliate(zip, rev, day, previous, [])
  const kept = rows.find(x => x.channel === 'Fixture')
  assert.ok(kept.reviewRequired)
  assert.equal(kept.table, previous[0].table)
  assert.equal(kept.period, previous[0].period)
  assert.equal(kept.verification, 'evidence')
})

test('a reviewed product template allows prices to move, while binding limits, currencies, markets and row order', () => {
  const data = {
    ...program, slug: 'google-workspace',
    commission: {
      mode: 'flat', value: 23, currency: 'USD', rate: 'up to USD 23 per user (US)',
      conditions: 'USD 8 Starter, USD 15 Standard, USD 23 Plus. Up to 100 users per account.',
    },
  }
  const prior = {
    period: 'Checked 2026-10-28',
    rows: ['Starter', 'Standard', 'Plus'].map((format, i) => ({
      format, value: [8, 15, 23][i], metric: 'Payout', market: 'US', detail: '100 users per account.',
    })),
  }
  const initial = extractPlan(data, prior)
  const change = (fields) => extractPlan({ ...data, commission: { ...data.commission, ...fields } }, prior)
  const next = change({ conditions: data.commission.conditions.replace('15', '16') })
  assert.equal(initial.signature, next.signature)
  assert.deepEqual(next.rows.map(r => r.value), [8, 16, 23])
  assert.notEqual(initial.signature, change({ currency: 'CAD' }).signature)
  assert.notEqual(initial.signature, change({ conditions: data.commission.conditions.replace('100', '300') }).signature)
  assert.notEqual(initial.signature, extractPlan(data, { ...prior, rows: prior.rows.toReversed() }).signature)
  assert.equal(change({ rate: 'up to USD 29 per user (US)' }), undefined)
  assert.equal(change({ conditions: data.commission.conditions.replace('15', '3') }), undefined)
})

// Synthetic text exercises the formula layer. Publication additionally requires
// a matching signature for the complete reviewed program and its display rows.
function formula(slug, rate, value, conditions, currency = 'USD') {
  const brand = slug === 'housecall-pro'
  const row = brand ? { metric: 'Payout' } : { metric: 'Commission' }
  const rows = brand ? [{ ...row, market: 'US' }, { ...row, market: 'CA' }]
    : [slug === 'vpsbg' ? { ...row, high: 20 } : row]
  return extractPlan({
    ...program, slug, network: 'partnerstack', commission: { rate, value, conditions, currency },
    payout: { currency },
  }, { rows, period: 'Checked 2026-10-28' })
}

test('keep two distinct Housecall Pro ceilings and both customer markets', () => {
  const read = (brand, network, value = brand) => formula('housecall-pro', 'Up to $' + brand, value,
    'Customer $' + brand + ' in US or CA. Brand $' + brand + ', network $' + network + '.')
  const first = read(250, 320)
  const next = read(270, 370)
  assert.equal(first.signature, next.signature)
  assert.deepEqual(next.rows.map(r => [r.market, r.value]), [['US', 270], ['CA', 270]])
  assert.equal(next.ceilingConflict.network.amount, 370)
  assert.equal(next.ceilingConflict.brand.unit, 'customer')
  assert.equal(next.ceilingConflict.network.unit, 'qualified lead')
  assert.match(next.rows[0].detail, /USD 370/)
  assert.equal(read(270, 370, 370), undefined)
  assert.equal(read(270, 270), undefined)
})

test('calculate a USD cap only when the published rate, cap and basis agree exactly', () => {
  const invoice = (pct, cap) => formula('invoice-data-extraction', pct + '%', pct,
    'For 12 months, up to $' + cap + ' on each purchase. For 12 months use up to $500 per purchase.')
  const bee = (pct, cap, currency) => formula('scrapingbee', pct + '%', pct,
    pct + '% capped at $' + cap + ' per customer per month on a $249 plan.', currency)
  assert.equal(invoice(20, 100).signature, invoice(22, 110).signature)
  assert.deepEqual(invoice(22, 110).rows[0].commissionCap,
    { currency: 'USD', amount: 110, basis: 500, unit: 'purchase' })
  assert.deepEqual(bee(25, 62.25).rows[0].commissionCap,
    { currency: 'USD', amount: 62.25, basis: 249, unit: 'customer-month' })
  assert.equal(invoice(21, 100), undefined)
  assert.equal(bee(25, 62.26), undefined)
  assert.equal(bee(25, 62.25, 'CAD'), undefined)
})

test('VPSBG reads the full monthly table and refuses gaps or reversed tiers', () => {
  const read = (edge, second) => formula('vpsbg', '6%-21%', 21,
    'Up to €125 6%, over €' + edge + ' ' + second + '%, over €500 15%, over €2,000 21%.', 'EUR')
  const next = read(125, 12)
  assert.deepEqual(next.rows[0].monthlyTiers, {
    currency: 'EUR',
    tiers: [{ over: 0, rate: 6 }, { over: 125, rate: 12 }, { over: 500, rate: 15 }, { over: 2000, rate: 21 }],
  })
  assert.equal(next.signature, read(125, 11).signature)
  assert.equal(read(130, 12), undefined)
  assert.equal(read(125, 16), undefined)
})
