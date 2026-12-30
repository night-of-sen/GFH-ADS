import assert from 'node:assert/strict'
import { rateKey } from '../src/rateKey.js'
import { mirrors } from './lebesgue-references.mjs'

const dimensions = ['id', 'market', 'industry', 'channel', 'metric', 'format', 'currency']
const sourceFields = ['publisher', 'url', 'credit', 'creditUrl', 'license', 'licenseText', 'verification', 'reviewRequired', 'category']
const shaPattern = /^[a-f0-9]{40}$/
const revisionPattern = (check) => check.url ? /^[a-f0-9]{64}$/ : shaPattern
const isRecord = (value) => value && typeof value === 'object' && !Array.isArray(value)
const isoDate = (value) =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value
const nonempty = (value) => typeof value === 'string' && value.trim().length > 0
const select = (obj, fields) =>
  Object.fromEntries(fields.filter((key) => obj[key] !== undefined).map((key) => [key, obj[key]]))
const samePrice = (a, b) => a.value === b.value && a.high === b.high && a.stat === b.stat
const active = (point) => point && point.kind !== 'removed'

export function emptyHistory() {
  return { version: 1, feeds: {}, datasets: {}, series: {} }
}

function verifySource(source) {
  assert.ok(nonempty(source), 'Missing history source')
  const url = new URL(source)
  assert.ok(
    url.protocol === 'https:' && !url.username && !url.password,
    'History source must use HTTPS',
  )
}

function verifyCheck(check) {
  assert.ok(
    isRecord(check) &&
      isoDate(check.checked) &&
      revisionPattern(check).test(check.revision) &&
      nonempty(check.repo) &&
      Number.isSafeInteger(check.rows) &&
      check.rows > 0,
    'Invalid history checkpoint',
  )
  if (check.url) {
    verifySource(check.url)
    assert.equal(check.repo, check.url)
    assert.ok(check.parent === '' || revisionPattern(check).test(check.parent), 'Invalid parent digest')
  }
  if (check.lastFailure) assert.ok(isoDate(check.lastFailure) && check.lastFailure >= check.checked)
  if (check.via) verifySource(check.via)
  if (check.references) {
    const {matched, conflicts, checked, tables = []} = check.references
    assert.ok(isoDate(checked || check.lastFailure) && isRecord(matched) && Array.isArray(conflicts))
    for (const table of tables) {
      verifySource(table.url)
      assert.ok(Number.isInteger(table.matches) && table.matches >= 0 && table.matches <= check.rows)
    }
    for (const [code, link] of Object.entries(matched)) {
      assert.match(code, /^[A-Z]{2}$/)
      if (!mirrors.includes(link)) assert.match(link, /^https:\/\/github\.com\/[^/]+\/[^/]+\/blob\/[a-f0-9]{40}\//)
      assert.ok(!conflicts.includes(code))
    }
  }
}

export function validateRateHistory(history) {
  assert.ok(
    isRecord(history) &&
      history.version === 1 &&
      isRecord(history.feeds) &&
      isRecord(history.datasets) &&
      isRecord(history.series),
    'Invalid rate history',
  )
  const revisions = new Map()
  const live = new Map()
  for (const [feed, checkpoint] of Object.entries(history.feeds)) {
    verifyCheck(checkpoint)
    const list = checkpoint.revisions
    assert.ok(
      Array.isArray(list) &&
        list.length > 0 &&
        list.every((sha) => revisionPattern(checkpoint).test(sha)) &&
        new Set(list).size === list.length &&
        list.at(-1) === checkpoint.revision,
      'Invalid revision history for ' + feed,
    )
    revisions.set(feed, new Map(list.map((sha, index) => [sha, index])))
    live.set(feed, 0)
  }
  for (const source of Object.values(history.datasets)) {
    assert.ok(isRecord(source) && nonempty(source.publisher), 'Invalid history dataset')
    verifySource(source.url)
    if (source.creditUrl !== undefined) verifySource(source.creditUrl)
    if (source.license?.startsWith('https:')) verifySource(source.license)
  }
  for (const [key, series] of Object.entries(history.series)) {
    assert.ok(
      isRecord(series) &&
        dimensions.slice(0, -1).every((field) => nonempty(series[field])) &&
        nonempty(series.period) &&
        (series.currency === undefined || nonempty(series.currency)),
      'Invalid history offer',
    )
    assert.ok(
      Object.hasOwn(history.datasets, series.id) && revisions.has(series.feed),
      'Unknown history source for ' + key,
    )
    assert.equal(rateKey(series), key, 'Invalid history key')
    assert.ok(
      Array.isArray(series.points) && series.points.length > 0,
      'Empty price history for ' + key,
    )
    const order = revisions.get(series.feed)
    if (series.inventory) {
      assert.ok(series.feed === 'adsux' && Array.isArray(series.inventory) && series.inventory.length,
        'Unexpected inventory history')
      let previous
      for (const item of series.inventory) {
        assert.ok(order.has(item.revision) && isoDate(item.checked) &&
          item.checked <= history.feeds.adsux.checked && Number.isSafeInteger(item.clicks) && item.clicks > 0 &&
          (!previous || (previous.checked <= item.checked && order.get(previous.revision) < order.get(item.revision))),
          'Invalid ADSUX inventory observation')
        previous = item
      }
    }
    let last
    for (const point of series.points) {
      assert.ok(
        isRecord(point) &&
          order.has(point.revision) &&
          isoDate(point.checked) &&
          point.checked <= history.feeds[series.feed].checked,
        'Invalid history observation for ' + key,
      )
      if (last) {
        assert.ok(
          point.checked >= last.checked && order.get(point.revision) > order.get(last.revision),
          'History observation out of order for ' + key,
        )
      }
      verifySource(point.source)
      if (point.reportUrl) {
        verifySource(point.reportUrl)
        assert.equal(new URL(point.reportUrl).origin, new URL(point.source).origin)
      }
      if (point.kind === 'removed') {
        assert.ok(
          active(last) &&
            point.value === undefined &&
            point.high === undefined &&
            point.stat === undefined,
          'Invalid removal for ' + key,
        )
      } else {
        const kind = !last ? 'listed' : active(last) ? 'changed' : 'relisted'
        assert.equal(point.kind, kind, 'Invalid history event for ' + key)
        const high = point.high === undefined ? point.value : point.high
        assert.ok(
          Number.isFinite(point.value) &&
            Number.isFinite(high) &&
            point.value >= 0 &&
            high >= point.value &&
            high <= (series.metric === 'Commission' ? 100 : 1e8) &&
            nonempty(point.stat),
          'Invalid historical price for ' + key,
        )
        if (kind === 'changed')
          assert.ok(!samePrice(last, point), 'Redundant price history for ' + key)
      }
      last = point
    }
    if (active(last)) live.set(series.feed, live.get(series.feed) + 1)
  }
  for (const [feed, count] of live)
    assert.equal(count, history.feeds[feed].rows, 'Incomplete history for ' + feed)
}

function observations(groups) {
  const rows = new Map()
  for (const { rows: entries, ...group } of groups) {
    for (const item of entries) {
      const row = { ...group, ...item }
      if (row.metric === 'Commission') delete row.currency
      const key = rateKey(row)
      assert.ok(!rows.has(key), 'Ambiguous offer key in price history: ' + key)
      rows.set(key, {
        label: select(row, dimensions),
        period: row.period,
        clicks: row.clicks,
        reviewRequired: item.reviewRequired,
        source: row.table ?? row.url,
        reportUrl: row.countryChecked || (row.reportAt && row.url !== row.table) ? row.url : undefined,
        price: select(row, ['value', 'high', 'stat']),
      })
    }
  }
  return rows
}

export function recordFeedChanges(history, feed, previous, next) {
  const current = Object.hasOwn(history.feeds, feed) ? history.feeds[feed] : undefined
  const checkpoint = previous.check
  const { checked, revision, repo, rows } = next.check
  verifyCheck(next.check)
  const after = observations(next.groups)
  assert.equal(after.size, rows, 'Incorrect history row count for ' + feed)
  const series = Object.entries(history.series).filter(([, entry]) => entry.feed === feed)
  if (checkpoint !== undefined) {
    verifyCheck(checkpoint)
    assert.ok(
      current &&
        current.checked === checkpoint.checked &&
        current.revision === checkpoint.revision &&
        current.repo === checkpoint.repo &&
        current.rows === checkpoint.rows,
      'History disagrees with source check for ' + feed,
    )
    const before = observations(previous.groups)
    const activeSeries = series.filter(([, entry]) => active(entry.points.at(-1)))
    assert.equal(
      activeSeries.length,
      before.size,
      'History disagrees with saved offers for ' + feed,
    )
    for (const [key, entry] of activeSeries) {
      const old = before.get(key)
      assert.ok(
        old && samePrice(entry.points.at(-1), old.price),
        'History disagrees with saved rate for ' + key,
      )
      if (entry.inventory) assert.equal(entry.inventory.at(-1).clicks, old.clicks, 'Inventory history mismatch')
      assert.deepEqual(
        select(entry, dimensions),
        old.label,
        'History disagrees with saved offer for ' + key,
      )
      // On the first run after the inventory upgrade, the last validated
      // source snapshot still provides a dated count for this offer.
      if (feed === 'adsux' && !entry.inventory && Number.isSafeInteger(old.clicks)) {
        entry.inventory = [{checked:checkpoint.checked, revision:checkpoint.revision, clicks:old.clicks}]
      }
    }
    assert.ok(
      repo === current.repo && checked >= current.checked,
      'Stale history checkpoint for ' + feed,
    )
    assert.ok(
      revision === current.revision || !current.revisions.includes(revision),
      'Stale source revision for ' + feed,
    )
  } else {
    assert.ok(!current && !series.length, 'Missing checkpoint for existing history in ' + feed)
  }

  for (const [key, entry] of series) {
    const last = entry.points.at(-1)
    if (active(last) && !after.has(key)) {
      assert.notEqual(
        revision,
        current.revision,
        'Rates changed without a new revision for ' + feed,
      )
      entry.points.push({
        kind: 'removed',
        checked,
        revision,
        source: next.check.url || `https://github.com/${repo}/tree/${revision}`,
      })
    }
  }
  for (const [key, offer] of after) {
    const prior = Object.hasOwn(history.series, key) ? history.series[key] : undefined
    if (prior) {
      assert.equal(prior.feed, feed, 'Offer key used by different feeds: ' + key)
      assert.deepEqual(
        select(prior, dimensions),
        offer.label,
        'Offer scope changed for history key ' + key,
      )
    }
    const entry = prior ?? { ...offer.label, feed, points: [] }
    const last = entry.points.at(-1)
    const kind = !last
      ? 'listed'
      : !active(last)
        ? 'relisted'
        : !samePrice(last, offer.price)
          ? 'changed'
          : null
    if (kind) {
      assert.ok(revision !== current?.revision, 'Rates changed without a new revision for ' + feed)
      entry.points.push({ kind, checked, revision, source: offer.source, period: offer.period, ...offer.price,
        ...(offer.reportUrl && { reportUrl: offer.reportUrl }) })
    }
    entry.period = offer.period
    // Inventory can cross the low-volume threshold without a price change.
    // Preserve distinct observations, never sum overlapping rolling windows.
    if (feed === 'adsux') {
      entry.inventory ??= []
      if (kind === 'relisted' || entry.inventory.at(-1)?.clicks !== offer.clicks)
        entry.inventory.push({ checked, revision, clicks: offer.clicks })
    }
    if (offer.reviewRequired) entry.reviewRequired = offer.reviewRequired
    else delete entry.reviewRequired
    history.series[key] = entry
  }
  for (const group of next.groups) history.datasets[group.id] = select(group, sourceFields)
  history.feeds[feed] = {
    ...next.check,
    revisions:
      revision === current?.revision
        ? current.revisions
        : [...(current?.revisions ?? []), revision],
  }
}
