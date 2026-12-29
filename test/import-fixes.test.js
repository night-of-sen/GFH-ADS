import test from 'node:test'
import assert from 'node:assert/strict'
import { auditCampaigns, importCampaigns } from '../src/performance.js'
import { MAX_CSV_ROWS, parseReconciliationCsv, reconcileOrders } from '../src/reconcile.js'

test('blank lines cannot truncate the last order or conceal extra CSV records', () => {
  const parse = (text) => parseReconciliationCsv(text, 'orders', 'USD')
  const records = Array.from({ length: MAX_CSV_ROWS }, (_, i) => [i, '1.00'].join(','))
  const csv = ['order_id,order_value', '', '', '', '', ...records].join('\r\n')
  const orders = parse(csv)
  assert.equal(orders.length, MAX_CSV_ROWS)
  assert.equal(orders.at(-1).id, String(MAX_CSV_ROWS - 1))
  assert.equal(reconcileOrders(orders, []).summary.storeValue, MAX_CSV_ROWS * 100)
  assert.throws(() => parse(csv + '\r\nextra,1.00'), /10,000/)
  assert.throws(() => parse(csv + '\r\n"'), /unclosed quotes/)
})

test('conflicting currency columns and monetary headings cannot silently mix currencies', () => {
  for (const csv of [
    'Spend,Currency,Account currency\n10,USD,EUR',
    'Spend,Currency,Currency code\n10,USD,USD\n20,USD,CAD',
    'Spend (€),Revenue (USD)\n10,40',
    'Spend (EUR),Revenue ($)\n10,40',
    'Spend (¥),Revenue\n10,40',
  ]) {
    assert.throws(() => importCampaigns(csv), /currency/)
  }
  assert.equal(importCampaigns('Spend (€),Revenue\n10,40').currency, 'EUR')
  const imported = importCampaigns('Spend ($),Currency,Account currency\n10,CAD,cad')
  assert.equal(imported.currency, 'CAD')
})

test('duplicate selected metric headings cannot silently discard sales or outcomes', () => {
  for (const metric of ['Revenue', 'Clicks', 'Impressions', 'Conversions']) {
    assert.throws(
      () => importCampaigns(`Spend,${metric},${metric}\n100,0,500`),
      /duplicate headings/,
    )
  }
})

test('Meta link clicks take precedence over Clicks (all) regardless of header order', () => {
  for (const csv of [
    'Spend,Clicks (all),Link clicks\n200,500,50',
    'Spend,Link clicks,Clicks (all)\n200,50,500',
    'Spend,Link clicks\n200,50',
  ]) {
    const { rows, notes } = importCampaigns(csv)
    assert.equal(auditCampaigns(rows).total.cpc, 4)
    assert.match(notes.join(' '), /Link clicks/)
  }
  assert.equal(importCampaigns('Spend,Clicks (all)\n200,500').rows[0].clicks, '500')
})

test('money inputs check the selected currency and counts cannot carry currency symbols', () => {
  const rows = [{ spend: '$20' }]
  const settings = { budget: '$100', days: 10, elapsed: 2, cpa: '$5' }
  assert.equal(auditCampaigns(rows, settings).pace.remaining, 80)
  assert.throws(() => auditCampaigns(rows, { ...settings, budget: '€100' }), /Total budget.*USD/)
  assert.throws(() => auditCampaigns(rows, { cpa: '¥200' }), /Target CPA.*USD/)
  assert.throws(() => auditCampaigns(rows, { margin: '$50' }), /currency symbol/)
  assert.throws(() => auditCampaigns([{ spend: 1, clicks: '$20' }]), /currency symbol/)
})

test('margin warnings follow the report currency precision for rows, channels and totals', () => {
  for (const [currency, spend, revenue, margin, expected] of [
    ['KWD', 0.004, 0.01, 20, true],
    ['JPY', 1, 2, 40, false],
    ['USD', 0.005, 0, 100, true],
  ]) {
    const audit = auditCampaigns([{ spend, revenue }], { currency, margin })
    for (const result of [audit.total, audit.rows[0], audit.channels[0]]) {
      assert.equal(
        result.checks.some((check) => check.includes('Margin fails')),
        expected,
      )
    }
  }
})
