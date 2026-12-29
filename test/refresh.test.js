import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { feeds, refresh } from '../scripts/refresh-rates.mjs'
import { checkRefresh, validateRates } from '../scripts/rate-validation.mjs'

const revision = 'a'.repeat(40)
const getRevision = async () => JSON.stringify([{ sha: revision }])
const day = '2026-12-29'

function group(id = 'source-rates', rows = [{}]) {
  return {
    id,
    channel: 'Publisher',
    publisher: 'Publisher',
    period: '2026',
    format: 'Display ads',
    stat: 'Listed rate',
    notes: 'Prices in the published rate card.',
    url: 'https://example.com/rates',
    currency: 'USD',
    rows: rows.map((row) => ({ market: 'US', industry: 'Books', metric: 'CPM', value: 5, ...row })),
  }
}

function feed(file, load) {
  return { file, repo: 'example/rates', path: 'prices.csv', load }
}

async function tempDir(t) {
  const dir = await mkdtemp(join(tmpdir(), 'gfh-refresh-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

test('checks both price bounds and currency even when the previous lower bound is zero', () => {
  const original = [group('range', [{ value: 0, high: 10 }])]
  assert.doesNotThrow(() => checkRefresh(original, structuredClone(original)))
  assert.throws(
    () => checkRefresh(original, [group('range', [{ value: 0, high: 90 }])]),
    /Large change/,
  )
  assert.throws(
    () => checkRefresh(original, [group('range', [{ value: 0, high: 10, currency: 'EUR' }])]),
    /Currency changed/,
  )
  assert.throws(
    () => checkRefresh(original, [group('range', [{ value: 1, high: 10 }])]),
    /Large change/,
  )
  assert.throws(() => validateRates([group('range', [{ high: null }])]), /Invalid rate/)
  assert.throws(() => validateRates([group('range', [{ high: 2 }])]), /Invalid rate/)
  assert.throws(() => validateRates([group('range', [{ currency: 'ZZZ' }])]), /Invalid currency/)
})

test('blocks replacement of a dataset or its rows even if total row count stays the same', () => {
  const original = [group('old-card'), group('kept-card')]
  const swapped = [group('new-card'), group('kept-card')]
  assert.throws(() => checkRefresh(original, swapped), /Dataset disappeared: old-card/)
  const oldRows = [group('card', [{}, { industry: 'Electronics' }])]
  const swappedRows = [group('card', [{}, { industry: 'Apparel' }])]
  assert.throws(() => checkRefresh(oldRows, swappedRows), /rows disappeared/)
  assert.throws(() => checkRefresh([], [group('card', [{}, {}])]), /Ambiguous rate rows/)
  assert.doesNotThrow(() =>
    checkRefresh(oldRows, [group('card', [{ industry: 'Electronics' }, {}])]),
  )
})

test('rejects malformed checks, empty feed configuration and invalid source revisions before saving', async (t) => {
  const dir = await tempDir(t)
  const input = feed('publisher', async () => [group()])
  const options = { dir, inputs: [input], get: getRevision, day }
  await assert.rejects(refresh({ ...options, inputs: [] }), /No rate feeds configured/)
  await assert.rejects(refresh({ ...options, inputs: [input, input] }), /Repeated rate feed/)
  await assert.rejects(refresh({ ...options, day: '2026-02-31' }), /Invalid check date/)
  await assert.rejects(refresh({ ...options, get: async () => '[]' }), /Missing source revision/)
  await assert.rejects(refresh({ ...options, get: async () => '{' }), SyntaxError)
  await assert.rejects(
    refresh({ ...options, inputs: [feed('publisher', async () => [])] }),
    /Empty dataset/,
  )
  assert.deepEqual(await readdir(dir), [])
  await writeFile(join(dir, 'checks.json'), '[]\n')
  await assert.rejects(refresh(options), /Invalid source checks/)
  assert.equal(await readFile(join(dir, 'checks.json'), 'utf8'), '[]\n')
  assert.deepEqual(await readdir(dir), ['checks.json'])
})

test('rolls back published files if the checks file cannot be installed', async (t) => {
  const dir = await tempDir(t)
  const oldText = JSON.stringify([group('existing')]) + '\n\n'
  await writeFile(join(dir, 'existing.json'), oldText)
  const existing = feed('existing', async () => [group('existing', [{ value: 10 }])])
  const incoming = feed('incoming', async () => {
    // The status path becomes unavailable after the batch has read its previous state.
    await mkdir(join(dir, 'checks.json'))
    return [group('incoming')]
  })
  await assert.rejects(refresh({ dir, get: getRevision, day, inputs: [existing, incoming] }))
  assert.equal(await readFile(join(dir, 'existing.json'), 'utf8'), oldText)
  assert.deepEqual((await readdir(dir)).sort(), ['checks.json', 'existing.json'])
})

test('a missing or incomplete checked snapshot cannot pass as a first import', async (t) => {
  const dir = await tempDir(t)
  const checks = JSON.stringify({ publisher: { rows: 2 } }) + '\n'
  await writeFile(join(dir, 'checks.json'), checks)
  const options = {
    dir,
    day,
    inputs: [feed('publisher', async () => [group()])],
    get: async () => assert.fail('Check the local snapshot before contacting the upstream'),
  }
  await assert.rejects(refresh(options), /Empty dataset/)
  await writeFile(join(dir, 'publisher.json'), JSON.stringify([group()]))
  await assert.rejects(refresh(options), /Previous row count differs/)
  assert.equal(await readFile(join(dir, 'checks.json'), 'utf8'), checks)
  assert.deepEqual((await readdir(dir)).sort(), ['checks.json', 'publisher.json'])
})

test('pins multi-file sources to the branch revision and file feeds to their configured path', async (t) => {
  const dir = await tempDir(t)
  const urls = []
  const inputs = ['adapty', 'affiliate-feed'].map((file) => ({
    ...feeds.find((source) => source.file === file),
    load: async (read) => {
      await read('LICENSE')
      return [group(file)]
    },
  }))
  await refresh({
    dir,
    day,
    inputs,
    get: async (url) => {
      urls.push(new URL(url))
      return getRevision()
    },
  })
  assert.equal(urls[0].searchParams.has('path'), false)
  assert.match(urls[1].pathname, new RegExp('/' + revision + '/LICENSE$'))
  assert.equal(urls[2].searchParams.get('sha'), 'main')
  assert.equal(urls[2].searchParams.get('path'), 'tools.csv')
  assert.match(urls[3].pathname, new RegExp('/' + revision + '/LICENSE$'))
})
