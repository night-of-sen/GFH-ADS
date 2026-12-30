import { parseSpots } from './ad-spots.mjs'
import { appendFile, mkdtemp, readFile, writeFile, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { buildAdapty } from './adapty.mjs'
import { parseAffiliates, source } from './affiliate-feed.mjs'
import { parseEthicalAds } from './ethicalads.mjs'
import { emptyHistory, recordFeedChanges, validateRateHistory } from './rate-history.mjs'
import { checkRefresh, validateRates } from './rate-validation.mjs'

import { createHash } from 'node:crypto'
import { originalGroups } from './original-rates.mjs'
import { marketFeeds, articleJson, parseLebesgue } from './market-feeds.mjs'
import { adsuxFeed } from './adsux.mjs'
import { buyerFeeds } from './buyer-feeds.mjs'
import { networkFeeds } from './network-feeds.mjs'
import { snapFeeds } from './snap-costs.mjs'
import { corroborate } from './lebesgue-references.mjs'
import { appMarketFeeds } from './app-market-feeds.mjs'
import { benchmarkFeeds } from './benchmark-feeds.mjs'
import { trafficFeeds } from './traffic-feeds.mjs'
import { quoteFeeds } from './quote-feeds.mjs'
import { openAffiliateFeed } from './openaffiliate.mjs'
import { amazonBrazilFeed } from './amazon-brazil.mjs'
import { yandexFeed } from './yandex-direct.mjs'
import { ezmobFeed } from './ezmob.mjs'
import { daoFeeds } from './dao-country.mjs'
import { googleCountryFeeds } from './google-country.mjs'
import { metaCountryFeeds } from './meta-country.mjs'
import { tiktokCountryFeeds } from './tiktok-country.mjs'
import { marketReportFeed } from './adkit-markets.mjs'
import { provisionalFeed } from './adkit-current.mjs'
import { socialEvidenceFeeds } from './social-evidence.mjs'
import { metaSurveyFeed } from './meta-survey.mjs'
import { tiktokEvidenceFeeds } from './tiktok-evidence.mjs'
import { linkedinMoreFeeds } from './linkedin-more.mjs'
import { tiktokMoreFeeds } from './tiktok-more.mjs'
import { networkCoverage, coverageSummary, referenceOnlyCpc } from '../src/volume.js'
import { inventoryFeeds, watchedMarkets } from '../src/cpcWatch.js'
import { priceType } from '../src/rateDisplay.js'

const additional = [
  ...marketFeeds, yandexFeed, ezmobFeed, ...appMarketFeeds, ...benchmarkFeeds,
  ...trafficFeeds, ...quoteFeeds, amazonBrazilFeed, openAffiliateFeed,
  adsuxFeed, ...buyerFeeds, ...networkFeeds, ...snapFeeds,
  ...daoFeeds, ...googleCountryFeeds, ...metaCountryFeeds, ...tiktokCountryFeeds,
  provisionalFeed(), marketReportFeed,
  ...socialEvidenceFeeds, ...tiktokEvidenceFeeds, metaSurveyFeed,
  ...linkedinMoreFeeds, ...tiktokMoreFeeds,
]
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
  ...additional.map(feed => ({ ...feed, collected: true })),
]

async function fetchPublic(url, binary = false) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await download(url, binary)
    } catch (err) {
      if (attempt >= 2 || /Source HTTP 4(?!29)|too large/.test(err.message)) throw err
      await new Promise(resolve => setTimeout(resolve, 1200 * (attempt + 1)))
    }
  }
}

async function download(url, binary) {
  const headers = { 'User-Agent': 'GlobalFactHubAds/1.0 (+https://ads.globalfacthub.com/tools/rates/)' }
  if (new URL(url).origin === 'https://api.github.com' && process.env.RATES_GITHUB_TOKEN)
    headers.Authorization = 'Bearer ' + process.env.RATES_GITHUB_TOKEN
  const response = await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(binary ? 90000 : 30000) })
  if (!response.ok) throw new Error('Source HTTP ' + response.status + ' for ' + url)
  if (!response.body) throw new Error('Empty source response for ' + url)
  const chunks = []
  let bytes = 0
  for await (const chunk of response.body) {
    bytes += chunk.length
    if (bytes > (binary ? 48 : 8) * 1024 * 1024) throw new Error('Source too large')
    chunks.push(chunk)
  }
  if (!bytes) throw new Error('Empty source response for ' + url)
  if (binary) return Buffer.concat(chunks)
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
    for (const { name, value, previous, studyFile } of updates) {
      const file = studyFile ? join(dir, '..', 'benchmarks.json') : join(dir, name + '.json')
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

async function collect(input, get, day, previous, other, checkpoint, gaps) {
  if (input.url) {
    let groups, via, tableDigest
    try {
      const data = await get(input.reportUrl ?? input.url, Boolean(input.binary))
      groups = await input.load(async () => data, null, day, previous, gaps)
      if (input.reconcile) await input.reconcile(groups,previous,checkpoint,day,get)
      if (inventoryFeeds.includes(input.file)) {
        const bodies = [...data.matchAll(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/gi)]
        assert.equal(bodies.length,1,'Expected one inventory table')
        tableDigest = createHash('sha256').update(bodies[0][1].replace(/<[^>]*>/g,' ')
          .replace(/\s+/g,' ').trim()).digest('hex')
      }
    } catch (err) {
      if (input.file !== 'lebesgue') throw err
      // Use the public alternate representation linked by the publisher.
      groups = parseLebesgue(await get(articleJson), previous, true)
      via = articleJson
    }
    for (const g of groups) {
      g.table ??= input.url
      assert.equal(g.table.split('#')[0], input.url, 'Unexpected publisher table')
    }
    // Hash the parsed, publishable evidence, without tracking markup or other volatile HTML.
    // Chain a new observation to the last digest so a return to an old price is distinguishable.
    const unchanged = checkpoint && JSON.stringify(groups) === JSON.stringify(previous)
    const parent = unchanged ? checkpoint.parent : checkpoint?.revision ?? ''
    const revision = createHash('sha256').update(JSON.stringify([parent, groups])).digest('hex')
    return { groups, identity: { repo:input.url, url:input.url, parent, revision,
      ...(via && {via}), ...(tableDigest && {tableDigest}) } }
  }
  const {raw, sha} = await resolveGit(input, get)
  const groups = await input.load(raw, sha, day, previous, other, get)
  if (input.file === 'openaffiliate') for (const group of groups) group.category = 'Affiliates'
  return { groups, identity: { repo: input.repo, revision: sha } }
}

async function resolveGit(input, get) {
  const query = new URLSearchParams({ per_page: '1' })
  if (input.branch) query.set('sha', input.branch)
  if (input.path) query.set('path', input.path)
  const latest = JSON.parse(await get('https://api.github.com/repos/' + input.repo + '/commits?' + query))
  const sha = Array.isArray(latest) ? latest[0]?.sha : undefined
  assert.ok(typeof sha === 'string' && /^[a-f0-9]{40}$/.test(sha), 'Missing source revision for ' + input.repo)
  const raw = path => get('https://raw.githubusercontent.com/' + input.repo + '/' + sha + '/' + path)
  raw.archive = () => get('https://codeload.github.com/' + input.repo + '/zip/' + sha, true)
  return { raw, sha }
}

export function syncStudies(studies, groups) {
  for (const group of groups.filter(g => g.benchmark)) {
    const study = studies.find(s => s.id === group.id)
    assert.ok(study, 'Missing study ' + group.id)
    for (const {industry, metric, value} of group.rows) {
      const row = study.rows.find(r => r.industry === industry)
      const key = metric.toLowerCase()
      assert.ok(row && row[key] > 0 && ['cpc', 'cpm', 'cpa', 'cpl'].includes(key), 'Missing metric in ' + group.id)
      row[key] = value
    }
    if (study.snapshot) {
      study.snapshot = group.table
      if (group.extra) {
        if (study.series === 'search') study.check = group.extra
        else study.table = group.extra
      }
    } else study.table = group.table
  }
}

async function checkReferences(groups, get, day) {
  const references = await corroborate(groups, f => resolveGit(f, get), get)
  const { matched, conflicts } = references
  console.log('Lebesgue secondary references confirmed ' + Object.keys(matched).length + ' of ' + countRows(groups) + ' saved rates.')
  if (conflicts.length) console.warn('::warning::Review discrepancies in ' + conflicts.join(', '))
  if (Object.keys(matched).length < countRows(groups)) console.warn('::warning::Incomplete secondary coverage for Lebesgue')
  return { ...references, checked:day }
}

function evidenceRows(data, status) {
  return Object.entries(data).flatMap(([feed,groups]) => groups.flatMap(
    ({rows,...group}) => rows.map(row => ({...group,...row,feed,priceType:priceType(feed,group.category),
      checked:status[feed]?.checked, lastFailure:status[feed]?.lastFailure}))))
}

export function pendingMarkets(data, status) {
  const coverage = networkCoverage(evidenceRows(data,status))
  return [...coverage].filter(([,item]) => referenceOnlyCpc(item) ||
    (!item.CPC.length && !item.platforms.some(r => r.metric === 'CPC'))).map(([code]) => code)
}

export async function refresh({
  dir = 'rates',
  get = fetchPublic,
  day = new Date().toISOString().slice(0, 10),
  inputs = feeds,
  keepLastGood = false,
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
    assert.ok(!['collected','benchmarks'].includes(name), 'Reserved rate feed name')
    assert.notEqual(name, 'history', 'Reserved rate feed name')
  }
  const checks = await readSnapshot(join(dir, 'checks.json'), {})
  const status = checks.value
  assert.ok(status && typeof status === 'object' && !Array.isArray(status), 'Invalid source checks')
  const tracked = new Set(
    inputs
      .filter((input) => feeds.some((feed) => feed.file === input.file && feed.repo === input.repo && feed.url === input.url))
      .map((input) => input.file),
  )
  const history = tracked.size
    ? await readSnapshot(join(dir, 'history.json'), emptyHistory())
    : null
  if (history) validateRateHistory(history.value)
  const updates = []
  const collected = inputs.some(f => f.collected) ? await readSnapshot(join(dir, 'collected.json'), {}) : null
  const combined = []
  let successes = 0
  for (const input of inputs) {
    const checkpoint = Object.hasOwn(status, input.file) ? status[input.file] : undefined
    const previous = input.collected
      ? {value: checkpoint ? collected.value[input.file] : originalGroups.filter(g =>
        input.ids?.includes(g.id) || (input.file === 'openaffiliate' && g.id.startsWith('openaffiliate-')))}
      : await readSnapshot(join(dir, input.file + '.json'), [])
    if (checkpoint !== undefined) {
      if (input.url) {
        const digest = createHash('sha256').update(JSON.stringify([checkpoint.parent, previous.value])).digest('hex')
        assert.equal(digest, checkpoint.revision, 'Edited publisher snapshot for ' + input.file)
      }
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
    let groups, identity
    try {
      const other = updates.find(u => u.name === 'affiliate-feed')?.value
      const gaps = input.file === 'adkit-mtd' ? pendingMarkets(collected.value,status) : undefined
      const result = await collect(input, get, day, previous.value, other, checkpoint, gaps)
      groups = result.groups
      identity = result.identity
      // The registry parser keeps missing programs for review. Only the
      // confirmed Mindstamp closure intentionally retires a whole dataset.
      const comparison = input.file === 'openaffiliate' && !groups.some(g => g.id === 'openaffiliate-mindstamp')
        ? previous.value.filter(g => g.id !== 'openaffiliate-mindstamp') : previous.value
      checkRefresh(comparison, groups)
    } catch (error) {
      if (!keepLastGood || !checkpoint) throw error
      checkpoint.lastFailure = day
      if (input.file === 'lebesgue') {
        checkpoint.references = await checkReferences(previous.value, get, day)
      }
      if (tracked.has(input.file)) Object.assign(history.value.feeds[input.file], checkpoint)
      console.warn('::warning::' + input.file + ' retained data from ' + checkpoint.checked + '. ' +
        String(error.message).split(/[\n\r]/)[0].slice(0, 180).replaceAll('%', '%25'))
      combined.push(...previous.value)
      if (!input.collected) updates.push({ name: input.file, value: previous.value, previous: previous.text })
      continue
    }
    successes++
    combined.push(...groups)
    const next = { checked: day, ...identity, rows: countRows(groups) }
    if (input.file === 'lebesgue') next.references = await checkReferences(groups, get, day)
    const pending = groups.flatMap(g => g.rows.filter(r => g.reviewRequired || r.reviewRequired))
    if (pending.length) console.warn('::warning::' + input.file + ' requires review for ' + pending.length + ' rows')
    if (tracked.has(input.file)) {
      recordFeedChanges(
        history.value,
        input.file,
        { check: checkpoint, groups: previous.value },
        { check: next, groups },
      )
    }
    status[input.file] = next
    if (input.collected) collected.value[input.file] = groups
    else updates.push({ name: input.file, value: groups, previous: previous.text })
  }
  assert.ok(successes, 'All public feeds failed')
  validateRates(combined)
  if (collected) updates.push({name:'collected', value:collected.value, previous:collected.text})
  if (combined.some(g => g.benchmark) && inputs.some(f => benchmarkFeeds.some(b => b.file === f.file))) {
    const studies = await readSnapshot(join(dir, '..', 'benchmarks.json'))
    syncStudies(studies.value, combined)
    if (JSON.stringify(studies.value) !== JSON.stringify(JSON.parse(studies.text)))
      updates.push({name:'benchmarks', studyFile:true, value:studies.value, previous:studies.text})
  }
  if (history) {
    validateRateHistory(history.value)
    updates.push({ name: 'history', value: history.value, previous: history.text })
  }
  await saveBatch(dir, [...updates, { name: 'checks', value: status, previous: checks.text }])
  for (const name of names) console.log(name, status[name].rows, status[name].revision)
  return status
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const daily = process.argv.includes('--inventory')
  const inputs = daily ? feeds.filter(f => inventoryFeeds.includes(f.file)) : feeds
  const status = await refresh({inputs, keepLastGood: process.argv.includes('--keep-last-good')})
  if (process.env.GITHUB_STEP_SUMMARY) {
    const data = JSON.parse(await readFile('rates/collected.json', 'utf8'))
    const observations = evidenceRows(data,status)
    const coverage = networkCoverage(observations)
    const small = coverageSummary(coverage)
    const monthly = observations.filter(r => r.feed === 'adkit-markets' && !r.archived &&
      !r.lastFailure && r.countryChecked === status['adkit-markets'].checked)
    const summary = [
      daily ? '## Daily inventory check · other reports retain their own dates' : '## Weekly inventory and country checks',
      '',
      'ADSUX markets below 30 listed clicks: ' + small.total + '. Other sources with CPC: ' +
        small.cpc + '. CPM only: ' + small.onlyCpm + '. No alternative: ' + small.missing + '.',
      'Counts include early and provisional medians. No other network contributes clicks to ADSUX.',
      '',
      ...[...new Set([...watchedMarkets, ...pendingMarkets(data,status)])].map(code => {
        const c = coverage.get(code)
        if (!c) {
          const inventory = observations.find(r => r.feed === 'adsux' && r.market === code)
          return '- ' + code + ' · ' + (inventory ? inventory.clicks + ' listed ADSUX clicks.' : 'No ADSUX row.')
        }
        const prices = [...c.CPC,...c.platforms.filter(r => r.metric === 'CPC')]
        const lines = prices.map(r => r.channel + ' USD ' + r.value + ' (' + r.period +
          (r.accountSample ? ', ' + r.accountSample + ' advertisers' : ', click count unavailable') + ')')
        return '- ' + code + ' · ' + c.row.clicks + ' listed clicks. ' +
          (lines.length ? 'Separate CPC: ' + lines.join(', ') : 'No separate current CPC verified.') +
          c.prior.map(r => ' Archive only: ' + r.channel + ' ' + r.period + ', ' + r.accountSample + ' advertisers.').join('')
      }),
      '',
      ...['Google Ads', 'Meta Ads', 'TikTok Ads', 'LinkedIn Ads'].map(name => {
        const list = monthly.filter(r => r.channel === name)
        const provisional = observations.filter(r => r.feed === 'adkit-mtd' && r.channel === name &&
          !r.archived && !r.lastFailure)
        return '- ' + name + ' · AdKit monthly data verified for ' + new Set(list.map(r => r.market)).size +
          ' markets (' + list.filter(r => r.early).length + ' early observations). Month to date: ' +
          new Set(provisional.map(r => r.market)).size + ' provisional markets.'
      }),
      '',
      '## Source checks',
      '',
      '| Feed | Prices | Evidence only | Needs review | Last success | Failed attempt | Revision |',
      '| --- | ---: | ---: | ---: | --- | --- | --- |',
    ]
    for (const {file} of inputs) {
      const {rows, checked, lastFailure, revision} = status[file]
      const groups = data[file] ?? []
      const evidence = groups.reduce((sum,g) => sum + g.rows.filter(r =>
        (r.verification ?? g.verification) === 'evidence').length, 0)
      const review = groups.flatMap(g => g.rows.filter(r => g.reviewRequired || r.reviewRequired)).length
      summary.push('| ' + [file, rows, evidence, review, checked, lastFailure || '—', revision.slice(0,12)].join(' | ') + ' |')
    }
    await appendFile(process.env.GITHUB_STEP_SUMMARY, summary.join('\n') + '\n')
  }
}
