import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { parseRemoby, parseLebesgue, parseAdflex } from '../scripts/market-feeds.mjs'
import { feeds, refresh, syncStudies } from '../scripts/refresh-rates.mjs'
import { originalGroups } from '../scripts/original-rates.mjs'
import { corroborate } from '../scripts/lebesgue-references.mjs'
import { datasets, quote, rates, updates, rateRows, rateKey } from '../src/rates.js'
import { feedNames, reviewNotes } from '../src/rateStatus.js'
import collected from '../rates/collected.json' with { type: 'json' }
import { studies } from '../src/benchmarks.js'

test('every shipped observation has a named feed, archived evidence and matching CSV provenance', () => {
  assert.deepEqual(Object.keys(updates).sort(), Object.keys(feedNames).sort())
  const rows = rateRows()
  for (const [i, r] of rates.entries()) {
    assert.ok(r.feed && r.table && r.checked && r.period, r.key)
    assert.equal(rows[i].feed_revision, updates[r.feed].revision)
    assert.equal(rows[i].verification, r.verification)
    assert.equal(rows[i].evidence, r.table)
    if (r.reviewRequired) assert.ok(r.verification === 'evidence' || updates[r.feed].references?.conflicts.includes(r.market))
  }
  for (const [file, {url, parent, revision}] of Object.entries(updates)) {
    if (!url) continue
    assert.equal(createHash('sha256').update(JSON.stringify([parent, collected[file]])).digest('hex'), revision)
  }
  const copy = structuredClone(studies)
  syncStudies(copy, datasets)
  assert.deepEqual(copy, studies)
})

test('the migrated reports, markets and terms retain their original deep links', () => {
  const keys = new Set(rates.map(r => r.key))
  for (const {rows,...group} of originalGroups) {
    for (const item of rows) {
      const row = {...group,...item}
      if (row.metric === 'Commission') delete row.currency
      const id = rateKey(row)
      assert.ok(keys.has(id), id)
    }
  }
})

test('publisher earnings have their own units and malformed tables are rejected', () => {
  const day = '2026-12-29'
  const row = rates.find(r => r.feed === 'adflex')
  assert.equal(row.category, 'Publisher earnings')
  assert.equal(row.metric, 'eCPM')
  assert.equal(quote(row, 2000).value, row.value * 2)
  assert.throws(() => parseAdflex('Publisher CPM per 1,000 confirmed views', day))
  assert.throws(() => parseRemoby('CPM Rates (USD) previous 24 hours', day))
  assert.throws(() => parseLebesgue('<title>Facebook Ads CPM by Country: 2027 Ecommerce Benchmarks</title>', []))
})

test('Lebesgue keeps legacy markets, ignores summary cards and rejects missing currency or duplicates', () => {
  const source = collected.lebesgue
  const names = new Intl.DisplayNames(['en'], {type:'region'})
  const rows = source.flatMap(g => g.rows).map(r =>
    '<tr><td data-label="Country">' + names.of(r.market) + '</td><td data-label="Facebook Ads CPM">$' + r.value + '</td></tr>')
  const table = '<title>Facebook Ads CPM by Country: 2026 Ecommerce Benchmarks</title><table><th>Country</th><th>Facebook Ads CPM</th><th>Relative Cost</th>' +
    rows.join('') + '</table>' + rows[0]
  const first = parseLebesgue(table, source)
  assert.deepEqual(first, source)
  assert.throws(() => parseLebesgue(table.replace('$','€'), source))
  assert.throws(() => parseLebesgue(table.replace(rows[1],rows[0]), source))
})

test('secondary transcriptions only corroborate exact matches and flag conflicts', async t => {
  const unavailable = t.mock.method(console, 'warn', () => {})
  const groups = [{rows:[{market:'CO',value:2},{market:'KW',value:8},{market:'QA',value:12}]}]
  const before = structuredClone(groups)
  const ref = 'https://lebesgue.io/facebook-ads/facebook-cpm-by-country'
  const result = await corroborate(groups, async ({repo}) => ({
    sha:'a'.repeat(40),
    raw: async () => {
      if (repo.startsWith('growthack88/')) return '| Meta CPM by market (e-com) | US $16 · Qatar $12 · KSA $10 · UAE $9 · Kuwait $7 · **Egypt $1** | [Lebesgue country CPM data, 2026](' + ref + ')'
      if (repo.startsWith('DarkWorldCoder/')) return JSON.stringify({
        benchmarks:[{source_url:ref,region:'brazil',year:2026,metric:'cpm',channel:'facebook',unit:'usd',industry:'ecommerce',note:'Mexico $3, Colombia $2.00, Chile $2.'}],
        benchmarks_extended:[],
      })
      throw new Error('Reference not available')
    },
  }))
  assert.deepEqual(groups, before)
  assert.equal(unavailable.mock.callCount(), 1)
  assert.deepEqual(Object.keys(result.matched).sort(), ['CO','QA'])
  assert.deepEqual(result.conflicts, ['KW'])
  assert.match(result.matched.CO,/\/blob\/a{40}\//)
})

test('isolated outage retains the last check and price. Recovery clears the alert and records reversions', async t => {
  // Capture simulated failures locally so they cannot create real GitHub Actions alerts.
  const warnings = t.mock.method(console, 'warn', () => {})
  const dir = await mkdtemp(join(tmpdir(),'gfh-publisher-'))
  t.after(() => rm(dir,{recursive:true,force:true}))
  const inputs = ['adflex','remoby'].map((name) => ({
    ...feeds.find(f => f.file === name),
    load: async read => {
      const g = structuredClone(collected[name][0])
      g.rows = [{...g.rows[0],value: Number(await read())}]
      return [g]
    },
  }))
  const run = (day, price, other) => refresh({dir, inputs, day:'2026-12-0'+day, keepLastGood:true,
    get:async url => {
      const value = url === inputs[0].url ? price : other
      if (!value) throw Error('Unavailable')
      return String(value)
    },
  })
  const read = async name => JSON.parse(await readFile(join(dir,name+'.json'),'utf8'))
  const first = await run(1,1,2)
  const second = await run(2,0,3)
  assert.equal(warnings.mock.callCount(), 1)
  assert.match(warnings.mock.calls[0].arguments[0], /adflex retained data from 2026-12-01/)
  assert.equal(second.adflex.checked, first.adflex.checked)
  assert.equal(second.adflex.revision, first.adflex.revision)
  assert.match(reviewNotes(second.adflex, '2026-12-02')[0], /failed/)
  assert.equal(second.remoby.checked, '2026-12-02')
  await assert.rejects(run(3,0,0),/All public feeds failed/)
  assert.deepEqual(await read('checks'),second)
  const recovered = await run(4,1,2)
  assert.equal(recovered.adflex.lastFailure,undefined)
  assert.equal(recovered.adflex.revision,first.adflex.revision)
  assert.notEqual(recovered.remoby.revision,first.remoby.revision)
  const entries = Object.values((await read('history')).series)
  assert.deepEqual(entries.find(r=>r.feed==='remoby').points.map(p=>p.value),[2,3,2])
  const rejected = await run(5,10,2)
  assert.equal(rejected.adflex.checked, '2026-12-04')
  const saved = await read('collected')
  assert.equal(saved.adflex[0].rows[0].value, 1)
  saved.adflex[0].rows[0].value = 3
  await writeFile(join(dir,'collected.json'),JSON.stringify(saved))
  await assert.rejects(run(6,1,2), /Edited publisher snapshot/)
})
