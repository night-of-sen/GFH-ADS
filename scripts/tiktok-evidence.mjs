import assert from 'node:assert/strict'

const palmerston = 'https://palmerston.nt.gov.au/system/files/uploads/meetings/2025-08/20250819%20-%20ORDINARY%20Council%20Agenda%20-%2019%20August%202025.pdf'
const brazil = 'https://www.gov.br/saude/pt-br/campanhas-da-saude/planos-de-midia/2026/vacinacao/relatorio-de-resultados-1o-semestre-de-2026/%40%40download/file'
const inspiration = 'https://ads.tiktok.com/business/'
const cases = {
  elrow: [inspiration + 'en/inspiration/elrox-nyba-tiktok-success-stories', '2026-12-18'],
  lavera: [inspiration + 'en-GB/inspiration/lavera-clinic-tiktok-success-story', '2025-05-14'],
  nonstop: [inspiration + 'en/inspiration/nonstop-entertainment-tiktok-success-stories?redirected=1', '2026-05-18'],
  ninja: [inspiration + 'en/inspiration/ninja-x-social-and-impact-tiktok-success-story', '2025-10-03'],
  maskun: [inspiration + 'en/inspiration/maskun-kalustetalo-tiktok-success-stories?redirected=1', '2026-04-22'],
  itforce: ['https://itforce.ua/en/cases/meta-ads-and-tiktok-for-a-sports-nutrition-brand-in-europe/', '2026-10-23'],
}
const one = (text, pattern) => {
  const matches = [...text.matchAll(pattern)]
  assert.equal(matches.length, 1, 'Missing or ambiguous campaign evidence')
  return matches[0].slice(1)
}
const positive = n => {
  const value = Number(n)
  assert.ok(value > 0 && Number.isFinite(value), 'Invalid campaign amount')
  return value
}
const count = n => {
  assert.match(n, /^[1-9]\d{0,2}(?:,\d{3})*$/)
  const value = positive(n.replaceAll(',', ''))
  assert.ok(Number.isSafeInteger(value))
  return value
}
const display = n => n.toLocaleString('en-US')
const total = (values, field) => values.reduce((sum, item) => sum + item[field], 0)
const tidy = s => s.replace(/\s+/gu, ' ').trim()
const tiktok = { platform: 'tiktok', channel: 'TikTok Ads', category: 'Paid ads' }

// Use reported campaign prices directly. Never derive spend from rounded
// views, reach, approximate click counts or a percentage improvement.
export function parseTikTokCase(html, id) {
  const [url, published] = cases[id]
  const dates = new Set([...html.matchAll(/"datePublished"\s*:\s*"(\d{4}-\d{2}-\d{2})T/g)].map(m => m[1]))
  assert.deepEqual([...dates], [published], 'Unexpected case study date')
  const text = tidy(html.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' '))
  const rows = []
  function add(market, industry, prices, sample, detail) {
    for (const [metric, price] of Object.entries(prices))
      rows.push({ market, industry, metric, value: positive(price), sample, detail })
  }
  const result = {
    ...tiktok, id: 'tiktok-' + id, url, table: url, currency: 'EUR',
    format: 'Campaign example', stat: 'Reported campaign cost', publisher: 'TikTok for Business',
    period: 'Case published ' + published + ' · exact campaign dates undisclosed',
    notes: 'Results for an individual advertiser in the stated target market. These campaign figures may differ substantially from market averages.',
    rows,
  }
  if (id === 'elrow') {
    assert.match(text, /elrow Málaga XXL/)
    assert.match(text, /campaign ran across Spain from 17 June to 22 August 2026/)
    const [purchase] = one(text, /cost per ticket purchase of just €(\d+\.\d{2})\./g)
    const [cpm, cpc] = one(text, /10\.5M impressions, over 115K clicks and 6\.77M video views\. With a CPM of just €(\d+\.\d{2}) and a CPC of €(\d+\.\d{2})\s*,/g)
    result.period = '17 Jun – 22 Aug 2026'
    add('ES', 'Live events', { CPM: cpm, CPC: cpc, CPA: purchase }, { campaigns: 1 },
      'elrow Málaga XXL ticket campaign across Spain. TikTok reports 10.5 million impressions and over 115,000 clicks. CPA is per ticket purchase.')
  } else if (id === 'lavera') {
    assert.match(text, /Lavera Clinic/)
    assert.match(text, /Targeting [^.]{1,100}in Riyadh/)
    const [clicks, cpc, cpm] = one(text, /Ramadan campaign achieved ([\d,]+) website clicks, a CPC of (\d+\.\d{2}) SAR, and a CPM of (\d+\.\d{2}) SAR\./g)
    result.currency = 'SAR'
    add('SA', 'Beauty services', { CPC: cpc, CPM: cpm }, { clicks: count(clicks) },
      'Lavera Clinic Ramadan promotion targeting Riyadh, Saudi Arabia. TikTok reports ' + clicks + ' website clicks.')
  } else if (id === 'nonstop') {
    assert.match(text, /Halloween in Sweden to build awareness for Hemmet/)
    const [low, clicks, cpc] = one(text, /reach campaign achieved a CPM as low as (\d+\.\d{2}) EUR[^.]*\. The campaign also generated ([\d,]+) clicks [^.]*?with a CPC of (\d+\.\d{2}) EUR/g)
    add('SE', 'Film distribution', { CPC: cpc }, { clicks: count(clicks) },
      'NonStop Entertainment reported ' + clicks + ' clicks to a cinema page during the Swedish Halloween campaign.')
    add('SE', 'Film distribution', { CPM: low }, { campaigns: 1 },
      'Lowest CPM reported for the reach campaign. Do not apply it to all impressions across both campaigns.')
    rows.at(-1).stat = 'Lowest observed reach campaign CPM'
  } else if (id === 'maskun') {
    assert.match(text, /campaign ran from November to December 2025, [^.]{0,200}targeting TikTok users in Finland\./)
    const [clicks, cpc] = one(text, /Maskun Kalustetalo was a resounding success, generating ([\d,]+) link clicks at a cost per click of €(\d+\.\d{2}) /g)
    result.period = 'Nov–Dec 2025'
    add('FI', 'Furniture retail', { CPC: cpc }, { clicks: count(clicks) },
      'Maskun Kalustetalo holiday campaign in Finland. TikTok recorded ' + clicks + ' link clicks.')
  } else if (id === 'ninja') {
    assert.match(text, /Ninja Italy/)
    assert.match(text, /campaign was launched in Italy/)
    const [cpc] = one(text, /average cost-per-link click of just €(\d+\.\d{2})\s*\./g)
    add('IT', 'Kitchen appliances', { CPC: cpc }, { campaigns: 1 },
      'Ninja appliance promotion in Italy. The reported mean is per link click. The approximate CPM was excluded.')
  } else {
    result.publisher = 'ITForce'
    result.format = 'Sales objective'
    const [segment] = one(text, /TikTok results Two campaigns were launched on 3 September, for the Czech Republic and Germany\. (.{1,1200}?) Optimising ads in the German campaign/g)
    const [czCpm, czClicks, czCpc] = one(segment, /ITF_Sales CZ [^.]+brought no purchases\. Over its lifetime it received [\d,]+ views \(CPM €(\d+\.\d{2})\) and ([\d,]+) clicks \(CPC €(\d+\.\d{2})\)/g)
    const [sales, purchase, deCpm, deClicks, deCpc] = one(segment, /ITF_Sales DE [^.]+\. We recorded (\d+) sales with an average cost per purchase \(CPA\) of €(\d+\.\d{2})\. The campaign received [\d,]+ views \(CPM €(\d+\.\d{2})\) and ([\d,]+) clicks \(CPC €(\d+\.\d{2})\)/g)
    add('CZ', 'Sports nutrition', { CPM: czCpm, CPC: czCpc }, { clicks: count(czClicks) },
      'ITForce reported ' + czClicks + ' clicks in its Czech sales campaign. No purchases were recorded.')
    add('DE', 'Sports nutrition', { CPM: deCpm, CPC: deCpc, CPA: purchase },
      { clicks: count(deClicks), purchases: count(sales) },
      'ITForce reported ' + deClicks + ' clicks and ' + sales + ' purchases for its German sales campaign.')
  }
  return [result]
}

// These two public-sector reports disclose media spend and delivered counts.
// Keep the original currency, channel, placement, date and actual denominator.
function campaign(scope, industry, market, sample) {
  const { spend, clicks, impressions } = sample
  assert.ok(clicks <= impressions && spend > 0 && clicks > 0)
  const detail = display(impressions) + ' impressions, ' + display(clicks) + ' clicks and ' +
    scope.currency + ' ' + display(spend) + ' in reported media spend.'
  const row = { market, industry, sample, detail }
  return {
    ...scope, category: 'Paid ads', stat: 'Effective campaign cost',
    notes: scope.notes + ' CPC uses delivered spend divided by clicks. CPM uses the same spend per 1,000 impressions.',
    rows: [
      { ...row, metric: 'CPC', value: Number((spend / clicks).toFixed(8)) },
      { ...row, metric: 'CPM', value: Number((1000 * spend / impressions).toFixed(8)) },
    ],
  }
}

export function parsePalmerston(pages) {
  assert.match(pages[167], /2025 Palmerston Youth Festival marketing campaign.*Palmerston and the greater Darwin region\. Promotion began in May.*throughout June and July/)
  assert.match(pages[168], /CHANNEL IMPRESSIONS\* VIEWS\*\* CLICKS\*\*\* CLICK- THROUGH RATE\*\*\*\* MEDIA SPEND/)
  const data = ['In-app Gaming', 'YouTube', 'TikTok', 'Total'].map(label => {
    const [impressions, views, clicks, spend] = one(pages[168], new RegExp(label + ' ([0-9,]+) ([0-9,]+) ([0-9,]+) [0-9.]+% \\$([0-9,]+)', 'g'))
    return { impressions: count(impressions), views: count(views), clicks: count(clicks), spend: count(spend) }
  })
  const totals = data.pop()
  for (const field of Object.keys(totals)) assert.equal(total(data, field), totals[field], 'Council media totals changed')
  const [, youtube, tik] = data
  const [impressions, views, clicks, cpm, cpc] = one(pages[169],
    /Impressions ([\d,]+) Views \(100%\) ([\d,]+) Clicks ([\d,]+) CTR [\d.]+% CPM = \(total spend per thousand\) \$(\d+) Cost per click \(CPC\) \$(\d+\.\d{2})/g)
  assert.ok(pages[169].includes('Paid TikTok ads') && count(impressions) === tik.impressions &&
    count(views) === tik.views && count(clicks) === tik.clicks && Math.round(1000 * tik.spend / tik.impressions) === Number(cpm) &&
    (tik.spend / tik.clicks).toFixed(2) === cpc, 'Council TikTok breakdown changed')
  const scope = {
    url: palmerston, table: palmerston + '#page=168', publisher: 'City of Palmerston',
    format: 'Video ads', currency: 'AUD', period: 'May–Jul 2025 campaign · exact placement dates undisclosed',
    notes: 'Palmerston Youth Festival promotion in the greater Darwin region of Australia. Paid activity only. This is a local campaign sample.',
  }
  return [
    campaign({ ...scope, ...tiktok, id: 'palmerston-tiktok' }, 'Live events', 'AU', tik),
    campaign({ ...scope, platform: 'youtube', channel: 'YouTube Ads', id: 'palmerston-youtube' }, 'Live events', 'AU', youtube),
  ]
}

function brInteger(text) {
  return count(text.replaceAll('.', ','))
}
function centavos(text) {
  assert.match(text, /^[1-9]\d{0,2}(?:\.\d{3})*,\d{2}$/)
  return brInteger(text.split(',')[0]) * 100 + Number(text.slice(-2))
}

export function parseBrazil(pages) {
  assert.match(pages[1], /CAMPANHA DE VACINAÇÃO 2026 - 1º SEMESTRE.*18\/09\/2026/)
  const [table] = one(pages[14], /RESUMO PROGRAMAÇÃO DE INTERNET RESULTADOS VEICULADOS (GOOGLE REDES SOCIAIS .*?) VALOR 94,5% VEICULADO /g)
  assert.match(table, /PLANEJADO VEICULADO .*Impressões Cliques .*VALOR 94,5% APROVADO/)
  const [records, footer] = table.split(' TOTAL - REDES SOCIAIS ')
  const [totalCost, totalImpressions, totalClicks] = one(footer,
    /^[\d.]+ [\d.,]+ R\$ [\d.]+ ([\d.,]+) R\$ ([\d.]+) ([\d.]+) /g)
  const channels = {
    GOOGLE: ['Google Ads', 'google'], META: ['Meta Ads', 'meta'], TIKTOK: ['TikTok Ads', 'tiktok'],
    KWAI: ['Kwai Ads'], PINTEREST: ['Pinterest Ads', 'pinterest'],
  }
  const expected = new Set(['GOOGLE-CPV', 'META-CPM', 'META-CPE', 'META-CPV', 'TIKTOK-CPM', 'KWAI-CPM', 'PINTEREST-CPM'])
  const actual = records.split(/ (?=[A-Z]+ REDES SOCIAIS NACIONAL )/).map(line => {
    // After the buying model, skip the contracted volume and approved
    // amount. The second period and amount are the delivered media figures.
    const [network, model, start, end, cost, views, hits] = one(line,
      /^([A-Z]+) REDES SOCIAIS NACIONAL (?:DE 25\/03 A 31\/05|-) (CPM|CPE|CPV) (?:[\d.]+ [\d.,]+ R\$ )?DE (\d\d\/\d\d) A (\d\d\/\d\d) [\d.]+ ([\d.,]+) R\$ ([\d.]+) ([\d.]+)(?: [\d.]+){0,2}$/g)
    assert.ok(expected.delete(network + '-' + model), 'Unexpected Brazil social placement')
    assert.ok(pages[13].includes(line.slice(0, line.lastIndexOf('R$') + 2)), 'Brazil media schedule disagrees')
    const dates = { '26/03': '26 Mar', '27/03': '27 Mar', '01/04': '1 Apr', '31/05': '31 May', '25/04': '25 Apr' }
    assert.ok(['26/03', '27/03', '01/04'].includes(start) && ['25/04', '31/05'].includes(end))
    return {
      network, model, period: dates[start] + ' – ' + dates[end] + ' 2026',
      cents: centavos(cost), impressions: brInteger(views), clicks: brInteger(hits),
    }
  })
  assert.ok(!expected.size && total(actual, 'cents') === centavos(totalCost) &&
    total(actual, 'impressions') === brInteger(totalImpressions) && total(actual, 'clicks') === brInteger(totalClicks),
    'Brazil social results do not reconcile')
  return actual.map(({ network, model, period, cents, impressions, clicks }) => {
    const [channel, platform] = channels[network]
    return campaign({
      id: 'brazil-vaccination-' + network.toLowerCase() + '-' + model.toLowerCase(),
      channel, ...(platform && { platform }), currency: 'BRL', period,
      publisher: 'Brazilian Ministry of Health', url: brazil, table: brazil + '#page=14',
      format: 'Social campaign · ' + model + ' buying model',
      notes: 'National Brazilian public information campaign. Costs use the ministry’s delivered amount on its 94.5% basis and the results columns. ' +
        'The purchase model was ' + model + '. The two effective rates describe this placement only.',
    }, 'Public health communications', 'BR', { spend: cents / 100, impressions, clicks })
  })
}

function documentFeed(file, url, size, pageCount, numbers, parse) {
  return {
    file, url, binary: true,
    async load(read) {
      const bytes = await read()
      assert.ok(bytes instanceof Uint8Array && bytes.length <= size * 1024 * 1024 &&
        new TextDecoder().decode(bytes.subarray(0, 5)) === '%PDF-', 'Unexpected campaign PDF')
      // No rendering, embedded scripts, external resources or form actions.
      const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
      const task = getDocument({
        data: Uint8Array.from(bytes), disableFontFace: true, isEvalSupported: false,
        disableAutoFetch: true, disableStream: true, useSystemFonts: false, useWorkerFetch: false,
        stopAtErrors: true, verbosity: 0,
      })
      try {
        const pdf = await task.promise
        assert.equal(pdf.numPages, pageCount, 'Unexpected campaign report edition')
        const pages = {}
        for (const n of numbers) {
          const page = await pdf.getPage(n)
          const { items } = await page.getTextContent()
          assert.ok(items.length < 5000, 'Campaign table too large')
          pages[n] = tidy(items.map(i => i.str).join(' '))
          assert.ok(pages[n].length <= 35000, 'Campaign page too long')
          page.cleanup()
        }
        return parse(pages)
      } finally {
        await task.destroy()
      }
    },
  }
}

export const tiktokEvidenceFeeds = [
  documentFeed('tiktok-palmerston', palmerston, 40, 205, [167, 168, 169], parsePalmerston),
  documentFeed('tiktok-brazil-health', brazil, 3, 32, [1, 13, 14], parseBrazil),
  ...Object.entries(cases).map(([id, [url]]) => ({
    file: 'tiktok-' + id, url, load: async read => parseTikTokCase(await read(), id),
  })),
]
