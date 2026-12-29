import test from 'node:test'
import assert from 'node:assert/strict'
import Papa from 'papaparse'
import { benchmarkFeeds } from '../scripts/benchmark-feeds.mjs'
import { studies, costs } from '../src/benchmarks.js'

const sha = 'a'.repeat(40)
const day = '2026-12-29'
const feed = (file) => benchmarkFeeds.find((f) => f.file === file)

test('all original historical studies are assigned to exactly one price feed', () => {
  const monetary = studies.filter((s) => s.rows.some((r) => costs(r).length))
  assert.deepEqual(benchmarkFeeds.flatMap((f) => f.ids).sort(), monetary.map((s) => s.id).sort())
})

test('Amazon matches the published category, publisher and statistic even after reordering', async () => {
  const f = feed('bench-amazon')
  const before = f.ids.map((id, i) => ({
    id, currency: 'USD', stat: i === 1 ? 'Median' : 'Average',
    rows: [{ industry: 'Books & Media', metric: 'CPC', value: 1 }],
  }))
  const data = before.map(({ id, stat }, i) => ({
    source_id: id.slice('amazon-'.length), category: 'Books', category_as_published: 'Books & Media',
    cpc_usd: 1 + i / 10, stat: stat.toLowerCase(),
  })).reverse()
  const load = (records) => f.load(async () => Papa.unparse(records), sha, day, before)
  const result = await load(data)
  assert.deepEqual(result.map((g) => g.rows[0].value), [1, 1.1, 1.2])
  assert.equal(result[0].table, `https://github.com/${f.repo}/blob/${sha}/${f.path}`)
  assert.equal(before[2].rows[0].value, 1)
  await assert.rejects(load([...data, data[0]]), /Ambiguous/)
  await assert.rejects(load(data.slice(1)), /Unexpected scope/)
  await assert.rejects(load([{ ...data[0], stat: 'median' }, ...data.slice(1)]))
  await assert.rejects(load([{ ...data[0], cpc_usd: '1.2%' }, ...data.slice(1)]))
})

test('US historical table corrections require the archived page and CSV to agree', async () => {
  const f = feed('bench-us')
  const before = f.ids.map((id) => ({
    id, currency: 'USD', url: id.startsWith('search') ? 'search' : 'social',
    rows: (id.includes('traffic') ? ['CPC'] : ['CPC', 'CPL']).flatMap((metric) =>
      ['All industries', 'Food & Drink'].map((industry) => ({ industry, metric, value: 1 }))),
  }))
  const data = []
  const pages = {}
  for (const [slug, columns, text] of [
    ['localiq_busqueda_2026', ['CPC', 'CTR', 'CPL'],
      'Average CPC for search advertising across all industries in 2026 is $2.00. Average CPL for search advertising in 2026 is $3.00.'],
    ['wordstream_google_2025', ['CTR', 'CPC', 'CVR', 'CPL'],
      'Average cost per click in Google Ads in 2025 is $2.00. Average cost per lead in Google Ads in 2025 is $3.00.'],
    ...['wordstream_facebook_2025', 'localiq_facebook_2026'].map((slug, i) => [
      slug, ['CTR', 'CPC', 'CTR', 'CPC', 'CVR', 'CPL'],
      'Average cost per click in Facebook ads for traffic campaigns across industries is $1.00. ' +
      'Average cost per click in Facebook ads for ' + (i ? 'the leads campaign objective' : 'leads campaigns') +
      ' across industries is $2.00. Average cost per lead in Facebook ads for ' +
      (i ? 'the leads objective' : 'leads campaigns') + ' across industries is $3.00.',
    ]),
  ]) {
    const social = slug.includes('facebook')
    const local = slug.includes('localiq')
    pages[f.path + '/' + slug + '.html'] = text + columns.map((metric, i) => {
      data.push({
        clave_pagina: slug, tabla: i, anio: slug.slice(-4), url: social ? 'social' : 'search',
        editor: local ? 'LocaliQ' : 'WordStream',
        canal: social ? 'Facebook Ads' : local ? 'Búsqueda (Google/Microsoft)' : 'Google Ads',
        categoria: 'Food & Drink', metrica: 'Average ' + metric, valor: i + 1, valor_texto: '$' + (i + 1) + '.00',
      })
      return '<table><tr><td>Business category</td><td>Average ' + metric +
        '</td></tr><tr><td>Food &amp; Drink</td><td>$' + (i + 1) + '.00</td></tr></table>'
    }).join('')
  }
  const load = () => f.load(async (p) => pages[p] ?? Papa.unparse(data), sha, day, before)
  const result = await load()
  assert.equal(result.find((g) => g.id === 'meta-traffic-2025').rows[1].value, 2)
  assert.equal(result.find((g) => g.id === 'meta-leads-2025').rows[1].value, 4)
  data[0].valor = 1.1
  data[0].valor_texto = '$1.10'
  await assert.rejects(load(), /CSV disagrees/)
})
