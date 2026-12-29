import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { feeds, refresh } from '../scripts/refresh-rates.mjs'
import { validateRateHistory } from '../scripts/rate-history.mjs'
import { rates } from '../src/rates.js'

const a = 'a'.repeat(40)
const b = 'b'.repeat(40)
const c = 'c'.repeat(40)
const d = 'd'.repeat(40)
const e = 'e'.repeat(40)

const saved = (dir, name) => readFile(join(dir, name + '.json'), 'utf8')
const historyAt = async (dir) => JSON.parse(await saved(dir, 'history'))

function card(revision, { value = 10, high = 15, removed = false } = {}) {
  const rows = Array.from({ length: 10 }, (_, index) => ({
    market: 'US',
    industry: 'Stable category ' + index,
    metric: 'CPM',
    value: 5,
  }))
  if (!removed) rows.push({ market: 'GB', industry: 'Books', metric: 'CPM', value, high })
  return [
    {
      id: 'publisher-card',
      publisher: 'Publisher',
      channel: 'Publisher',
      format: 'Display ads',
      period: '2026',
      stat: 'Listed rate',
      notes: 'Published rate.',
      url: 'https://example.com/rates',
      table: 'https://github.com/example/rates/blob/' + revision + '/prices.csv',
      currency: 'GBP',
      credit: 'Publisher rate card',
      license: 'CC BY 4.0',
      rows,
    },
  ]
}

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'gfh-history-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const input = feeds.find((feed) => feed.file === 'spots')
  const run = (sha, day, price, beforeDownload) =>
    refresh({
      dir,
      day,
      get: async () => {
        if (beforeDownload) await beforeDownload()
        return JSON.stringify([{ sha }])
      },
      inputs: [{ ...input, load: async () => card(sha, price) }],
    })
  return { dir, run }
}

const offerKey = 'publisher-card-gb-books-cpm-display-ads-gbp'

test('shipped history contains only checked feed observations keyed to the published offers', async () => {
  const history = await historyAt('rates')
  validateRateHistory(history)
  const checks = JSON.parse(await saved('rates', 'checks'))
  const current = rates.filter((row) => row.feed)
  assert.deepEqual(Object.keys(history.feeds).sort(), feeds.map((feed) => feed.file).sort())
  assert.equal(
    Object.values(history.series).filter((series) => series.points.at(-1).kind !== 'removed')
      .length,
    current.length,
  )
  for (const row of current) {
    const series = history.series[row.key]
    const last = series.points.at(-1)
    assert.equal(series.feed, row.feed)
    assert.equal(series.period, row.period)
    assert.ok(history.datasets[series.id].publisher)
    assert.equal(history.feeds[row.feed].checked, checks[row.feed].checked)
    assert.equal(history.feeds[row.feed].revision, checks[row.feed].revision)
    assert.ok(last.checked <= checks[row.feed].checked)
    assert.equal(last.value, row.value)
    assert.equal(last.high, row.high)
    if (checks[row.feed].url) {
      assert.equal(last.source.split('#')[0], checks[row.feed].url)
      assert.match(last.revision, /^[a-f0-9]{64}$/)
    } else assert.ok(last.source.includes(last.revision), row.key)
  }
})

test('records price changes, disappearances and relistings without appending unchanged checks', async (t) => {
  const { dir, run } = await fixture(t)
  await run(a, '2026-12-01')
  await run(b, '2026-12-02')
  await run(b, '2026-12-03')
  const unchanged = await historyAt(dir)
  assert.equal(unchanged.series[offerKey].points.length, 1)
  assert.equal(unchanged.feeds.spots.checked, '2026-12-03')
  assert.deepEqual(unchanged.feeds.spots.revisions, [a, b])
  await run(c, '2026-12-04', { high: 18 })
  await run(d, '2026-12-04', { removed: true })
  const removed = await historyAt(dir)
  assert.equal(removed.series[offerKey].period, '2026')
  assert.equal(removed.series[offerKey].industry, 'Books')
  assert.equal(removed.series[offerKey].currency, 'GBP')
  assert.equal(removed.datasets['publisher-card'].credit, 'Publisher rate card')
  assert.deepEqual(removed.series[offerKey].points.at(-1), {
    kind: 'removed',
    checked: '2026-12-04',
    revision: d,
    source: 'https://github.com/atharvtathe/awesome-ad-spots/tree/' + d,
  })
  await run(e, '2026-12-05', { value: 12, high: 18 })
  const restored = await historyAt(dir)
  const points = restored.series[offerKey].points
  assert.deepEqual(
    points.map(({ kind, value, high }) => [kind, value, high]),
    [
      ['listed', 10, 15],
      ['changed', 10, 18],
      ['removed', undefined, undefined],
      ['relisted', 12, 18],
    ],
  )
  assert.deepEqual(
    points.map(({ revision }) => revision),
    [a, c, d, e],
  )
  assert.equal(
    restored.series['publisher-card-us-stable-category-0-cpm-display-ads-gbp'].points.length,
    1,
  )
})

test('rejects an old revision even if it previously left prices unchanged, plus older check dates', async (t) => {
  const { dir, run } = await fixture(t)
  await run(a, '2026-12-01')
  await run(b, '2026-12-02')
  await run(c, '2026-12-03', { value: 12 })
  const prior = await saved(dir, 'history')
  await assert.rejects(run(b, '2026-12-04'), /Stale source revision/)
  await assert.rejects(run(d, '2026-12-01'), /Stale history checkpoint/)
  await assert.rejects(run(c, '2026-12-04', { value: 13 }), /Rates changed without a new revision/)
  assert.equal(await saved(dir, 'history'), prior)
})

test('rejects a malformed history file and a current price that disagrees with its history', async (t) => {
  const { dir, run } = await fixture(t)
  await run(a, '2026-12-01')
  const original = await historyAt(dir)
  original.series[offerKey].points[0].high = null
  await writeFile(join(dir, 'history.json'), JSON.stringify(original))
  await assert.rejects(run(b, '2026-12-02'), /Invalid historical price/)
  original.series[offerKey].points[0].high = 16
  const disagrees = JSON.stringify(original)
  await writeFile(join(dir, 'history.json'), disagrees)
  await assert.rejects(run(b, '2026-12-02'), /History disagrees with saved rate/)
  assert.equal(await saved(dir, 'history'), disagrees)
})

test('restores the earlier history and rate files when publication fails', async (t) => {
  const { dir, run } = await fixture(t)
  await run(a, '2026-12-01')
  const previous = await saved(dir, 'history')
  const prices = await saved(dir, 'spots')
  const checks = await saved(dir, 'checks')
  await assert.rejects(
    run(b, '2026-12-02', { value: 12 }, async () => {
      await rename(join(dir, 'checks.json'), join(dir, 'checks-preserved.json'))
      await mkdir(join(dir, 'checks.json'))
    }),
  )
  assert.equal(await saved(dir, 'history'), previous)
  assert.equal(await saved(dir, 'spots'), prices)
  assert.equal(await saved(dir, 'checks-preserved'), checks)
})

test('an unrelated feed refresh creates no history file', async (t) => {
  const { dir } = await fixture(t)
  await refresh({
    dir,
    day: '2026-12-01',
    get: async () => JSON.stringify([{ sha: a }]),
    inputs: [{ repo: 'example/rates', file: 'test-feed', load: async () => card(a) }],
  })
  await assert.rejects(saved(dir, 'history'), { code: 'ENOENT' })
})
