import assert from 'node:assert/strict'

// Read only the literal pricing matrix. Never import or execute remote Python.
export function parseEthicalAds(text, sha, asOf) {
  assert.match(sha, /^[a-f0-9]{40}$/)
  const match = text.match(/^DEFAULT_METADATA\s*=\s*(\{[\s\S]*?^\})/m)
  assert.ok(match, 'Pricing matrix missing')
  const json = match[1].replace(/^\s*#.*$/gm, '').replace(/,\s*([\]}])/g, '$1')
  const { pricing, topics, regions } = JSON.parse(json)
  assert.equal(topics.length, 7)
  assert.equal(regions.length, 6)
  assert.equal(new Set(topics.map((t) => t.slug)).size, 7)
  assert.equal(new Set(regions.map((t) => t.slug)).size, 6)
  const rows = []
  for (const t of topics) {
    for (const r of regions) {
      const value = pricing[t.slug][r.slug]
      assert.ok(Number.isFinite(value) && value > 0 && value < 500)
      rows.push({
        market: r.name.replace('Blend: W. Europe,', 'Western Europe,'),
        industry: t.name,
        metric: 'CPM',
        value,
        ...(r.tooltip ? { detail: r.tooltip } : {}),
      })
    }
  }
  return [
    {
      id: 'ethicalads-developer-cpm',
      category: 'Niche',
      channel: 'EthicalAds',
      platform: 'ethicalads',
      format: 'Developer audience',
      period: 'Rate card checked ' + asOf,
      publisher: 'EthicalAds',
      url: 'https://www.ethicalads.io/advertisers/pricing/',
      table: 'https://github.com/readthedocs/ethicalads.io/blob/' + sha + '/pelicanconf.py',
      stat: 'Published base rate',
      notes:
        'Prices come from the publisher’s campaign calculator before any discounts. Geographic bundles are sold together. Global and run-of-network buys have different targeting rules. Confirm campaign minimums and final pricing before booking.',
      currency: 'USD',
      rows,
    },
  ]
}
