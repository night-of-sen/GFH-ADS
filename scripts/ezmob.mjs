import assert from 'node:assert/strict'

const url = 'https://helpdesk.ezmob.com/en/article/how-high-or-low-should-i-bid-1llkllw/'
const tiers = ['Tier 1', 'Tier 2', 'Tier 3']
const formats = new Map([
  ['Push Notifications', 'CPC'], ['In-Page Push', 'CPC'], ['Pop', 'CPM'], ['Banner', 'CPM'],
  ['Video', 'CPM'], ['Direct Click', 'CPC'], ['Keyword', 'CPC'],
])
const plain = (html) => html.replace(/<[^>]*>/g, ' ').replaceAll('&nbsp;', ' ').replace(/\s+/g, ' ').trim()

function publication(text, checked) {
  const matches = [...text.matchAll(/Updated on:\s*(\d\d)\/(\d\d)\/(\d{4})\b/g)]
  assert.equal(matches.length, 1, 'Missing or duplicate EZmob update date')
  const [, day, month, year] = matches[0]
  const iso = [year, month, day].join('-')
  assert.ok(iso <= checked && Number.isFinite(Date.parse(iso)) &&
    new Date(iso).toISOString().slice(0, 10) === iso, 'Invalid EZmob update date')
  return iso
}

export const ezmobFeed = {
  file: 'ezmob', url,
  async load(read, sha, day) {
    const html = (await read()).replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    const tables = [...html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)]
    assert.equal(tables.length, 1, 'Missing or ambiguous EZmob table')
    const [table] = tables
    assert.ok(plain(html.slice(0, table.index)).endsWith('Minimum bids'), 'EZmob bid basis changed')
    assert.doesNotMatch(table[1], /\b(?:rowspan|colspan)\s*=/i)
    const updated = publication(plain(html), day)
    const [header, ...rows] = [...table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
      .map(([, row]) => [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([, cell]) => plain(cell)))
    assert.deepEqual(header, ['Format', 'Pricing', ...tiers], 'EZmob tier columns changed')
    const prices = new Map()
    for (const [name, metric, ...costs] of rows) {
      assert.ok(formats.has(name) && !prices.has(name), 'Unknown or duplicate EZmob format')
      assert.equal(metric, formats.get(name), 'EZmob pricing model changed for ' + name)
      assert.equal(costs.length, tiers.length, 'Missing EZmob tier')
      prices.set(name, costs.map((raw) => {
        assert.match(raw, /^\$\d{1,5}(?:\.\d{1,5})?$/, 'Expected a USD bid')
        const value = Number(raw.slice(1))
        assert.ok(value > 0, 'Invalid EZmob bid')
        return value
      }))
    }
    assert.equal(prices.size, formats.size, 'Missing EZmob format')
    return [...formats].map(([format, metric]) => ({
      id: 'ezmob-' + format.toLowerCase().replaceAll(' ', '-'),
      channel: 'EZmob', category: 'Niche', format, period: 'Rate card updated ' + updated,
      publisher: 'EZmob', url, currency: 'USD', stat: 'Minimum bid',
      notes: 'EZmob groups countries into three pricing tiers. This table does not identify individual countries. The highest applicable minimum applies to mixed-tier campaigns. A minimum bid does not guarantee delivery.',
      rows: tiers.map((tier, i) => ({
        market: 'EZmob ' + tier, industry: 'All industries', metric, value: prices.get(format)[i],
      })),
    }))
  },
}
