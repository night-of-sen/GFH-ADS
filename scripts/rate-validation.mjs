import assert from 'node:assert/strict'
import { byId } from '../src/catalog.js'

const validString = (v) => typeof v === 'string' && v.trim() && v.length < 4000
function verifyLink(str) {
  const url = new URL(str)
  assert.ok(url.protocol === 'https:' && !url.username && !url.password, 'HTTPS sources only')
}
export function validateRates(groups) {
  assert.ok(Array.isArray(groups) && groups.length > 0, 'Empty dataset')
  const ids = new Set()
  const geo = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' })
  for (const g of groups) {
    assert.match(g.id, /^[a-z0-9-]+$/)
    assert.ok(!ids.has(g.id), 'Repeated dataset ' + g.id)
    ids.add(g.id)
    for (const key of ['publisher', 'channel', 'period', 'format', 'stat', 'notes'])
      assert.ok(validString(g[key]), g.id + ' needs ' + key)
    if (g.platform) assert.ok(byId.has(g.platform), 'Unlinked channel ' + g.platform)
    verifyLink(g.url)
    if (g.table) verifyLink(g.table)
    if (g.creditUrl) verifyLink(g.creditUrl)
    if (g.extra) verifyLink(g.extra)
    if (g.license?.startsWith('https:')) verifyLink(g.license)
    assert.ok(Array.isArray(g.rows) && g.rows.length > 0, 'Missing rows for ' + g.id)
    for (const row of g.rows) {
      for (const key of ['industry', 'market', 'metric'])
        assert.ok(validString(row[key]), g.id + ' needs ' + key)
      if (/^[A-Z]{2}$/.test(row.market))
        assert.ok(geo.of(row.market) && !['EU', 'UK', 'ZZ'].includes(row.market), row.market)
      const amount = row.high ?? row.value
      assert.ok(
        Number.isFinite(row.value) &&
          row.value >= 0 &&
          Number.isFinite(amount) &&
          amount >= row.value &&
          amount <= 1e8,
        'Invalid rate in ' + g.id,
      )
      if (row.metric === 'Commission') assert.ok(amount <= 100, 'Invalid percentage in ' + g.id)
      else assert.match(row.currency || g.currency, /^[A-Z]{3}$/)
      if (row.detail) assert.ok(validString(row.detail))
      if (row.url) verifyLink(row.url)
      if (row.table) verifyLink(row.table)
    }
  }
}

export function checkRefresh(previous, next) {
  validateRates(next)
  const count = (groups) => groups.reduce((n, g) => n + g.rows.length, 0)
  assert.ok(
    count(next) >= count(previous) * 0.9,
    'Over 10% of rows disappeared. Review upstream changes.',
  )
  const old = new Map(previous.map((g) => [g.id, g]))
  for (const group of next) {
    const prior = old.get(group.id)
    if (!prior) continue
    for (const row of group.rows) {
      const same = prior.rows.find(
        (r) => r.metric === row.metric && r.industry === row.industry && r.market === row.market,
      )
      if (!same?.value) continue
      assert.equal(
        row.currency || group.currency,
        same.currency || prior.currency,
        'Currency changed for ' + group.id,
      )
      for (const ratio of [
        row.value / same.value,
        (row.high ?? row.value) / (same.high ?? same.value),
      ]) {
        assert.ok(ratio >= 0.25 && ratio <= 4, 'Large change needs review in ' + group.id)
      }
    }
  }
}
