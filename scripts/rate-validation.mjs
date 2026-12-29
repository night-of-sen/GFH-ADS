import assert from 'node:assert/strict'
import { byId } from '../src/catalog.js'

const validString = (v) => typeof v === 'string' && v.trim() && v.length < 4000
const currencies = new Set(Intl.supportedValuesOf('currency'))
const geo = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' })

function verifyLink(str) {
  assert.ok(validString(str), 'Invalid source URL')
  const url = new URL(str)
  assert.ok(url.protocol === 'https:' && !url.username && !url.password, 'HTTPS sources only')
}

function verifyCurrency(currency, id) {
  assert.ok(currencies.has(currency), 'Invalid currency for ' + id)
}

export function validateRates(groups) {
  assert.ok(Array.isArray(groups) && groups.length > 0, 'Empty dataset')
  const ids = new Set()
  for (const g of groups) {
    assert.ok(g && typeof g === 'object' && !Array.isArray(g), 'Invalid dataset')
    assert.match(g.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    assert.ok(!ids.has(g.id), 'Repeated dataset ' + g.id)
    ids.add(g.id)
    for (const key of ['publisher', 'channel', 'period', 'format', 'stat', 'notes'])
      assert.ok(validString(g[key]), g.id + ' needs ' + key)
    for (const key of ['trackingWindow', 'payoutMinimum', 'payoutSchedule']) {
      if (g[key] !== undefined) assert.ok(validString(g[key]), g.id + ' has invalid ' + key)
    }
    if (g.platform) assert.ok(byId.has(g.platform), 'Unlinked channel ' + g.platform)
    verifyLink(g.url)
    if (g.table) verifyLink(g.table)
    if (g.creditUrl) verifyLink(g.creditUrl)
    if (g.extra) verifyLink(g.extra)
    if (g.license?.startsWith('https:')) verifyLink(g.license)
    if (g.currency !== undefined) verifyCurrency(g.currency, g.id)
    assert.ok(Array.isArray(g.rows) && g.rows.length > 0, 'Missing rows for ' + g.id)
    for (const row of g.rows) {
      assert.ok(row && typeof row === 'object' && !Array.isArray(row), 'Invalid row in ' + g.id)
      for (const key of ['industry', 'market', 'metric'])
        assert.ok(validString(row[key]), g.id + ' needs ' + key)
      if (/^[A-Z]{2}$/.test(row.market))
        assert.ok(geo.of(row.market) && !['EU', 'UK', 'ZZ'].includes(row.market), row.market)
      const amount = row.high === undefined ? row.value : row.high
      assert.ok(
        Number.isFinite(row.value) &&
          row.value >= 0 &&
          Number.isFinite(amount) &&
          amount >= row.value &&
          amount <= 1e8,
        'Invalid rate in ' + g.id,
      )
      if (row.metric === 'Commission') assert.ok(amount <= 100, 'Invalid percentage in ' + g.id)
      if (row.currency !== undefined || row.metric !== 'Commission')
        verifyCurrency(row.currency === undefined ? g.currency : row.currency, g.id)
      if (row.detail) assert.ok(validString(row.detail))
      if (row.url) verifyLink(row.url)
      if (row.table) verifyLink(row.table)
    }
  }
}

function rowsByScope(group) {
  const rows = new Map()
  for (const row of group.rows) {
    const key = JSON.stringify([
      row.metric,
      row.market,
      row.industry,
      row.channel ?? group.channel,
      row.format ?? group.format,
      // Employment Hero lists parallel local payouts under the same scope.
      group.id === 'openaffiliate-employment-hero' ? row.currency ?? group.currency : null,
    ])
    assert.ok(!rows.has(key), 'Ambiguous rate rows in ' + group.id)
    rows.set(key, row)
  }
  return rows
}

function checkBound(before, after, id) {
  if (before === after) return
  const ratio = after / before
  assert.ok(ratio >= 0.25 && ratio <= 4, 'Large change needs review in ' + id)
}

export function checkRefresh(previous, next) {
  assert.ok(Array.isArray(previous), 'Invalid previous dataset')
  if (previous.length) validateRates(previous)
  validateRates(next)
  const replacements = new Map(next.map((group) => [group.id, { group, rows: rowsByScope(group) }]))
  let oldCount = 0
  let retainedCount = 0
  for (const prior of previous) {
    const replacement = replacements.get(prior.id)
    assert.ok(replacement, 'Dataset disappeared: ' + prior.id)
    const { group, rows } = replacement
    const priorRows = rowsByScope(prior)
    oldCount += priorRows.size
    for (const [key, same] of priorRows) {
      const row = rows.get(key)
      if (!row) {
        assert.notEqual(prior.id, 'openaffiliate-employment-hero', 'Missing local payout or currency changed')
        continue
      }
      retainedCount += 1
      assert.equal(
        row.currency ?? group.currency,
        same.currency ?? prior.currency,
        'Currency changed for ' + group.id,
      )
      checkBound(same.value, row.value, group.id)
      checkBound(same.high ?? same.value, row.high ?? row.value, group.id)
    }
  }
  assert.ok(
    retainedCount >= oldCount * 0.9,
    'Over 10% of rows disappeared. Review upstream changes.',
  )
}
