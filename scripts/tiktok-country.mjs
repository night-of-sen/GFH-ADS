import assert from 'node:assert/strict'

const study = 'https://www.marketingnews.es/siteresources/files/1709/35.pdf'
const countries = new Map([
  ['Estados Unidos', 'US'], ['Canadá', 'CA'], ['Malasia', 'MY'], ['Colombia', 'CO'],
  ['Francia', 'FR'], ['Suiza', 'CH'], ['México', 'MX'], ['Italia', 'IT'], ['Perú', 'PE'],
  ['Chile', 'CL'], ['España', 'ES'], ['Ecuador', 'EC'], ['Sudáfrica', 'ZA'], ['Indonesia', 'ID'],
])
const objectives = new Map([
  ['Visualizaciones de vídeo', 'Video views'], ['Interacción con la comunidad', 'Community interaction'],
  ['Promoción de App', 'App promotion'], ['Tráfico', 'Traffic'],
  ['Generación de oportunidades de venta', 'Lead generation'], ['Venta de producto', 'Product sales'],
  ['Conversiones en la web', 'Website conversions'], ['Alcance', 'Reach'],
])
const base = {
  category: 'Paid ads', channel: 'TikTok Ads', platform: 'tiktok',
  format: 'Mixed ad formats', currency: 'USD', publisher: 'Metricool', url: study,
  period: '1 Dec 2023 – 29 Feb 2024',
}
const context = 'Historical campaign sample covering 5,037 campaigns across 730 accounts worldwide. ' +
  'Metricool converted amounts to USD. The date of a later source check does not change the study period. '
const clean = s => s.replace(/\s+/gu, ' ').trim()

// Each table has a reviewed set of labels. Do not interpret a campaign
// objective as a national average or infer a missing cell from another metric.
function readTable(text, labels, build, suffix) {
  const seen = new Set()
  const rows = []
  let rest = text.trim()
  while (rest) {
    const entry = /^([\p{L} ]{1,45}): (\d{1,4}(?:,\d{1,5})?)\s*\$/u.exec(rest)
    assert.ok(entry && labels.has(entry[1]) && !seen.has(entry[1]), 'Unexpected Metricool table label')
    const price = Number(entry[2].replace(',', '.'))
    assert.ok(price > 0 && Number.isFinite(price), 'Invalid Metricool value')
    rest = rest.slice(entry[0].length)
    assert.ok(rest.startsWith(suffix), 'Unexpected Metricool unit')
    rest = rest.slice(suffix.length).trim()
    seen.add(entry[1])
    rows.push(build(labels.get(entry[1]), price))
  }
  assert.equal(seen.size, labels.size, 'Missing Metricool rows')
  return rows
}

export function parseMetricoolPages(pages) {
  const page = number => {
    const text = clean(pages[number] || '')
    const title = 'Estudio TikTok Ads 2024 ' + (number - 1) + ' '
    assert.ok(text.startsWith(title), 'Unexpected Metricool page')
    return text.slice(title.length)
  }
  const sample = page(4)
  assert.match(sample, /730 cuentas y 5\.037 campañas publicitarias/)
  assert.match(sample, /desde el 1 de diciembre de 2023 hasta el 29 de febrero de 2024/)
  assert.match(page(5), /conversión a dólares americanos de todas las divisas/)
  assert.match(page(21), /^CPC medio por país /)
  const cpm = page(25)
  assert.match(cpm, /^CPM medio por país /)
  const delimiter = ' por mil impresiones. '
  assert.equal(cpm.split(delimiter).length, 2, 'Unexpected country CPM introduction')
  const markets = (metric, number, text) => {
    const labels = new Map(countries)
    if (metric === 'CPC') labels.delete('Indonesia')
    return {
      ...base, id: 'tiktok-metricool-2024-' + metric.toLowerCase(), table: study + '#page=' + number,
      stat: 'Reported mean ' + metric + ' by country',
      notes: context + 'Country sample sizes and weighting were not disclosed. Rates cover mixed campaign objectives.',
      rows: readTable(text, labels, (market, value) => ({
        market, value, metric, industry: 'Industry unspecified',
        ...(metric === 'CPC' && ['US', 'IT'].includes(market) && {
          detail: 'Metricool flagged this high country average. The overall study mean was USD 0.22 per click.',
        }),
      }), ''),
    }
  }
  const byObjective = page(23)
  assert.match(byObjective, /^Datos del CPM por campaña /)
  const start = byObjective.indexOf('Visualizaciones de vídeo:')
  assert.ok(start > 0, 'Missing objective table')
  return [
    markets('CPC', 22, page(22)),
    markets('CPM', 25, cpm.split(delimiter)[1]),
    {
      ...base, id: 'tiktok-metricool-2024-objective', table: study + '#page=23',
      stat: 'Reported mean CPM by campaign objective',
      notes: context + 'These objectives combine all markets. Each price is per 1,000 impressions, regardless of the campaign goal.',
      rows: readTable(byObjective.slice(start), objectives, (format, value) => ({
        market: 'Global', industry: 'Industry unspecified', metric: 'CPM', value, format: format + ' objective',
      }), ' por mil impresiones'),
    },
  ]
}

async function readMetricool(bytes) {
  assert.ok(bytes instanceof Uint8Array && bytes.length <= 4 * 1024 * 1024 &&
    new TextDecoder().decode(bytes.subarray(0, 5)) === '%PDF-', 'Invalid Metricool PDF')
  // Parse in-memory page text only. Do not render, evaluate scripts or follow
  // any embedded links, attachments, actions or external font references.
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = getDocument({
    data: Uint8Array.from(bytes), disableFontFace: true, isEvalSupported: false,
    stopAtErrors: true, disableAutoFetch: true, disableStream: true,
    useSystemFonts: false, useWorkerFetch: false, verbosity: 0,
  })
  try {
    const pdf = await task.promise
    assert.equal(pdf.numPages, 32, 'Unexpected Metricool edition')
    const pages = {}
    for (const n of [4, 5, 21, 22, 23, 25, 32]) {
      const page = await pdf.getPage(n)
      const content = await page.getTextContent()
      assert.ok(content.items.length < 2000, 'Oversized Metricool page')
      pages[n] = content.items.map(x => x.str).join(' ')
      assert.ok(pages[n].length < 16000, 'Oversized Metricool text')
      page.cleanup()
    }
    assert.match(pages[32], /metricool\.com\/es\/estudio-tiktok-ads/)
    return parseMetricoolPages(pages)
  } finally {
    await task.destroy()
  }
}

const article = 'https://socialsciencedatalab.mzes.uni-mannheim.de/article/tiktok/'
const spendTable = article + 'table2_new/index.html'

function count(s) {
  assert.match(s, /^[1-9]\d{0,2}(?:,\d{3})*$/)
  return Number(s.replaceAll(',', ''))
}

// Table 2 is a static Word export with a merged first column. Reconcile all
// records to both its footer and the totals in the accompanying research note.
export function parseRecruitmentTable(bytes) {
  assert.ok(bytes instanceof Uint8Array && bytes.length < 512 * 1024, 'Unexpected Methods Bites table size')
  const html = new TextDecoder('windows-1252').decode(bytes)
  assert.match(html, /charset=windows-1252/i)
  const rows = [...html.matchAll(/<tr\b[\s\S]*?<\/tr>/gi)].map(match =>
    [...match[0].matchAll(/<td\b[\s\S]*?<\/td>/gi)].map(cell => clean(cell[0].replace(/<[^>]+>/g, ''))))
  assert.equal(rows.length, 17, 'Incomplete Methods Bites data')
  assert.equal(rows.shift().join('|'), 'Ad Group|Ad|Impression|Reach|Clicks|CTR|Cost|CPC|Video views')
  const totals = rows.pop()
  assert.ok(totals[0] === 'Total' && totals[2] === '205,071' && totals[4] === '3,603' &&
    totals[6] === '387.48', 'Study totals changed')
  const data = new Map()
  const unique = new Set()
  for (const [i, row] of rows.entries()) {
    const group = ['DE2', 'DE1', 'UK'][Math.floor(i / 5)]
    if (i % 5 === 0) assert.equal(row.shift(), group)
    assert.equal(row.length, 8)
    const [key, views, , clicks, , cost] = row
    assert.ok(/^(MI1|RF[12]|YD[12])/.test(key) && key.slice(3) === group && !unique.has(key), 'Invalid ad group')
    unique.add(key)
    const market = group === 'UK' ? 'GB' : 'DE'
    const item = data.get(market) ?? { cents: 0, impressions: 0, clicks: 0, ads: 0 }
    assert.match(cost, /^\d{1,3}\.\d{2}$/)
    item.cents += Number(cost.replace('.', ''))
    item.impressions += count(views)
    item.clicks += count(clicks)
    item.ads++
    data.set(market, item)
  }
  const sum = key => [...data.values()].reduce((acc, item) => acc + item[key], 0)
  assert.ok(sum('cents') === 38748 && sum('impressions') === 205071 && sum('clicks') === 3603,
    'Ad totals disagree with the published study')
  return [{
    id: 'tiktok-methods-bites-2022', category: 'Paid ads', platform: 'tiktok', channel: 'TikTok Ads',
    format: 'Traffic objective', period: '6–9 Aug 2022', publisher: 'Methods Bites, University of Mannheim',
    url: article, table: spendTable, currency: 'EUR', stat: 'Historical campaign cost',
    notes: 'Bielefeld University conducted one short survey recruitment campaign. These figures describe that campaign only. ' +
      'Table 2 reports spend, impressions and clicks for 15 ads in three ad groups. ' +
      'Across ads targeting the same country, CPC equals total spend divided by clicks and CPM equals 1,000 times spend divided by impressions.',
    rows: [...data].flatMap(([market, { cents, impressions, clicks, ads }]) => {
      const spend = cents / 100
      const scope = {
        market, industry: 'Survey recruitment', sample: { ads, spend, impressions, clicks },
        detail: ads + ' ads. EUR ' + spend.toFixed(2) + ' spent for ' + impressions.toLocaleString('en-US') +
          ' impressions and ' + clicks.toLocaleString('en-US') + ' clicks.',
      }
      return [
        { ...scope, metric: 'CPC', value: Number((spend / clicks).toFixed(8)) },
        { ...scope, metric: 'CPM', value: Number((spend * 1000 / impressions).toFixed(8)) },
      ]
    }),
  }]
}

export const tiktokCountryFeeds = [
  { file: 'tiktok-metricool', url: study, binary: true, load: async read => readMetricool(await read()) },
  { file: 'tiktok-methods-bites', url: spendTable, binary: true, load: async read => parseRecruitmentTable(await read()) },
]
