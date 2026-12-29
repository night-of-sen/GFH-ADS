import test from 'node:test'
import assert from 'node:assert/strict'
import Papa from 'papaparse'
import {
  example,
  exportReconciliationCsv,
  MAX_CSV_BYTES,
  MAX_CSV_ROWS,
  parseReconciliationCsv,
  reconcileOrders,
} from '../src/reconcile.js'

test('parses actual CSV quoting and preserves leading zeros and exact minor units', () => {
  const claims = parseReconciliationCsv(
    '\ufeffcurrency,claimed_value,channel,order_id\r\nUSD,9.10,"Search, ""East""",00017\r\n',
    'claims',
    'USD',
  )
  assert.deepEqual(claims, [{ id: '00017', channel: 'Search, "East"', value: 910 }])
  assert.deepEqual(
    parseReconciliationCsv('order_id,order_value\nA1,0\nB1,3.141', 'orders', 'KWD'),
    [
      { id: 'A1', value: 0 },
      { id: 'B1', value: 3141 },
    ],
  )
  assert.deepEqual(parseReconciliationCsv('order_id,order_value\n', 'orders', 'USD'), [])
  assert.throws(
    () => parseReconciliationCsv('order_id,order_value\nA1,10.01', 'orders', 'JPY'),
    /whole units/,
  )
})

test('requires exact columns, selected currency, and a usable nonnegative amount', () => {
  for (const csv of [
    'order_id,order_value,customer_email\nA1,1.00,test@example.test',
    'order_id,order_value,order_value\nA1,1.00,2.00',
    'order_id\nA1',
  ]) {
    assert.throws(() => parseReconciliationCsv(csv, 'orders', 'USD'), /header fields/)
  }
  assert.throws(
    () => parseReconciliationCsv('order_id,order_value,currency\nA1,9.00,EUR', 'orders', 'USD'),
    /differs from the selected USD/,
  )
  assert.throws(
    () => parseReconciliationCsv('order_id,order_value\nA1,9.00,', 'orders', 'USD'),
    /needs 2 comma-separated fields/,
  )
  for (const value of ['-1.00', '$25', '5e1', '12.345', '10000000']) {
    assert.throws(
      () => parseReconciliationCsv(`order_id,order_value\nA1,${value}`, 'orders', 'USD'),
      /nonnegative order_value/,
    )
  }
  assert.throws(
    () => parseReconciliationCsv('order_id,channel,claimed_value\nA1,"Search,9', 'claims', 'USD'),
    /unclosed quotes/,
  )
})

test('bounds file bytes and row count, including byte size of multibyte text', () => {
  assert.throws(
    () => parseReconciliationCsv('あ'.repeat(Math.ceil(MAX_CSV_BYTES / 3) + 1), 'orders', 'USD'),
    /1 MiB/,
  )
  const rows = 'order_id,order_value\n' + 'A1,0\n'.repeat(MAX_CSV_ROWS)
  assert.equal(parseReconciliationCsv(rows, 'orders', 'USD').length, MAX_CSV_ROWS)
  assert.throws(() => parseReconciliationCsv(rows + 'A1,0\n', 'orders', 'USD'), /10,000/)
})

test('matches on exact orders, groups channel case variants, and flags each discrepancy', () => {
  const orders = parseReconciliationCsv(example.orders, 'orders', 'USD')
  const claims = parseReconciliationCsv(example.claims, 'claims', 'USD')
  claims[4].channel = 'affiliate NETWORK'
  const { results, counts, summary } = reconcileOrders(orders, claims)
  assert.deepEqual(summary, {
    storeOrders: 5,
    matchedOrders: 4,
    idsToReview: 5,
    storeValue: 31850,
    conflictingOrders: 1,
  })
  assert.deepEqual(counts, {
    repeatedOrder: 2,
    repeatedClaim: 1,
    overlap: 1,
    unmatched: 1,
    unclaimed: 1,
    mismatch: 1,
  })
  assert.deepEqual(
    results.map((row) => [row.id, row.flags]),
    [
      ['1001', []],
      ['1002', ['overlap']],
      ['1003', ['repeatedOrder', 'repeatedClaim', 'mismatch']],
      ['1004', ['unclaimed']],
      ['1005', ['repeatedOrder']],
      ['1006', ['unmatched']],
    ],
  )
  assert.deepEqual(results[2].channels, [{ channel: 'Affiliate network', rows: 2, values: [4200] }])
  assert.equal(results[4].orderValue, null)
  assert.equal(results[5].orderValue, null)
  const exact = reconcileOrders(
    [{ id: 'A01', value: 0 }],
    [{ id: 'a01', channel: 'Search', value: 0 }],
  )
  assert.deepEqual(
    exact.results.map((row) => row.flags),
    [['unclaimed'], ['unmatched']],
  )
})

test('exports one safe row per order ID with non-duplicated store value', () => {
  const id = '=SUM(1,2)'
  const { results } = reconcileOrders(
    [
      { id, value: 1250 },
      { id, value: 1250 },
    ],
    [
      { id, channel: '@search', value: 1250 },
      { id, channel: 'Affiliate', value: 1250 },
    ],
  )
  const parsed = Papa.parse(exportReconciliationCsv(results, 'USD'), { header: true })
  assert.deepEqual(parsed.errors, [])
  assert.equal(parsed.data.length, 1)
  assert.deepEqual(parsed.data[0], {
    order_id: "'=SUM(1,2)",
    currency: 'USD',
    store_value: '12.50',
    store_rows: '2',
    store_values_observed: '12.50',
    claim_details: "'@search (1 rows): 12.50 | Affiliate (1 rows): 12.50",
    findings: 'Repeated store rows | Cross-channel overlap',
  })
})
