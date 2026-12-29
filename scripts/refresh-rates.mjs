import { parseSpots } from './ad-spots.mjs'
import { mkdtemp, readFile, writeFile, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { buildAdapty } from './adapty.mjs'
import { parseAffiliates, source } from './affiliate-feed.mjs'
import { parseEthicalAds } from './ethicalads.mjs'
import { emptyHistory, recordFeedChanges, validateRateHistory } from './rate-history.mjs'
import { checkRefresh, validateRates } from './rate-validation.mjs'

export const feeds = [
  {
    file: 'spots',
    repo: 'atharvtathe/awesome-ad-spots',
    path: 'README.md',
    load: async (read, sha) => parseSpots(await read('README.md'), sha),
  },
  {
    file: 'ethicalads',
    repo: 'readthedocs/ethicalads.io',
    path: 'pelicanconf.py',
    load: async (read, sha, date) => parseEthicalAds(await read('pelicanconf.py'), sha, date),
  },
  {
    file: 'adapty',
    repo: 'adaptyteam/apple-ads-benchmarks',
    // Resolve the branch tip because the license is outside the data directory.
    load: async (read, sha) => {
      const [csv, taxonomy, manifest, license] = await Promise.all(
        [
          'data/2026/acquisition.csv',
          'data/2026/taxonomy.csv',
          'data/2026/manifest.json',
          'LICENSE',
        ].map(read),
      )
      return [buildAdapty({ csv, taxonomy, manifest: JSON.parse(manifest), sha, license })]
    },
  },
  {
    file: 'affiliate-feed',
    repo: source.repo,
    branch: source.branch,
    path: source.path,
    load: async (read, sha) => parseAffiliates(await read(source.path), sha),
  },
]

async function fetchPublic(url) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30000) })
  if (!response.ok) throw new Error('Source HTTP ' + response.status + ' for ' + url)
  if (!response.body) throw new Error('Empty source response for ' + url)
  const chunks = []
  let bytes = 0
  for await (const chunk of response.body) {
    bytes += chunk.length
    if (bytes > 8 * 1024 * 1024) throw new Error('Source too large')
    chunks.push(chunk)
  }
  if (!bytes) throw new Error('Empty source response for ' + url)
  return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))
}

const countRows = (groups) => groups.reduce((count, group) => count + group.rows.length, 0)
async function readSnapshot(file, fallback) {
  try {
    const text = await readFile(file, 'utf8')
    return { text, value: JSON.parse(text) }
  } catch (err) {
    if (err.code === 'ENOENT') return { text: null, value: fallback }
    throw err
  }
}

async function saveBatch(dir, updates) {
  const stage = await mkdtemp(join(dir, '.refresh-'))
  const files = []
  const published = []
  let keepBackups = false
  try {
    for (const { name, value, previous } of updates) {
      const file = join(dir, name + '.json')
      const temp = join(stage, name + '.new')
      const backup = previous === null ? null : join(stage, name + '.previous')
      await writeFile(temp, JSON.stringify(value, null, 2) + '\n')
      if (backup) await writeFile(backup, previous)
      files.push({ file, temp, backup })
    }
    for (const entry of files) {
      await rename(entry.temp, entry.file)
      published.push(entry)
    }
  } catch (error) {
    const rollbackErrors = []
    for (const { file, backup } of published.reverse()) {
      try {
        if (backup) await rename(backup, file)
        else await rm(file, { force: true })
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError)
      }
    }
    if (rollbackErrors.length) {
      keepBackups = true
      throw new AggregateError(
        [error, ...rollbackErrors],
        'Refresh rollback failed. Backups: ' + stage,
      )
    }
    throw error
  } finally {
    if (!keepBackups) await rm(stage, { recursive: true, force: true })
  }
}

export async function refresh({
  dir = 'rates',
  get = fetchPublic,
  day = new Date().toISOString().slice(0, 10),
  inputs = feeds,
} = {}) {
  assert.ok(Array.isArray(inputs) && inputs.length, 'No rate feeds configured')
  assert.match(day, /^\d{4}-\d{2}-\d{2}$/)
  assert.ok(
    !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day,
    'Invalid check date',
  )
  const names = inputs.map(({ file }) => file)
  assert.equal(names.length, new Set(names).size, 'Repeated rate feed')
  for (const name of names) {
    assert.match(name, /^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    assert.notEqual(name, 'checks', 'Reserved rate feed name')
    assert.notEqual(name, 'history', 'Reserved rate feed name')
  }
  const checks = await readSnapshot(join(dir, 'checks.json'), {})
  const status = checks.value
  assert.ok(status && typeof status === 'object' && !Array.isArray(status), 'Invalid source checks')
  const tracked = new Set(
    inputs
      .filter((input) => feeds.some((feed) => feed.file === input.file && feed.repo === input.repo))
      .map((input) => input.file),
  )
  const history = tracked.size
    ? await readSnapshot(join(dir, 'history.json'), emptyHistory())
    : null
  if (history) validateRateHistory(history.value)
  const updates = []
  // Resolve every download to one immutable source revision before validating.
  // Nothing is staged for publication when an upstream cannot be verified.
  for (const input of inputs) {
    const previous = await readSnapshot(join(dir, input.file + '.json'), [])
    const checkpoint = Object.hasOwn(status, input.file) ? status[input.file] : undefined
    if (checkpoint !== undefined) {
      assert.ok(
        Number.isSafeInteger(checkpoint?.rows) && checkpoint.rows > 0,
        'Invalid source check for ' + input.file,
      )
      validateRates(previous.value)
      assert.equal(
        countRows(previous.value),
        checkpoint.rows,
        'Previous row count differs from source check for ' + input.file,
      )
    }
    if (tracked.has(input.file)) {
      assert.equal(
        Object.hasOwn(history.value.feeds, input.file),
        checkpoint !== undefined,
        'History checkpoint missing or unexpected for ' + input.file,
      )
    }
    const query = new URLSearchParams({ per_page: '1' })
    if (input.branch) query.set('sha', input.branch)
    if (input.path) query.set('path', input.path)
    const latest = JSON.parse(
      await get('https://api.github.com/repos/' + input.repo + '/commits?' + query),
    )
    const sha = Array.isArray(latest) ? latest[0]?.sha : undefined
    assert.ok(
      typeof sha === 'string' && /^[a-f0-9]{40}$/.test(sha),
      'Missing source revision for ' + input.repo,
    )
    const raw = (path) =>
      get('https://raw.githubusercontent.com/' + input.repo + '/' + sha + '/' + path)
    const groups = await input.load(raw, sha, day)
    checkRefresh(previous.value, groups)
    const count = countRows(groups)
    const next = { checked: day, revision: sha, repo: input.repo, rows: count }
    if (tracked.has(input.file)) {
      recordFeedChanges(
        history.value,
        input.file,
        { check: checkpoint, groups: previous.value },
        { check: next, groups },
      )
    }
    status[input.file] = next
    updates.push({ name: input.file, value: groups, previous: previous.text })
  }
  validateRates(updates.flatMap(({ value }) => value))
  if (history) {
    validateRateHistory(history.value)
    updates.push({ name: 'history', value: history.value, previous: history.text })
  }
  await saveBatch(dir, [...updates, { name: 'checks', value: status, previous: checks.text }])
  for (const name of names) console.log(name, status[name].rows, status[name].revision)
  return status
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await refresh()
