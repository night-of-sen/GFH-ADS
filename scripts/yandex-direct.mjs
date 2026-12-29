import assert from 'node:assert/strict'

const url = 'https://yandex.com/support/direct/en/products-cpm-campaign-frontpage/min-bid'
const currencies = ['KZT', 'BYN', 'USD', 'EUR', 'CHF', 'TRY']
const format = 'Yandex Browser new tab'
const regions = [
  ['Moscow and Moscow region', 'RU'],
  ['Russia (without Moscow and Moscow region)', 'RU'],
  ['Belarus', 'BY'],
  ['Kazakhstan', 'KZ'],
  ['Other countries', 'Other countries'],
]

const plain = (html) => html.replace(/<[^>]*>/g, ' ')
  .replace(/&nbsp;|&#160;|&#xa0;/gi, ' ').replace(/\s+/g, ' ').trim()

// Only the second, non-ruble table is specific to this placement. The first
// combines the search page, devices and seasonal RUB quotes.
function browserPrices(html) {
  const page = html.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  const matches = [...page.matchAll(/<table\b[^>]*\bid=["']currency["'][^>]*>([\s\S]*?)<\/table>/gi)]
  assert.equal(matches.length, 1, 'Missing or duplicate Yandex payment currency table')
  const [table] = matches
  assert.ok(plain(page.slice(0, table.index)).endsWith('Bid or CPM on a new Yandex Browser tab'),
    'Unexpected Yandex placement')
  assert.ok(plain(page.slice(table.index + table[0].length)).startsWith('All amounts do not include VAT.'),
    'Check Yandex VAT treatment')
  assert.doesNotMatch(table[1], /\b(?:rowspan|colspan)\s*=/i)
  const [head, ...rows] = [...table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map(([, row]) => [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([, cell]) => plain(cell)))
  assert.deepEqual(head, ['Payment currency', ...regions.map(([label]) => label)], 'Yandex regions changed')
  const prices = new Map()
  for (const [currency, ...costs] of rows) {
    assert.ok(currencies.includes(currency) && !prices.has(currency), 'Unknown or duplicate Yandex currency')
    assert.equal(costs.length, regions.length, 'Incomplete Yandex regions')
    prices.set(currency, costs.map((raw) => {
      assert.match(raw, /^\d{1,7}(?:\.\d{1,4})?$/, 'Unexpected Yandex CPM')
      assert.ok(Number(raw) > 0, 'Missing Yandex bid floor')
      return Number(raw)
    }))
  }
  assert.equal(prices.size, currencies.length, 'Missing Yandex payment currency')
  return prices
}

export const yandexFeed = {
  file: 'yandex-direct', url,
  async load(read) {
    const prices = browserPrices(await read())
    return currencies.map((currency) => ({
      id: 'yandex-direct-browser-' + currency.toLowerCase(),
      channel: 'Yandex Direct', platform: 'yandex', category: 'Paid ads',
      format, period: 'Undated rate card', publisher: 'Yandex Direct',
      url, table: url + '#currency', stat: 'Minimum bid', currency,
      notes: 'Minimum CPM for new-tab banners before VAT. Yandex lists separate rates by payment currency. When a campaign covers several regions, the highest applicable floor applies. Other countries excludes Russia, Belarus and Kazakhstan.',
      rows: regions.map(([label, market], i) => ({
        market, industry: 'All industries', metric: 'CPM', value: prices.get(currency)[i],
        ...(market === 'RU' && { format: format + ' · ' + label }),
      })),
    }))
  },
}
