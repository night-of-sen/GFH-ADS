import { parseSpots } from './ad-spots.mjs'
import { readFile, writeFile, rename, rm } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { buildAdapty } from './adapty.mjs'
import { parseAffiliates, source } from './affiliate-feed.mjs'
import { parseEthicalAds } from './ethicalads.mjs'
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
    path: 'data/2026',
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
    path: source.path,
    load: async (read, sha) => parseAffiliates(await read(source.path), sha),
  },
]

async function fetchPublic(url) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30000) })
  if (!response.ok) throw new Error('Source HTTP ' + response.status + ' for ' + url)
  const chunks = []
  let bytes = 0
  for await (const chunk of response.body) {
    bytes += chunk.length
    if (bytes > 8 * 1024 * 1024) throw new Error('Source too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}
async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch (err) {
    if (err.code === 'ENOENT') return fallback
    throw err
  }
}
export async function refresh({
  dir = 'rates',
  get = fetchPublic,
  day = new Date().toISOString().slice(0, 10),
  inputs = feeds,
} = {}) {
  const status = await readJson(dir + '/checks.json', {})
  const result = {}
  // Resolve every download to one immutable source revision before validating.
  // Nothing is staged for publication when an upstream cannot be verified.
  for (const input of inputs) {
    const latest = JSON.parse(
      await get(
        'https://api.github.com/repos/' +
          input.repo +
          '/commits?per_page=1&path=' +
          encodeURIComponent(input.path),
      ),
    )
    const sha = latest[0]?.sha
    assert.match(sha, /^[a-f0-9]{40}$/)
    const raw = (path) =>
      get('https://raw.githubusercontent.com/' + input.repo + '/' + sha + '/' + path)
    const groups = await input.load(raw, sha, day)
    const previous = await readJson(dir + '/' + input.file + '.json', [])
    checkRefresh(previous, groups)
    const count = groups.reduce((n, g) => n + g.rows.length, 0)
    status[input.file] = { checked: day, revision: sha, repo: input.repo, rows: count }
    result[input.file] = groups
    console.log(input.file, count, sha)
  }
  validateRates(Object.values(result).flat())
  const prepared = []
  try {
    for (const [name, value] of Object.entries({ ...result, checks: status })) {
      const file = dir + '/' + name + '.json'
      const temp = file + '.' + process.pid + '.tmp'
      prepared.push([temp, file])
      await writeFile(temp, JSON.stringify(value, null, 2) + '\n')
    }
    for (const [temp, file] of prepared) await rename(temp, file)
  } finally {
    await Promise.all(prepared.map(([temp]) => rm(temp, { force: true })))
  }
  return status
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await refresh()
