import assert from 'node:assert/strict'
import Papa from 'papaparse'

// These are dated publisher references. Keep the original period and operator
// link. A new revision of a secondary source does not change the observation date.
function one(items, label) {
  assert.equal(items.length, 1, 'Missing or ambiguous ' + label)
  return items[0]
}

function capture(text, pattern) {
  const match = pattern.exec(text)
  assert.ok(match, 'Unexpected source text for ' + pattern)
  return match.slice(1)
}

function amount(s) {
  assert.match(s, /^\d+(?:[.,]\d+)?$/)
  const n = Number(s.replace(',', '.'))
  assert.ok(n > 0 && Number.isFinite(n), 'Invalid price')
  return n
}

function valuesFor(group, key, values) {
  const pending = new Map(Object.entries(values))
  const rows = group.rows.map((row) => {
    const field = key(row)
    assert.ok(pending.has(field), 'Unexpected scope in ' + group.id + ' / ' + field)
    const patch = pending.get(field)
    pending.delete(field)
    return { ...row, ...(typeof patch === 'number' ? { value: patch } : patch) }
  })
  assert.equal(pending.size, 0, 'Missing rows in ' + group.id)
  return { ...group, rows }
}

function feed(file, repo, path, ids, parse) {
  return {
    file, repo, path, ids,
    async load(read, sha, day, previous) {
      const before = ids.map((id) => one(previous.filter((g) => g.id === id), id))
      const table = 'https://github.com/' + repo + '/blob/' + sha + '/' + path
      return parse(await read(path), before).map((group) => ({ ...group, table }))
    },
  }
}

function priceRange(value, low, high, currency) {
  assert.ok(amount(low) <= value && value <= amount(high), 'Price outside published range')
  return {
    value,
    detail: 'Monthly medians ranged from ' + currency + ' ' + amount(low) + ' to ' + amount(high) + '.',
  }
}

function marketMirror(text, groups) {
  const { benchmarks, benchmarks_extended } = JSON.parse(text)
  const data = [...benchmarks, ...benchmarks_extended]
  return groups.map((group) => {
    const [market, measure] = capture(group.id, /^meta-superads-(in|ph)-(cpc|cpm)$/)
    const region = market === 'in' ? 'india' : 'philippines'
    const quote = one(data.filter((r) => r.source_url === group.url && r.region === region &&
      r.metric === measure && r.industry === 'all' && r.channel === 'facebook' &&
      r.year === 2026), group.id)
    assert.ok(quote.unit === 'usd' && group.currency === 'USD' && typeof quote.value === 'number')
    assert.match(quote.note, /^Average of monthly median (CPC|CPM)s.*Jul 2025-Jul 2026;/)
    const [low, high] = capture(quote.note,
      /monthly (?:range ~?|values from )\$(\d+\.\d+)(?:-|\s\([^)]*\) to )\$(\d+\.\d+)/)
    const patch = priceRange(quote.value, low, high, 'USD')
    if (quote.note.includes('monthly range ~')) {
      patch.detail = patch.detail.replace('from USD', 'from about USD')
    }
    if (group.id === 'meta-superads-in-cpc') {
      patch.detail += ' The source rounds the period average to USD ' + quote.value.toFixed(2) + '.'
    }
    if (group.id === 'meta-superads-in-cpm') patch.detail += ' Small sample and high variation.'
    return valuesFor(group, (r) => r.market + r.metric,
      { [(market + measure).toUpperCase()]: patch })
  })
}

function markdownRows(text) {
  return text.split(/\r?\n/).filter((line) => line.startsWith('|') && line.trimEnd().endsWith('|'))
    .map((line) => line.split('|').slice(1, -1).map((c) => c.trim()))
}

function studioKit(text, [cpm, cpl, smec, kiin]) {
  const rows = markdownRows(text)
  const sourceRow = (group, title) => one(rows.filter(([label, , , source]) =>
    label.startsWith(title) && source?.includes(group.url + ' (2026-11-04)')), group.id)
  const it = sourceRow(cpm, 'CPM mediano')
  // "stesso" and "idem" refer specifically to the preceding table row.
  const preceding = rows[rows.indexOf(it) - 1]
  assert.ok(it[2] === 'stesso' && preceding[0] === 'CPC mediano' &&
    preceding[2].includes('lug 2025-lug 2026') && preceding[3].includes('/italy '))
  const [avg, min, max] = capture(it[1],
    /^circa (\d+,\d+) euro \(min (\d+,\d+) \w+ \d{4}, max (\d+,\d+) /)
  const lead = sourceRow(cpl, 'Costo per lead')
  assert.equal(lead[2], 'Tutti i settori, lug 2025-giu 2026')
  const [low, high, mean] = capture(lead[1],
    /^mediana mensile da (\d+,\d+) euro \(\w+ \d{4}\) a (\d+,\d+) \(\w+ \d{4}\); media (\d+,\d+) euro$/)
  const ecommerce = sourceRow(smec, 'CPC mediano Search, e-commerce')
  assert.match(ecommerce[2], /Europa, non Italia.*650 milioni di euro.*2 novembre 2026/)
  const [search, pmax, shopping] = capture(ecommerce[1],
    /^(\d+,\d+) euro \(PMax (\d+,\d+); Shopping (\d+,\d+)\)/)
  const eu = sourceRow(kiin, 'Europa, singolo Paese')
  assert.match(eu[2], /114 account;.*8 set 2025-7 set 2026, dollari, esclusa Audience Network/)
  const [euCpm, euLanding] = capture(eu[1], /^CPM (\d+,\d+) dollari; .*; CPC sulla landing (\d+,\d+) dollari$/)
  const world = rows[rows.indexOf(eu) + 1]
  assert.deepEqual([world[0], world[2], world[3]], ['Mediana mondiale, tutte le regioni', 'stesso panel', 'idem'])
  const [worldCpm, worldClicks, worldLanding] = capture(world[1],
    /^CPM (\d+,\d+) dollari; CPC secondo la definizione di LinkedIn (\d+,\d+); CPC sulla landing (\d+,\d+); \(944 account\)$/)
  assert.deepEqual([cpm, cpl, smec, kiin].map((g) => g.currency), ['EUR', 'EUR', 'EUR', 'USD'])
  return [
    valuesFor(cpm, (r) => r.market + r.metric, { ITCPM: priceRange(amount(avg), min, max, 'EUR') }),
    valuesFor(cpl, (r) => r.market + r.metric, { ITCPL: priceRange(amount(mean), low, high, 'EUR') }),
    valuesFor(smec, (r) => r.market + r.metric + r.format, {
      EuropeCPCSearch: amount(search), 'EuropeCPCPerformance Max': amount(pmax),
      EuropeCPCShopping: amount(shopping),
    }),
    valuesFor(kiin, (r) => r.market + r.metric + r.format, {
      'EuropeCPMSingle-country campaigns': amount(euCpm),
      'EuropeCPCLanding page clicks': amount(euLanding),
      'GlobalCPMAll campaigns': amount(worldCpm),
      'GlobalCPCAny LinkedIn click': amount(worldClicks),
      'GlobalCPCLanding page clicks': amount(worldLanding),
    }),
  ]
}

const jpCategories = {
  'バッグ・スーツケース': 'Bags and luggage',
  '服&ファッション小物': 'Clothing and fashion accessories',
  'シューズ&バッグ': 'Shoes and bags',
  'ベビー&マタニティ': 'Baby and maternity products',
  'スポーツ用品(アウトドア含む)': 'Sports and outdoors',
  '工具・機械': 'Tools and machinery',
  'キッチン用品/食器': 'Kitchen and tableware',
  'インテリア/家具/寝具': 'Furniture, interiors and bedding',
  '生活雑貨': 'Household goods',
  '本・文房具': 'Books and stationery',
  '家電全般(生活家電・PC・カメラなど)': 'Electronics and appliances',
  'カー用品・バイク用品': 'Auto and motorcycle accessories',
}

function commission(s) {
  const n = amount(s)
  assert.ok(n <= 100, 'Invalid percentage')
  return n
}

function affiliateRows(group, market, data) {
  return valuesFor(group, (row) => {
    assert.equal(row.metric, 'Commission')
    assert.equal(row.market, market)
    return row.industry
  }, data)
}

function japan(text, [group]) {
  assert.ok(text.includes('Amazonアソシエイト紹介料率(2026年時点)'))
  const [, block] = one([...text.matchAll(/^## Amazonアソシエイト紹介料率表\(参考\)\r?\n\s*((?:\|[^\n]+\n)+)/gm)], group.id)
  const [header, , ...rates] = markdownRows(block)
  assert.deepEqual(header, ['料率', '該当カテゴリー'])
  const values = {}
  for (const [percent, categories] of rates) {
    const [raw] = capture(percent, /^(\d+\.\d+)%$/)
    for (const label of categories.replaceAll('**', '').replace(/ など$/, '').split('、')) {
      assert.ok(Object.hasOwn(jpCategories, label), 'Unknown category ' + label)
      const name = jpCategories[label]
      assert.ok(!Object.hasOwn(values, name), 'Duplicate category ' + label)
      values[name] = commission(raw)
    }
  }
  const note = one(text.split(/\r?\n/).filter((line) =>
    line.includes(group.url + ' 、2026-10-23 確認）')), 'Japanese operator schedule check')
  const [industrial, drugstore] = capture(note, /「産業・研究開発用品」は(\d+\.\d+)%、「ドラッグストア」は(\d+\.\d+)%$/)
  values['Industrial and scientific supplies'] = commission(industrial)
  values['Drugstore products'] = commission(drugstore)
  return [affiliateRows(group, 'JP', values)]
}

function brazil(text, [mercado]) {
  const { data, errors, meta } = Papa.parse(text, { header: true, delimiter: ';', skipEmptyLines: true })
  assert.ok(!errors.length && !meta.renamedHeaders, 'Malformed Brazilian program table')
  const row = one(data.filter((r) => r.id === 'mercado-livre'), mercado.id)
  assert.ok(row.brasil === 'BR' && row.fonte === mercado.url && row.segmento === 'Varejo')
  const [maximum] = capture(row.remuneracao, /^Até (\d+(?:,\d+)?)% nas vendas aprovadas;/)
  const value = commission(maximum)
  return [
    affiliateRows(mercado, 'BR', {
      'Retail marketplace': { value, detail: 'Up to ' + value + '% per approved sale. Individual listings may have different rates.' },
    }),
  ]
}

export const quoteFeeds = [
  feed('quote-market-mirror', 'DarkWorldCoder/market-mirror', 'benchmarks/launch_patterns.json',
    ['meta-superads-in-cpc', 'meta-superads-in-cpm', 'meta-superads-ph-cpm', 'meta-superads-ph-cpc'], marketMirror),
  feed('quote-studio-kit', '10210STUDIO/studio-kit', 'templates/studio/benchmarks/media-italia-2026-11.md',
    ['superads-it-cpm', 'superads-it-cpl', 'smec-search-2026', 'kiin-linkedin-2026'], studioKit),
  feed('quote-japan', 'suuchigakari/suuchigakari.github.io', 'docs/amazon_hikaku_master_list_v2.md',
    ['amazon-associates-jp-category-reference'], japan),
  feed('quote-brazil', 'brenoverdi/achadoradar', 'Programas-Brasil.csv',
    ['mercado-livre-br-commission-reference'], brazil),
]
