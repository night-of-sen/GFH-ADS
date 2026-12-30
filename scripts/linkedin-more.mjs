import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

const jp = 'https://www.it-comm.co.jp/case/202410201500'
const cz = 'https://www.effie.cz/app/uploads/2022/11/siemensvyvojar.cz-reportkampanezabrezen-cerven2022.pdf'
const synter = 'https://synterai.com/blog/chatgpt-ads-real-data'
const zoopa = 'https://zoopa.es/en/geo-ai-visibility/chatgpt-ads-experiment-1124-euros/'
const historical = { category: 'Paid ads', archived: true, referenceOnly: true, stat: 'Historical campaign cost' }
const linkedin = { ...historical, platform: 'linkedin', channel: 'LinkedIn Ads' }
const chat = { ...historical, channel: 'ChatGPT Ads' }
const clean = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ')
  .replaceAll('&amp;', '&').replace(/\s+/g, ' ').trim()

function page(html, scope) {
  const body = html.replace(/<!--[\s\S]*?-->|<(script|style|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
  const text = clean(body)
  for (const phrase of scope) assert.ok(text.includes(phrase), 'Campaign scope changed: ' + phrase)
  function table(columns) {
    const matches = [...body.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)].map(([, block]) =>
      [...block.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(([, row]) =>
        [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([, cell]) => clean(cell))))
      .filter(([header]) => header?.join('|') === columns)
    assert.equal(matches.length, 1, 'Missing or duplicate campaign table')
    const [[header, ...rows]] = matches
    assert.ok(rows.every((row) => row.length === header.length), 'Truncated campaign row')
    return rows
  }
  return { text, table }
}

async function japan(read) {
  const { text } = page(await read(), ['2024/10/20', 'LinkedInのドキュメント広告を国内において展開',
    '製造会社様', '実施した結果とファインディング'])
  const prices = [...text.matchAll(/結果 コンバージョン率\(CV率\): 約2\.2% リード単価: 約(\d+(?:\.\d+)?)万円/g)]
  assert.equal(prices.length, 1, 'Missing or ambiguous JPY cost per lead')
  const value = Number(prices[0][1]) * 10000
  assert.ok(Number.isSafeInteger(value) && value > 0)
  return [{
    ...linkedin, id: 'linkedin-jp-itc-2024', currency: 'JPY', url: jp, table: jp, publisher: 'IT Communications',
    period: 'Reported 20 Oct 2024 · campaign dates undisclosed', format: 'Document ads',
    stat: 'Approximate reported campaign CPL',
    notes: 'A manufacturer targeted a list of companies and job functions in Japan. The agency reports a rounded cost per lead in units of 10,000 yen. Spend, lead count and campaign dates were not disclosed.',
    rows: [{ market: 'JP', industry: 'Manufacturing', metric: 'CPL', value, detail: 'Approximate CPL from one Japanese campaign.' }],
  }]
}

// The LinkedIn dashboard on page 8 is an embedded image. Pin the exact file
// reviewed against the accompanying Effie case study. Any change needs review.
async function czechia(read) {
  const data = await read()
  assert.ok(data instanceof Uint8Array)
  const digest = createHash('sha256').update(data).digest('hex')
  assert.equal(digest, '40e33a9e176e1b691e6c61b6118ffaa2bf9bbb82c1e56eb2b37b521f7bbe1bb6',
    'Siemens dashboard changed. Review the campaign scope and page 8 again.')
  const spend = 1341.43
  const impressions = 1318597
  return [{
    ...linkedin, id: 'linkedin-cz-siemens-2022', currency: 'EUR', verification: 'evidence',
    url: 'https://www.effie.cz/vysledky-effie/rocnik-2022/budeme-si-rozumet/',
    table: cz + '#page=8', publisher: 'ANT studio · Effie Czech Republic',
    format: 'Text ads · Website traffic', period: 'Mar–Jun 2022', sourceSha256: digest,
    notes: 'Siemens Advanta targeted experienced developers in Prague, Brno and Plzeň. CPM uses the LinkedIn dashboard on page 8. Its spend and 635 clicks disagree with the CPC in the narrative, so CPC is omitted. Each refresh checks the reviewed PDF for changes.',
    rows: [{ market: 'CZ', industry: 'Technology recruitment', metric: 'CPM',
      sample: { spend, impressions }, value: Number((1000 * spend / impressions).toFixed(8)),
      detail: 'EUR 1,341.43 spent for 1,318,597 impressions. Manually verified dashboard.' }],
  }]
}

function count(value) {
  assert.match(value, /^[1-9]\d{0,2}(?:,\d{3}){0,2}$/)
  return Number(value.replaceAll(',', ''))
}

function price(value, symbol) {
  assert.equal(value[0], symbol)
  assert.match(value.slice(1), /^(?:0|[1-9]\d{0,2}(?:,\d{3})*)\.\d{2}$/)
  const amount = Number(value.slice(1).replaceAll(',', ''))
  assert.ok(amount > 0)
  return amount
}

function sample(symbol, cost, views, visits, cpc, cpm) {
  const spend = price(cost, symbol)
  const impressions = count(views)
  const clicks = count(visits)
  assert.ok(clicks <= impressions)
  assert.ok(Math.abs(price(cpc, symbol) - spend / clicks) <= 0.00500001, 'CPC mismatch')
  if (cpm) assert.ok(Math.abs(price(cpm, symbol) - spend * 1000 / impressions) <= 0.00500001, 'CPM mismatch')
  return { spend, impressions, clicks }
}

function checkTotal(items, total) {
  for (const key of ['spend', 'impressions', 'clicks']) {
    const scale = key === 'spend' ? 100 : 1
    const sum = items.reduce((s, row) => s + Math.round(row[key] * scale), 0)
    assert.equal(sum, Math.round(total[key] * scale), 'Campaign totals disagree for ' + key)
  }
}

function rates(market, industry, sample, currency, precision) {
  const { spend, impressions, clicks } = sample
  const detail = currency + ' ' + spend.toFixed(2) + ' spent for ' + impressions.toLocaleString('en-US') +
    ' impressions and ' + clicks.toLocaleString('en-US') + ' clicks.' + (clicks < 30 ? ' Small sample.' : '')
  return [['CPC', spend / clicks], ['CPM', 1000 * spend / impressions]].map(([metric, value]) => ({
    market, industry, sample, detail, metric, value: Number(value.toFixed(precision)),
  }))
}

async function synterData(read) {
  const { table } = page(await read(), ['our own OpenAI Ads account', 'June 2 to June 10, 2026',
    'separate campaigns per country: US, UK, Canada, Australia, New Zealand',
    'expanded to the other four markets on June 7', 'Spend figures are USD'])
  const raw = table('Market|Impressions|Clicks|CTR|CPC|CPM|Spend')
  assert.deepEqual(raw.map(([name]) => name), ['US', 'UK', 'Canada', 'Australia', 'New Zealand', 'Total'])
  const observations = raw.map(([, views, visits, , cpc, cpm, cost]) => sample('$', cost, views, visits, cpc, cpm))
  const total = observations.pop()
  checkTotal(observations, total)
  const markets = ['US', 'GB', 'CA', 'AU', 'NZ']
  return ['US', 'expansion'].map((group, i) => ({
    ...chat, id: 'chatgpt-synter-2026-' + group.toLowerCase(), url: synter, table: synter,
    currency: 'USD', publisher: 'Synter', format: 'Single-country ads', period: i ? '7–10 Jun 2026' : '2–10 Jun 2026',
    notes: 'One advertiser tested separate country campaigns. Synter exported its own OpenAI Ads account on 11 June 2026. CPC and CPM are checked against spend and delivery. The expansion markets started on 7 June. Small samples can vary substantially.',
    rows: markets.flatMap((code, k) => Boolean(i) === Boolean(k)
      ? rates(code, 'Marketing software', observations[k], 'USD', 2) : []),
  }))
}

async function zoopaData(read) {
  const { table } = page(await read(), ['5 and 15 October 2026', 'OpenAI Ads Manager', 'Clicks objective',
    'four ChatGPT Ads campaigns in Spain'])
  const targeting = table('Campaign|Landing page|Country setting|UTM tagging')
  const raw = table('Campaign|Spend|Impressions|Clicks|CTR|CPC|Sessions|Leads')
  assert.deepEqual(targeting.map((r) => r[2]), ['All countries', 'Spain', 'Spain', 'Spain'])
  const names = targeting.map(([name]) => name)
  assert.equal(new Set(names).size, 4)
  assert.deepEqual(raw.map(([name]) => name), [...names, 'The three campaigns in Spain', 'Total'])
  const items = raw.map(([, cost, views, visits, , cpc]) => sample('€', cost, views, visits, cpc))
  const total = items.pop()
  const spain = items.pop()
  checkTotal(items, total)
  checkTotal(items.slice(1), spain)
  return [{
    ...chat, id: 'chatgpt-zoopa-es-2026', url: zoopa, table: zoopa, currency: 'EUR',
    publisher: 'Zoopa', period: '5–15 Oct 2026', format: 'Clicks objective',
    notes: 'Zoopa tested advertising its own services. The rates divide spend by clicks or by thousands of impressions across the three campaigns targeting Spain. The separate worldwide campaign and estimated analytics sessions are excluded.',
    rows: rates('ES', 'Marketing services', spain, 'EUR', 8),
  }]
}

export const linkedinMoreFeeds = [
  { file: 'linkedin-jp', url: jp, load: japan },
  { file: 'linkedin-cz', url: cz, binary: true, mode: 'evidence', load: czechia },
  { file: 'chatgpt-synter', url: synter, load: synterData },
  { file: 'chatgpt-zoopa', url: zoopa, load: zoopaData },
]
