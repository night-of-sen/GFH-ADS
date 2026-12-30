import assert from 'node:assert/strict'

const article = 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12318213/'
const pdf = 'https://pmc-oa-opendata.s3.amazonaws.com/PMC12318213.1/pnas.2415324122.sapp.pdf'

// Preserve PDF labels, including separately encoded accents. Only whole
// country or territory campaigns can be identified with a market code.
const targets = new Map(Object.entries({
  'Antigua & Barbuda': 'AG', Anguilla: 'AI', 'American Samoa': 'AS', Aruba: 'AW',
  Barbados: 'BB', Bermuda: 'BM', 'Bonaire-Sint Eustatius-Saba': 'BQ', Bahamas: 'BS',
  'Belize (Cayes)': null, 'San Andr´ es and Providencia': null, 'Cape Verde': 'CV',
  'Curac ¸ao': 'CW', Dominica: 'DM', 'Dominican Republic': 'DO', Fiji: 'FJ',
  Micronesia: 'FM', Grenada: 'GD', Guadeloupe: 'GP', Guam: 'GU', 'Bay Islands (Honduras)': null,
  Haiti: 'HT', Jamaica: 'JM', Kiribati: 'KI', Comoros: 'KM', 'Saint Kitts and Nevis': 'KN',
  'Cayman Islands': 'KY', 'Saint Lucia': 'LC', 'Saint Martin (France)': 'MF',
  'Marshall Islands': 'MH', 'Northern Mariana Islands': 'MP', Martinique: 'MQ', Mauritius: 'MU',
  Maldives: 'MV', 'New Caledonia': 'NC', Nauru: 'NR', 'French Polynesia': 'PF',
  'Papua New Guinea': 'PG', 'Puerto Rico': 'PR', Palau: 'PW', 'R´ eunion': 'RE',
  'Solomon Islands': 'SB', Seychelles: 'SC', 'S˜ ao Tom´ e and Pr´ ıncipe': 'ST',
  'Sint Maarten (NL)': 'SX', 'Turks and Caicos': 'TC', Tonga: 'TO', 'Trinidad and Tobago': 'TT',
  Tuvalu: 'TV', 'Hawaii (US)': null, 'St. Vincent and the Gren.': 'VC',
  'Virgin Islands (UK)': 'VG', 'US Virgin Islands': 'VI', Vanuatu: 'VU', Samoa: 'WS',
  'Mayotte (France)': 'YT',
}))

function count(text) {
  assert.match(text, /^[1-9]\d{0,2}(?:,\d{3}){0,2}$/, 'Unexpected survey count')
  return Number(text.replaceAll(',', ''))
}

export function parseSurveyTable(page22, page23) {
  const first = [...page22]
  const second = [...page23]
  assert.deepEqual(first.splice(0, 11), [
    '6', 'Facebook Sampling Costs', 'Supplementary Table 6:',
    'Facebook ad cost and reach statistics by target', 'geography',
    'Country', 'Total Spend', 'Conversions', 'Link Clicks', 'Reach', 'Impressions',
  ])
  assert.deepEqual(first.splice(-3), ['3', 'Estimated only, lower bound.', '22'])
  assert.deepEqual(second.splice(-3), ['4', 'Estimated lower bound', '23'])
  const rows = []
  const seen = new Set()
  for (const [page, items] of [[22, first], [23, second]]) {
    while (items.length) {
      const i = items.findIndex((cell) => cell.startsWith('$'))
      assert.ok(i > 0 && i < 8, 'Expected a country and dollar spend')
      const name = items.splice(0, i).join(' ')
      assert.ok(targets.has(name) && !seen.has(name), 'Unknown or duplicate campaign ' + name)
      seen.add(name)
      const market = targets.get(name)
      const amount = items.shift()
      assert.match(amount, /^\$\d{1,5}\.\d{2}$/)
      const spend = Number(amount.slice(1))
      const conversions = count(items.shift())
      const clicks = count(items.shift())
      const reach = count(items.shift())
      // Both superscripts annotate reach alone. Never use reach as impressions.
      if (name === 'San Andr´ es and Providencia') assert.equal(items.shift(), '3')
      if (market === 'PR') assert.equal(items.shift(), '4')
      const impressions = count(items.shift())
      assert.ok(spend > 0 && conversions <= clicks && clicks <= impressions, 'Invalid delivery for ' + name)
      if (!market) continue
      const sample = { spend, clicks }
      const validImpressions = impressions >= reach
      if (validImpressions) sample.impressions = impressions
      const detail = 'USD ' + spend.toFixed(2) + ' spent for ' + clicks.toLocaleString('en-US') +
        ' link clicks' + (validImpressions ? ' and ' + impressions.toLocaleString('en-US') + ' impressions.'
          : '. CPM omitted because reported reach exceeds impressions.')
      const scope = { market, industry: 'Survey recruitment', sample, detail, table: pdf + '#page=' + page }
      rows.push({ ...scope, format: 'Facebook campaign · Link clicks', metric: 'CPC', value: Number((spend / clicks).toFixed(8)) })
      if (validImpressions) {
        rows.push({ ...scope, format: 'Facebook campaign · Impressions', metric: 'CPM',
          value: Number((spend * 1000 / impressions).toFixed(8)) })
      }
    }
    assert.equal(seen.size, page === 22 ? 28 : targets.size, 'Incomplete Facebook survey table')
  }
  return [{
    id: 'meta-survey-islands-2022', publisher: 'Mildenberger et al. · PNAS', platform: 'meta', archived: true,
    category: 'Paid ads', channel: 'Meta Ads', format: 'Facebook survey recruitment',
    period: 'Jun–Jul 2022', stat: 'Historical campaign cost', currency: 'USD',
    url: article, table: pdf + '#page=22', extra: 'https://doi.org/10.7910/DVN/YC97YF',
    notes: 'One research project used Facebook campaigns for survey recruitment. Each market is a campaign target. ' +
      'Timing varied by geography. Placements were not broken out. Table S6 reports dollar spend, interpreted as USD following the paper. ' +
      'CPC uses survey link clicks. CPM uses impressions only where they equal or exceed reach. ' +
      'These historical campaign costs may differ substantially from commercial campaigns.',
    rows,
  }]
}

async function load(read) {
  const bytes = await read()
  assert.ok(bytes instanceof Uint8Array && bytes.length < 6 * 1024 * 1024 &&
    new TextDecoder().decode(bytes.subarray(0, 5)) === '%PDF-', 'Invalid PNAS supplement')
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = getDocument({
    data: Uint8Array.from(bytes), disableFontFace: true, isEvalSupported: false,
    stopAtErrors: true, disableAutoFetch: true, disableStream: true,
    useSystemFonts: false, useWorkerFetch: false, verbosity: 0,
  })
  try {
    const doc = await task.promise
    assert.equal(doc.numPages, 57, 'Unexpected PNAS supplement edition')
    async function extract(n) {
      const page = await doc.getPage(n)
      const { items } = await page.getTextContent()
      page.cleanup()
      assert.ok(items.length < 750 && items.every((cell) => cell.str.length < 300), 'Unexpected PNAS page size')
      return items.map((cell) => cell.str.trim()).filter(Boolean)
    }
    const title = (await extract(1)).join(' ')
    assert.ok(title.includes('How publics in small-island states view climate change and international responses to it') &&
      title.includes('Matto Mildenberger') && title.includes('June 21, 2025'), 'Wrong PNAS supplement')
    return parseSurveyTable(await extract(22), await extract(23))
  } finally {
    await task.destroy()
  }
}

export const metaSurveyFeed = { file: 'meta-survey', url: pdf, binary: true, load }
