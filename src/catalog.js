import core from '../data-core.json' with { type: 'json' }
import regional from '../data-regional.json' with { type: 'json' }
import networks from '../data-networks.json' with { type: 'json' }
import affiliate from '../data-affiliate.json' with { type: 'json' }
import publishers from '../data-publishers.json' with { type: 'json' }

const names = new Intl.DisplayNames(['en'], { type: 'region' })
export const country = (code) => (code === 'HK' ? 'Hong Kong' : names.of(code))
export const billing = {
  CPC: 'Cost per click',
  CPM: 'Cost per thousand impressions',
  CPA: 'Cost per action',
  CPL: 'Cost per lead',
  CPS: 'Cost per sale',
  CPV: 'Cost per view',
  CPI: 'Cost per install',
  CPE: 'Cost per engagement',
  CPT: 'Cost per tap',
  oCPM: 'Optimized CPM',
  oCPC: 'Optimized CPC',
}
export const isAffiliate = (item) => ['Affiliate network', 'Brand program'].includes(item.category)
export const isPublisher = (item) => item?.category === 'Publisher network'
export const sortedUnique = (items) => [...new Set(items)].sort((a, b) => a.localeCompare(b, 'en'))
export const normalize = (text) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/e[ -]commerce/g, 'ecommerce')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

function priceName(label) {
  const price = label.split(' (')[0]
  if (billing[price]) return price
  if (['Quote', 'Custom', 'Negotiated'].includes(price)) return 'Custom'
  return price[0].toUpperCase() + price.slice(1)
}
const aliases = {
  US: ['USA', 'America', 'United States of America'],
  GB: ['UK', 'Britain', 'England', 'Great Britain'],
  AE: ['UAE'],
  KR: ['Korea'],
  TR: ['Turkey'],
  CZ: ['Czech Republic'],
}
const labels = (code) => [code, country(code), ...(aliases[code] || [])].map(normalize)

export function countryOptions(options, term) {
  const query = normalize(term)
  if (!query) return options
  const exact = options.filter((code) => labels(code).includes(query))
  const partial = options.filter(
    (code) => !exact.includes(code) && labels(code).some((label) => label.includes(query)),
  )
  return [...exact, ...partial]
}
export const catalog = [...core, ...affiliate, ...regional, ...networks, ...publishers].map(
  (item) => {
    const codes = item.markets.split(/\s+/)
    const prices = item.pricing.split(' / ').map(priceName)
    const text = normalize(
      [
        item.name,
        item.description,
        item.category,
        item.pricing,
        item.keywords,
        ...prices.map((key) => billing[key]),
        isAffiliate(item) ? 'affiliate partnerships' : 'ads',
        item.category === 'Retail media' ? 'ecommerce' : '',
        ...prices,
        ...codes.flatMap(labels),
      ].join(' '),
    )
    return { ...item, codes, prices, text }
  },
)
export const byId = new Map(catalog.map((item) => [item.id, item]))
export const marketsOf = (items) =>
  [...new Set(items.flatMap((item) => item.codes))].sort((a, b) =>
    country(a).localeCompare(country(b), 'en'),
  )
export const categoriesOf = (items) => sortedUnique(items.map((item) => item.category))
export const pricesOf = (items) => sortedUnique(items.flatMap((item) => item.prices))
const marketCodes = new Map(
  marketsOf(catalog).flatMap((code) => labels(code).map((label) => [label, code])),
)
const priceLabels = new Map(pricesOf(catalog).map((price) => [normalize(price), price]))

export function filterCatalog(items, { q = '', market, category, price }) {
  const query = normalize(q)
  const keywords = query.split(' ').filter(Boolean)
  const exactMarket = marketCodes.get(query)
  const exactPrice = priceLabels.get(query)
  function match(item) {
    if (exactMarket) return item.codes.includes(exactMarket)
    if (exactPrice) return item.prices.includes(exactPrice)
    return keywords.every((word) =>
      word.length <= 2 ? item.text.split(' ').includes(word) : item.text.includes(word),
    )
  }
  return items.filter(
    (item) =>
      (!category || item.category === category) &&
      (!market || item.codes.includes(market)) &&
      (!price || item.prices.includes(price)) &&
      match(item),
  )
}
