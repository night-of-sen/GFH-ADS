import Papa from 'papaparse'
import {
  byId,
  catalog,
  country,
  isAffiliate,
  isPublisher,
  marketsOf,
  normalize,
} from './catalog.js'
import { validateUrl } from './links.js'

export const markets = marketsOf(catalog)
export const channels = catalog
  .filter((item) => !isAffiliate(item) && !isPublisher(item))
  .sort((a, b) => a.name.localeCompare(b.name, 'en'))
export const formats = ['Video', 'Static image', 'Carousel', 'Text', 'Audio', 'Other']
const hypotheses = {
  'Product demo': 'Show your product in use in the opening frame instead of a static product shot.',
  'Problem and solution':
    'Open with one specific customer frustration instead of the product name.',
  'Customer story': 'Test an authorized customer quote against a factual product description.',
  'Price or promotion':
    'Show the full price in the opening frame instead of revealing it at the end.',
  Comparison:
    'Show a documented side-by-side comparison with your own previous workflow instead of a feature list.',
  Education: 'Lead with one practical tip instead of a general introduction.',
  Lifestyle: 'Test a real use setting against a studio backdrop with the same product and copy.',
  Other: 'Test a specific customer benefit against a general headline.',
}
export const angles = Object.keys(hypotheses)

const tiktokCoverage =
  'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO CH GB'.split(
    ' ',
  )
const address = (base, params) => {
  const url = new URL(base)
  for (const [key, value] of Object.entries(params)) if (value) url.searchParams.set(key, value)
  return url.href
}

export function advertiserDomain(raw = '') {
  const input = raw.trim()
  if (!input) return ''
  try {
    const url = validateUrl(/^https?:\/\//i.test(input) ? input : 'https://' + input)
    const valid = /^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z][a-z\d-]+$/i
    if (valid.test(url.hostname) && url.hostname.length <= 253) return url.hostname
  } catch {
    // Invalid input never becomes a URL parameter.
  }
  return null
}

export function libraries({ keyword = '', domain = '', market = '', channel = '' } = {}) {
  const q = keyword.trim().slice(0, 120)
  const host = advertiserDomain(domain)
  const region = markets.includes(market) ? market : ''
  const tiktokLocal = !region || tiktokCoverage.includes(region)
  const googleUrl = address('https://adstransparency.google.com/', {
    region: region || 'anywhere',
    domain: host,
  })
  const list = [
    {
      id: 'meta',
      name: 'Meta Ad Library',
      url: address('https://www.facebook.com/ads/library/', {
        active_status: 'active',
        ad_type: 'all',
        country: region || 'ALL',
        q,
        search_type: q ? 'keyword_unordered' : '',
      }),
      note: 'Active ads by keyword. Verify the advertiser’s page before saving a match.',
    },
    {
      id: channel === 'youtube' ? 'youtube' : 'google',
      name: 'Google Ads Transparency Center',
      url: googleUrl,
      note: host
        ? 'Search by domain. Check the advertiser and filter for video to study YouTube.'
        : 'Enter a domain above or search by advertiser in Google. Includes YouTube.',
    },
    {
      id: 'linkedin',
      name: 'LinkedIn Ad Library',
      url: address('https://www.linkedin.com/ad-library/search', {
        accountOwner: q,
        countries: region || 'ALL',
        dateOption: 'last-year',
      }),
      alternate: q
        ? address('https://www.linkedin.com/ad-library/search', {
            keyword: q,
            countries: region || 'ALL',
            dateOption: 'last-year',
          })
        : '',
      note: 'Advertiser search for the past year. Keyword results can include other brands.',
    },
    {
      id: 'tiktok',
      name: tiktokLocal ? 'TikTok Ad Library' : 'TikTok Creative Center',
      url: tiktokLocal
        ? address('https://library.tiktok.com/ads', {
            region: region || 'all',
            adv_name: q,
            query_type: q ? '1' : '',
          })
        : 'https://ads.tiktok.com/business/creativecenter/',
      note: tiktokLocal
        ? 'Search ad text in the EEA, UK and Switzerland. Confirm the dates in TikTok.'
        : 'Outside the library’s European coverage. Choose a region in Top Ads for curated examples only.',
      manual: !tiktokLocal,
    },
    ...[
      [
        'microsoft',
        'Microsoft Ad Library',
        'https://adlibrary.ads.microsoft.com/',
        'Search by advertiser and review the available countries and delivery dates.',
      ],
      [
        'pinterest',
        'Pinterest Ads Repository',
        'https://ads.pinterest.com/ads-repository/',
        'Look up promoted Pins and compare the product image with the destination.',
      ],
      [
        'snapchat',
        'Snap Ads Gallery',
        'https://adsgallery.snap.com/',
        'Check who paid for a placement and review disclosed targeting.',
      ],
      [
        'apple',
        'Apple Ad Repository',
        'https://adrepository.apple.com/',
        'Check the App Store territory, advertiser and promoted app.',
      ],
      [
        'x',
        'X Ads Repository',
        'https://ads.twitter.com/ads-repository',
        'Review the available regional reports and disclosure periods.',
      ],
    ].map(([id, name, url, note]) => ({ id, name, url, note, manual: true })),
  ]
  const selected = list.find((site) => site.id === channel)
  return selected ? [selected, ...list.filter((site) => site !== selected)] : list
}

export const referenceFields = {
  brand: 'Advertiser',
  channel: 'Channel',
  market: 'Market',
  seen: 'Date observed',
  source: 'Ad reference URL',
  format: 'Format',
  angle: 'Creative angle',
  hook: 'Opening hook',
  offer: 'Offer',
  proof: 'Supporting evidence',
  cta: 'Call to action',
  notes: 'Research notes',
}
const keys = Object.keys(referenceFields)
const required = ['brand', 'channel', 'source', 'seen']
export const maxReferences = 250
export const fileLimit = 2 * 1024 * 1024
export const emptyReference = Object.fromEntries(keys.map((k) => [k, '']))

export function today() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

export function cleanReference(input) {
  const row = {}
  for (const key of keys) {
    const raw = input[key] ?? ''
    const limit = key === 'source' ? 2048 : key === 'notes' ? 1000 : 200
    if (
      typeof raw !== 'string' ||
      raw.length > limit ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(raw)
    )
      throw new Error('Check ' + referenceFields[key] + ' (up to ' + limit + ' characters).')
    row[key] = raw.trim()
    if (!row[key] && required.includes(key)) throw new Error(referenceFields[key] + ' is required.')
  }
  const match = channels.find(
    (c) => c.id === row.channel.toLowerCase() || c.name.toLowerCase() === row.channel.toLowerCase(),
  )
  if (!match) throw new Error('Choose a listed advertising channel.')
  row.channel = match.id
  row.market = row.market.toUpperCase()
  if (row.market && !markets.includes(row.market))
    throw new Error('Use a listed two-letter market code or leave it blank.')
  if (row.format && !formats.includes(row.format)) throw new Error('Choose a listed format.')
  if (row.angle && !angles.includes(row.angle)) throw new Error('Choose a listed creative angle.')
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(row.seen) ||
    !Number.isFinite(Date.parse(row.seen)) ||
    new Date(row.seen).toISOString().slice(0, 10) !== row.seen ||
    row.seen > today()
  )
    throw new Error('Use an observation date through today in YYYY-MM-DD format.')
  let url
  try {
    url = validateUrl(row.source)
  } catch {
    throw new Error('Enter a public HTTPS link without credentials.')
  }
  if (
    url.protocol !== 'https:' ||
    [...url.searchParams.keys()].some((k) =>
      /^(?:token|access_token|api_key|password|signature|authorization|email|phone)$/i.test(k),
    )
  )
    throw new Error('Use a public HTTPS reference without personal details or access tokens.')
  if (url.href.length > 2048) throw new Error('Shorten the public link to 2,048 characters.')
  row.source = url.href
  if (input.image) {
    if (
      typeof input.image !== 'string' ||
      input.image.length > 110000 ||
      !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(input.image)
    )
      throw new Error('Invalid local thumbnail.')
    row.image = input.image
  }
  return row
}

export function referenceKey(r) {
  return [r.channel, r.market, r.source].join('|')
}

export function combineReferences(existing, incoming, replace = '') {
  const remaining = existing.filter((row) => referenceKey(row) !== replace)
  const unique = new Set(remaining.map(referenceKey))
  const added = []
  for (const row of incoming) {
    const key = referenceKey(row)
    if (unique.has(key)) continue
    unique.add(key)
    added.push(row)
  }
  if (remaining.length + added.length > maxReferences)
    throw new Error(
      'Keep up to ' + maxReferences + ' references. Export a copy before removing any.',
    )
  return { rows: [...added, ...remaining], skipped: incoming.length - added.length }
}

export function referenceRows(rows) {
  return rows.map((row) => Object.fromEntries(keys.map((key) => [key, row[key] || ''])))
}

export function importReferences(text) {
  if (new TextEncoder().encode(text).length > fileLimit)
    throw new Error('Choose a CSV up to 2 MiB.')
  const rows = []
  let header
  Papa.parse(text, {
    delimiter: ',',
    step({ data, errors }) {
      if (errors.length) throw new Error('Check the CSV quoting.')
      if (data.every((cell) => !cell.trim())) return
      if (!header) {
        header = data.map((cell) => cell.trim().toLowerCase())
        if (
          new Set(header).size !== header.length ||
          !required.every((key) => header.includes(key)) ||
          !header.every((key) => keys.includes(key))
        )
          throw new Error(
            'Use the template headers. Advertiser, channel, source and date are required.',
          )
        return
      }
      if (rows.length >= maxReferences) throw new Error('Import up to ' + maxReferences + ' rows.')
      if (data.length !== header.length)
        throw new Error('Check column count in data row ' + (rows.length + 1) + '.')
      try {
        rows.push(cleanReference(Object.fromEntries(header.map((key, i) => [key, data[i]]))))
      } catch (error) {
        throw new Error('Data row ' + (rows.length + 1) + ' · ' + error.message)
      }
    },
  })
  if (!rows.length) throw new Error('Add at least one reference to the CSV.')
  return rows
}

export function filterReferences(rows, { query = '', channel, market, format, angle } = {}) {
  const words = normalize(query).split(' ').filter(Boolean)
  return rows.filter((r) => {
    if (
      (channel && r.channel !== channel) ||
      (market && r.market !== market) ||
      (format && r.format !== format) ||
      (angle && r.angle !== angle)
    )
      return false
    const searchable = normalize(
      [...keys.map((k) => r[k]), byId.get(r.channel)?.name, r.market && country(r.market)].join(
        ' ',
      ),
    )
    return words.every((word) => searchable.includes(word))
  })
}

// Report counts in the user's sample only. Missing labels stay outside the denominator.
export function patterns(rows, key) {
  const counts = new Map()
  for (const row of rows) {
    if (!row[key]) continue
    const group = row[key].toLowerCase().replace(/\s+/g, ' ')
    const item = counts.get(group) || { value: row[key], count: 0, brands: new Set() }
    item.count++
    item.brands.add(row.brand.toLowerCase())
    counts.set(group, item)
  }
  return Array.from(counts.values(), (r) => ({ ...r, brands: r.brands.size })).sort(
    (a, b) => b.count - a.count || a.value.localeCompare(b.value, 'en'),
  )
}

export function testIdea(angle) {
  const hypothesis = hypotheses[angle] || hypotheses.Other
  return (
    hypothesis +
    ' Keep audience, offer, placement and spend equal. Randomly split traffic and compare qualified conversions per visitor over a fixed period.'
  )
}
