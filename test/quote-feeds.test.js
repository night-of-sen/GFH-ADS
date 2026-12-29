import test from 'node:test'
import assert from 'node:assert/strict'
import { quoteFeeds } from '../scripts/quote-feeds.mjs'

const sha = 'a'.repeat(40)
const day = '2026-12-29'
const feed = (file) => quoteFeeds.find((f) => f.file === file)

test('Brazil imports only the marketplace ceiling from the secondary reference', async () => {
  const f = feed('quote-brazil')
  assert.deepEqual(f.ids, ['mercado-livre-br-commission-reference'])
  const previous = [{
    id: f.ids[0], url: 'https://example.org/1', period: 'Published 2026-12-19',
    rows: [{ industry: 'Retail marketplace', market: 'BR', metric: 'Commission', value: 10 }],
  }]
  const source = [
    'id;segmento;brasil;fonte;remuneracao',
    'mercado-livre;Varejo;BR;https://example.org/1;"Até 16% nas vendas aprovadas; ver termos."',
    'amazon;Varejo;BR;https://example.org/0;"Tabela por categoria. 10% livros e 8,5% informática; confira."',
  ].join('\r\n')
  const load = (text) => f.load(async () => text, sha, day, previous)
  const [market] = await load(source)
  assert.equal(market.period, previous[0].period)
  assert.equal(market.table, 'https://github.com/' + f.repo + '/blob/' + sha + '/' + f.path)
  assert.equal(market.rows[0].value, 16)
  assert.match(market.rows[0].detail, /^Up to 16%/)
  await assert.rejects(load(source.replace('Até ', '')))
  await assert.rejects(load(source.replace('BR', 'PT')))
  await assert.rejects(load(source.replace('16%', '160%')))
  await assert.rejects(load(source.replace('https://example.org/1', 'https://example.org/other')))
  assert.equal(previous[0].rows[0].value, 10)
})

test('Japanese rates come only from the category table and dated operator check', async () => {
  const f = feed('quote-japan')
  const url = 'https://example.org/schedule'
  const groups = [{
    id: f.ids[0], url,
    rows: ['Drugstore products', 'Industrial and scientific supplies', 'Books and stationery']
      .map((industry) => ({ industry, market: 'JP', metric: 'Commission' })),
  }]
  const source = [
    'Amazonアソシエイト紹介料率(2026年時点)',
    '## Amazonアソシエイト紹介料率表(参考)',
    '',
    '| 料率 | 該当カテゴリー |',
    '|---|---|',
    '| 3.00% | 本・文房具 |',
    '',
    '| 9.00% | 本・文房具 |',
    '（' + url + ' 、2026-10-23 確認）「産業・研究開発用品」は4.00%、「ドラッグストア」は5.00%',
  ].join('\n')
  const load = (text) => f.load(async () => text, sha, day, groups)
  const [result] = await load(source)
  assert.deepEqual(result.rows.map((r) => r.value), [5, 4, 3])
  await assert.rejects(load(source.replace('2026-10-23', '2025-10-23')))
  await assert.rejects(load(source.replace('本・文房具', '本・文房具、本・文房具')))
  await assert.rejects(load(source.replace('本・文房具', '本')))
})

test('Superads keeps the country and observation period even for shared source URLs', async () => {
  const f = feed('quote-market-mirror')
  const previous = f.ids.map((id) => {
    const [, , market, metric] = id.split('-')
    return {
      id, currency: 'USD', url: 'https://example.org/' + id,
      rows: [{ industry: 'All industries', market: market.toUpperCase(), metric: metric.toUpperCase() }],
    }
  })
  const all = previous.map(({ url, rows: [row] }) => ({
    source_url: url, metric: row.metric.toLowerCase(), channel: 'facebook',
    region: row.market === 'IN' ? 'india' : 'philippines', year: 2026,
    value: 1.2, unit: 'usd', industry: 'all',
    note: 'Average of monthly median ' + row.metric + 's, Jul 2025-Jul 2026; monthly range $0.50-$2.50.',
  }))
  const load = (first) => f.load(async () => JSON.stringify({
    benchmarks: [first, { ...first, region: 'global', value: 10 }],
    benchmarks_extended: all.slice(1),
  }), sha, day, previous)
  const [result] = await load(all[0])
  assert.equal(result.rows[0].value, 1.2)
  await assert.rejects(load({ ...all[0], note: all[0].note.replace('Jul 2025', 'Jan 2025') }))
  await assert.rejects(load({ ...all[0], value: 10 }))
  await assert.rejects(load({ ...all[0], unit: 'inr' }))
})
