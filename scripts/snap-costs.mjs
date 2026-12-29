import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'
import Papa from 'papaparse'
import { currencies } from '../src/metrics.js'

const library = 'https://www.snap.com/political-ads'
const archive = year => 'https://storage.googleapis.com/ad-manager-political-ads-dump/political/' + year + '/PoliticalAds.zip'
const country = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' })
const markets = new Map([
  ['slovakia (slovak republic)', 'SK'], ['czech republic', 'CZ'], ['turkey', 'TR'],
  ['united states of america', 'US'], ['hong kong', 'HK'],
])
// Snap's CountryCode column contains English names. Only match complete names
// or individual codes. Never infer a country from billing or another field.
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
for (const a of alphabet) {
  for (const b of alphabet) {
    const code = a + b
    const name = country.of(code)
    if (!name || ['EU', 'EZ', 'UN', 'ZZ', 'QO'].includes(code) ||
        new Intl.Locale('en-' + code).region !== code) continue
    markets.set(name.toLowerCase(), code)
    markets.set(code.toLowerCase(), code)
  }
}

function unpack(bytes) {
  assert.ok(bytes instanceof Uint8Array && bytes.length <= 48 * 1024 * 1024, 'Invalid Snap archive')
  const found = new Set()
  const files = unzipSync(bytes, { filter({ name, originalSize }) {
    if (name !== 'PoliticalAds.csv' && name !== 'readme.txt') return false
    const limit = name === 'readme.txt' ? 64 * 1024 : 48 * 1024 * 1024
    assert.ok(!found.has(name) && originalSize > 0 && originalSize <= limit, 'Invalid Snap archive entry')
    found.add(name)
    return true
  } })
  assert.equal(found.size, 2, 'Missing Snap table or data dictionary')
  const decode = input => new TextDecoder('utf-8', { fatal: true }).decode(input)
  const guide = decode(files['readme.txt'])
  // Reject unit changes, especially ad spend expressed in micros or a
  // different basis for impressions. Keep errors independent of CSV content.
  assert.ok(/^SNAPCHAT POLITICAL AD LIBRARY REPORT/m.test(guide) &&
    /^Spend - Amount \(In local currency\) spent by the advertiser over the campaign \(up to the current date\)\.$/m.test(guide) &&
    /^Impressions - Number of times the Ad has been viewed by Snapchatters\.$/m.test(guide) &&
    /^CountryCode - Country targeting criteria used in the Ad\./m.test(guide), 'Unexpected Snap data dictionary')
  return decode(files['PoliticalAds.csv'])
}

const columns = ['ADID', 'Currency Code', 'Spend', 'Impressions', 'StartDate', 'CountryCode']
const display = value => value.toLocaleString('en-US', { maximumFractionDigits: 6 })

function micros(value) {
  if (!/^\d+(?:\.\d{1,6})?$/.test(value)) return
  const [whole, fraction = ''] = value.split('.')
  const n = Number(whole + fraction.padEnd(6, '0'))
  if (Number.isSafeInteger(n) && n > 0) return n
}

export function parseSnapCosts(bytes, year) {
  assert.ok(Number.isInteger(year) && year >= 2018 && year <= 9999, 'Invalid Snap archive year')
  const unique = new Map()
  let fields, width, count = 0, sameYear = 0
  Papa.parse(unpack(bytes), {
    delimiter: ',', skipEmptyLines: 'greedy',
    step({ data, errors }) {
      assert.equal(errors.length, 0, 'Malformed Snap CSV')
      if (!fields) {
        width = data.length
        fields = columns.map(name => data.indexOf(name))
        assert.ok(fields.every(i => i >= 0) && new Set(data).size === width, 'Unexpected Snap columns')
        return
      }
      assert.equal(data.length, width, 'Inconsistent Snap row length')
      count++
      // Drop all nonessential columns immediately, including creative and
      // advertiser information. IDs exist only in memory for deduplication.
      const [id, currency, spend, views, start, target] = fields.map(index => data[index].trim())
      if (!/^[a-zA-Z0-9-]{1,128}$/.test(id)) return
      const key = id.toLowerCase()
      const repeated = unique.has(key)
      unique.set(key, null)
      if (repeated || !/^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2}Z$/.test(start)) return
      const iso = start.replaceAll('/', '-').replace(' ', 'T')
      if (!iso.startsWith(year + '-') || !Number.isFinite(Date.parse(iso)) ||
          new Date(iso).toISOString().replace('.000Z', 'Z') !== iso) return
      sameYear++
      const market = markets.get(target.toLowerCase())
      const amount = micros(spend)
      const impressions = Number(views)
      if (!market || !currencies.includes(currency) || !amount ||
          !/^\d+$/.test(views) || !Number.isSafeInteger(impressions) || impressions <= 0) return
      unique.set(key, { market, currency, amount, impressions })
    },
  })
  assert.ok(sameYear > 0, 'No matching Snap start year')
  const buckets = new Map()
  for (const ad of unique.values()) {
    if (!ad) continue
    const { market, currency, amount, impressions } = ad
    const key = currency + '-' + market
    const total = buckets.get(key) ?? { market, currency, amount: 0, impressions: 0, ads: 0 }
    total.ads++
    total.amount += amount
    total.impressions += impressions
    assert.ok(Number.isSafeInteger(total.amount) && Number.isSafeInteger(total.impressions), 'Snap totals out of range')
    buckets.set(key, total)
  }
  const included = [...buckets.keys()].sort().map(key => buckets.get(key)).filter(x => x.ads >= 2)
  assert.ok(included.length, 'No publishable Snap aggregates')
  const samples = included.reduce((sum, row) => sum + row.ads, 0)
  const groups = new Map()
  for (const { market, currency, amount, impressions, ads } of included) {
    const spend = amount / 1e6
    const value = Number((1000 * spend / impressions).toFixed(8))
    assert.ok(value > 0 && value <= 1e8, 'Invalid Snap CPM')
    if (!groups.has(currency)) groups.set(currency, {
      id: 'snap-' + year + '-' + currency.toLowerCase(), category: 'Paid ads',
      channel: 'Snapchat Ads', platform: 'snapchat', publisher: 'Snap Inc.',
      format: 'Political and advocacy ads', currency, stat: 'Impression-weighted CPM',
      period: year + ' archive · ads starting in ' + year + ' (UTC) · cumulative delivery',
      url: library, table: archive(year),
      notes: 'Snap reports cumulative spend and impressions per ad. This sample covers political and advocacy ads only. ' +
        'CPM equals 1,000 times total spend divided by total impressions for one target country and account currency. ' +
        'No currency conversion. The archive included ' + display(count) + ' records. ' + display(samples) +
        ' qualified across all published countries and currencies. Exclusions cover other start years, invalid dates, missing or repeated IDs, ' +
        'unclear markets or currencies, missing or nonpositive spend or impressions, and groups with fewer than two ads.',
      rows: [],
    })
    groups.get(currency).rows.push({
      market, industry: 'Politics and advocacy', metric: 'CPM', value, sample: { ads, spend, impressions },
      detail: display(ads) + ' ads with ' + display(impressions) + ' impressions and ' + currency + ' ' +
        display(spend) + ' total spend.' + (ads < 10 ? ' Small sample. Interpret with caution.' : ''),
    })
  }
  return [...groups.values()]
}

export function snapFeed(year) {
  return {
    file: 'snap-' + year, binary: true, url: archive(year),
    load: async read => parseSnapCosts(await read(), year),
  }
}

// Review the next annual archive and its data dictionary before adding it.
export const snapFeeds = [snapFeed(2025), snapFeed(2026)]
