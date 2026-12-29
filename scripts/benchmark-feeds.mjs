import assert from 'node:assert/strict'
import Papa from 'papaparse'

// Refresh corrections to a specific edition. Never roll a sample into a new year.
const archiveRepo = 'CatoXP/torre-del-caribe-unrc-2026'
const archiveDir = 'datos/bronze/benchmarks/2026-09-28'
const usTable = archiveDir + '/benchmarks_tablas.csv'
const searchRepo = 'ivitskiy/google-ads-benchmark-2026'
const searchTable = 'data/industry_meta_benchmark.csv'
const panelTable = 'data/panel_ctr_cpc_by_vertical_year.csv'
const amazonRepo = 'LuckeeAI/amazon-ppc-benchmarks'
const amazonTable = 'data/category_benchmarks.csv'
const salesRepo = 'sminju98/sales-copilot'
const salesTable = 'data/benchmarks/ad_benchmarks_overseas.csv'
const evidence = (repo, sha, file) => 'https://github.com/' + repo + '/blob/' + sha + '/' + file

function csv(text) {
  const { data, errors, meta } = Papa.parse(text, { header: true, skipEmptyLines: true })
  assert.ok(!errors.length && !meta.renamedHeaders && data.length, 'Malformed benchmark CSV')
  return data
}

function amount(raw) {
  assert.match(raw, /^\d+(?:\.\d+)?$/, 'Invalid dollar amount')
  const n = Number(raw)
  assert.ok(n > 0 && n <= 1e8, 'Invalid dollar amount')
  return n
}

const industryKey = (text) => text
  .replace('Personal Services (Weddings, Cleaners, etc.)', 'Personal Services')
  .replace('Repair/Service/Parts', 'Repair, Service & Parts')
  .toLowerCase().replace(/[\s,\/–—-]/g, '')
const key = (industry, metric) => industryKey(industry) + '|' + metric

function insert(map, industry, metric, value) {
  const id = key(industry, metric)
  assert.ok(!map.has(id), 'Ambiguous benchmark ' + id)
  map.set(id, value)
}

function readPrices(group, prices, table, extra) {
  assert.equal(group.currency, 'USD')
  assert.equal(prices.size, group.rows.length, 'Unexpected scope in ' + group.id)
  const rows = group.rows.map((r) => {
    const id = key(r.industry, r.metric)
    assert.ok(prices.has(id), 'Missing ' + group.id + ' / ' + id)
    const value = prices.get(id)
    prices.delete(id)
    return { ...r, value }
  })
  return { ...group, table, ...(extra && { extra }), rows }
}

const us = {
  'search-2026': ['localiq_busqueda_2026', { CPC: 0, CPL: 2 }],
  'search-2025': ['wordstream_google_2025', { CPC: 1, CPL: 3 }],
  'meta-traffic-2026': ['localiq_facebook_2026', { CPC: 1 }],
  'meta-traffic-2025': ['wordstream_facebook_2025', { CPC: 1 }],
  'meta-leads-2026': ['localiq_facebook_2026', { CPC: 3, CPL: 5 }],
  'meta-leads-2025': ['wordstream_facebook_2025', { CPC: 3, CPL: 5 }],
}

const plain = (s) => s.replace(/<[^>]*>/g, ' ').replaceAll('&amp;', '&')
  .replaceAll('&nbsp;', ' ').replace(/\s+/g, ' ').trim()

function archive(html) {
  const body = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  const tables = [...body.matchAll(/<table\b[^>]*>[\s\S]*?<\/table>/gi)].map(([table]) => {
    const rows = [...table.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)]
      .map(([row]) => [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(([, v]) => plain(v)))
    return rows
  }).filter((t) => /^Business category$/i.test(t[0]?.[0]))
  return { text: plain(body), tables }
}

// The overall figures are prose in the publisher's page, not means of category rows.
function overall(text, id, metric) {
  const unit = metric === 'CPC' ? 'click' : 'lead'
  let phrase
  if (id === 'search-2026') {
    phrase = 'average ' + metric + ' for search advertising ' +
      (metric === 'CPC' ? 'across all industries ' : '') + 'in 2026'
  } else if (id === 'search-2025') {
    phrase = 'average cost per ' + unit + ' in Google Ads in 2025'
  } else {
    const objective = id.includes('traffic') ? 'traffic campaigns'
      : id.endsWith('2025') ? 'leads campaigns'
      : metric === 'CPC' ? 'the leads campaign objective' : 'the leads objective'
    phrase = 'average cost per ' + unit + ' in Facebook ads for ' + objective + ' across (?:all )?industries'
  }
  const values = [...text.matchAll(new RegExp(phrase + ' is \\$([0-9]+\\.[0-9]{2})(?!\\d)', 'gi'))]
  assert.equal(values.length, 1, 'Missing or ambiguous overall ' + metric + ' for ' + id)
  return amount(values[0][1])
}

async function usLoad(read, sha, day, previous) {
  const pages = new Map()
  const data = csv(await read(usTable))
  for (const [slug] of Object.values(us)) {
    if (!pages.has(slug)) pages.set(slug, archive(await read(archiveDir + '/' + slug + '.html')))
  }
  return select(previous, Object.keys(us)).map((group) => {
    const [slug, indexes] = us[group.id]
    const { text, tables } = pages.get(slug)
    const prices = new Map()
    for (const [metric, position] of Object.entries(indexes)) {
      insert(prices, 'All industries', metric, overall(text, group.id, metric))
      const [heading, ...rows] = tables[position] ?? []
      assert.equal(heading?.[1], 'Average ' + metric)
      const transcribed = new Map()
      for (const r of data.filter((r) => r.clave_pagina === slug && r.tabla === String(position))) {
        assert.equal(r.anio, group.id.slice(-4))
        assert.equal(r.url, group.url)
        assert.equal(r.editor, slug.startsWith('localiq') ? 'LocaliQ' : 'WordStream')
        assert.equal(r.canal, slug.includes('facebook') ? 'Facebook Ads'
          : slug.startsWith('localiq') ? 'Búsqueda (Google/Microsoft)' : 'Google Ads')
        assert.equal(r.metrica, heading[1])
        const value = amount(r.valor)
        assert.equal(r.valor_texto, '$' + value.toFixed(2))
        insert(transcribed, r.categoria, metric, value)
      }
      assert.equal(rows.length, transcribed.size)
      for (const [industry, raw] of rows) {
        assert.match(raw, /^\$\d+\.\d{2}$/)
        const value = amount(raw.slice(1))
        assert.equal(transcribed.get(key(industry, metric)), value, 'CSV disagrees with archived table')
        insert(prices, industry, metric, value)
      }
    }
    return readPrices(group, prices, evidence(archiveRepo, sha, archiveDir + '/' + slug + '.html'),
      evidence(archiveRepo, sha, usTable))
  })
}

function select(previous, ids) {
  return ids.map((id) => {
    const group = previous.find((g) => g.id === id)
    assert.ok(group, 'Missing historical scope ' + id)
    return group
  })
}

const panelIds = ['search-2024', 'panel-2026', 'panel-2025']
// The search compilation includes unverified transcriptions. Require corroboration
// from the corresponding text cell too. Where both amounts appear, CPC comes first.
function quotedAmount(r) {
  const values = [...r.quote.matchAll(/\$(\d+\.\d\d)\b/g)]
  const value = amount(r.value)
  assert.equal(Number(values.at(r.metric === 'cpc' ? 0 : -1)?.[1]), value,
    'Search price disagrees with source text')
  return value
}

async function searchLoad(read, sha, day, previous) {
  const [search, ...panels] = select(previous, panelIds)
  const data = csv(await read(searchTable))
  const prices = new Map()
  for (const r of data) {
    if (r.url !== search.url || r.year !== '2024' || !['cpc', 'cpa'].includes(r.metric)) continue
    assert.ok(r.publisher === 'WordStream (LocaliQ)' && r.network === 'search' &&
      r.region === 'US' && r.unit === 'USD' && r.sample.startsWith('17,998 US-based search') &&
      r.sample.includes('Apr 1 2023-Mar 31 2024'))
    // Only the source's expressly labelled CPL cells are eligible for the lead series.
    if (r.metric === 'cpa') assert.match(r.quote, /\bCPL\b/i)
    insert(prices, r.vertical === 'all' ? 'All industries' : r.vertical,
      r.metric === 'cpc' ? 'CPC' : 'CPL', quotedAmount(r))
  }
  const table = evidence(searchRepo, sha, searchTable)
  const groups = [readPrices(search, prices, table)]
  const panel = csv(await read(panelTable))
  const verticals = {
    automotive: 'Automotive', 'b2b-industrial': 'B2B industrial', ecommerce: 'Ecommerce',
    healthcare: 'Healthcare', 'home-services': 'Home services', 'local-services': 'Local services',
  }
  const source = evidence(searchRepo, sha, panelTable)
  for (let year = 2026; year >= 2021; year--) {
    const records = new Map()
    const rows = []
    for (const r of panel.filter((r) => r.year === String(year) && r.network === 'search')) {
      assert.ok(r.fx_basis === 'fixed-2026-07' && /^\d+$/.test(r.n_advertisers_total_window) &&
        Number(r.n_advertisers_total_window) >= 5)
      assert.ok(Object.hasOwn(verticals, r.vertical))
      const industry = verticals[r.vertical]
      const value = amount(r.cpc_usd_median)
      insert(records, industry, 'CPC', value)
      rows.push({ market: panels[0].rows[0].market, industry, metric: 'CPC', value })
    }
    const prior = previous.find((p) => p.id === 'panel-' + year)
    if (prior) {
      groups.push(readPrices(prior, records, source))
    } else {
      assert.ok(rows.length, 'Missing panel for ' + year)
      const { benchmark, ...shared } = panels.at(-1)
      groups.push({ ...shared, id: 'panel-' + year, name: 'Agency search panel ' + year,
        category: 'Paid ads', period: 'Jan – Dec ' + year, table: source, rows })
    }
  }
  groups.push(search2023(search, data, table))
  return groups
}

function search2023(search, data, table) {
  const url = 'https://www.wordstream.com/blog/ws/2023/05/15/google-ads-benchmarks'
  const prices = new Map()
  for (const r of data) {
    if (r.year !== '2023' || r.url !== url || !['cpc', 'other:cpl'].includes(r.metric)) continue
    assert.ok(r.network === 'search' && r.region === 'US' && r.unit === 'USD' &&
      r.publisher === 'WordStream (LocaliQ)' && r.sample.startsWith('17,253 US'))
    const k = key(r.vertical === 'all' ? 'All industries' : r.vertical,
      r.metric === 'cpc' ? 'CPC' : 'CPL')
    // The compilation sometimes transcribes a figure twice with alternate punctuation.
    const value = quotedAmount(r)
    if (prices.has(k)) assert.equal(prices.get(k), value, 'Conflicting US search prices')
    prices.set(k, value)
  }
  const { benchmark, ...base } = search
  return readPrices({ ...base, id: 'search-2023', name: 'US search 2023', category: 'Paid ads',
    period: 'Apr 2022 – Mar 2023', publisher: 'WordStream', url,
    notes: 'Historical US sample of 17,253 Google and Microsoft search campaigns. The Ivitskiy compilation includes transcriptions not marked as verified. Overall CPC omitted because its edition label differs.',
    rows: search.rows.filter((r) => r.industry !== 'All industries' || r.metric !== 'CPC'),
  }, prices, table)
}

const amazonIds = ['amazon-ryze-2026', 'amazon-autron-2026', 'amazon-adbadger-2026']
async function amazonLoad(read, sha, day, previous) {
  const data = csv(await read(amazonTable))
  return select(previous, amazonIds).map((group) => {
    const prices = new Map()
    for (const r of data.filter((r) => r.source_id === group.id.slice('amazon-'.length))) {
      assert.equal(r.stat, group.stat.toLowerCase())
      insert(prices, r.category_as_published, 'CPC', amount(r.cpc_usd))
    }
    return readPrices(group, prices, evidence(amazonRepo, sha, amazonTable))
  })
}

const salesIds = ['meta-sales-2025', 'tiktok-sales-2025']
async function salesLoad(read, sha, day, previous) {
  const data = csv(await read(salesTable))
  const google = {
    id: 'google-sales-2025', name: 'Google Ads ecommerce 2025', category: 'Paid ads',
    channel: 'Google Ads', platform: 'google', format: 'Ecommerce purchases',
    period: 'Jan – Dec 2025', publisher: 'Triple Whale', stat: 'Median', currency: 'USD',
    url: 'https://www.triplewhale.com/blog/google-ads-benchmarks',
    notes: 'Historical results for 18,000+ brands. The report URL can change editions. The evidence table preserves the 2025 figures. The sample is US-weighted with no exact geography.',
    rows: ['All industries', 'Pets & Animals', 'Travel Accessories & Luggage'].map((industry) =>
      ({ industry, market: 'Unspecified', metric: 'CPA' })).concat(
      ['All industries', 'Health & Wellness'].map((industry) =>
        ({ industry, market: 'Unspecified', metric: 'CPM' }))),
  }
  return [...select(previous, salesIds), google].map((group, index) => {
    const channel = ['Meta (Facebook/Instagram)', 'TikTok', 'Google Ads'][index]
    const sample = ['~35,000 brands', 'NOT DISCLOSED', '18,000+ brands'][index]
    const prices = new Map()
    for (const r of data) {
      if (r.channel !== channel || r.source_url !== group.url || r.period !== '2025-01-01~2025-12-31' ||
        !['CPA', 'CPM'].includes(r.metric)) continue
      assert.ok(r.stat === 'median' && r.source_org === 'Triple Whale' && r.tier === 'A' &&
        r.market.startsWith('NOT STATED') && r.objective === 'Ecommerce purchase' &&
        r.sample_size === sample && r.unit === 'USD')
      insert(prices, r.industry === 'ALL ecommerce (overall median)' ? 'All industries' : r.industry,
        r.metric, amount(r.value))
    }
    return readPrices(group, prices, evidence(salesRepo, sha, salesTable))
  })
}

export const benchmarkFeeds = [
  { file: 'bench-us', repo: archiveRepo, path: archiveDir, ids: Object.keys(us), load: usLoad },
  { file: 'bench-ivitskiy', repo: searchRepo, path: 'data', ids: panelIds, load: searchLoad },
  { file: 'bench-sales', repo: salesRepo, path: salesTable, ids: salesIds, load: salesLoad },
  { file: 'bench-amazon', repo: amazonRepo, path: amazonTable, ids: amazonIds, load: amazonLoad },
]
