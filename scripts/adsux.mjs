import assert from 'node:assert/strict'

const url = 'https://www.adsux.com/traffic-inventory'
const names = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' })

export function parseInventory(html, day) {
  const page = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/\s+/g, ' ')
  const plain = page.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
  assert.match(plain, /Average CPC Rate \$\d+\.\d+/)
  assert.match(plain, /average CPC reflects actual winning bids across active advertisers in that country over the past 30 days/i)
  assert.match(plain, /Country Total clicks avg CPC max CPC Total visits avg CPV max CPV/i)
  const total = Number(plain.match(/([\d,]+) clicks \+ [\d,]+ visits/)?.[1].replaceAll(',', ''))
  const count = Number(plain.match(/(\d+) countries with traffic/)?.[1])
  const sections = [...page.matchAll(/<tbody class="ax-traffic-tbody">(.*?)<\/tbody>/g)]
  assert.equal(sections.length, 1)
  const entries = [...sections[0][1].matchAll(/<tr\b([^>]*)>(.*?)<\/tr>/g)]
  assert.ok(count >= 100 && entries.length === count, 'Incomplete traffic table')
  const seen = new Set()
  const rows = []
  let delivered = 0
  for (const [, attrs, cells] of entries) {
    const [, code, volume, avg, peak] = attrs.match(/data-code="([a-z]{2})" data-clicks="(\d+)" data-avg-cpc="([-\d.]+)" data-max-cpc="([-\d.]+)"/) || []
    assert.ok(code && !seen.has(code), 'Missing or repeated location')
    seen.add(code)
    const market = code.toUpperCase()
    const clicks = Number(volume)
    assert.ok(Number.isSafeInteger(clicks))
    delivered += clicks
    assert.ok(cells.includes('title="' + market + ' | '))
    assert.equal(cells.match(/class="ax-td-clicks">([^<]+)</)?.[1], volume)
    if (!clicks) continue
    assert.match(avg, /^\d+(\.\d{1,5})?$/)
    assert.match(peak, /^\d+(\.\d+)?$/)
    const value = Number(avg)
    assert.ok(value > 0 && value <= Number(peak))
    assert.equal(Number(cells.match(/class="ax-td-avg-cpc">([^<]+)</)?.[1]), value)
    // The network also returns an AP row for anonymous proxy traffic.
    if (['AP','ZZ','EU'].includes(market) || !names.of(market)) continue
    rows.push({
      market, industry:'All industries', metric:'CPC', value, clicks,
      detail: clicks.toLocaleString('en-US') + (clicks === 1 ? ' click' : ' clicks') +
        ' listed in the network inventory.' + (clicks < 30 ? ' Very small volume. Use with caution.' : ''),
    })
  }
  assert.equal(delivered, total, 'Advertiser click count differs from country totals')
  assert.ok(rows.length >= 100)
  return [{
    id:'adsux-winning-cpc', publisher:'ADSUX', channel:'ADSUX', category:'Paid ads',
    currency:'USD', format:'Network auction traffic', stat:'Mean winning CPC',
    period:'Trailing 30 days as reported · retrieved ' + day,
    url, table:url, extra:'https://www.adsux.com/ecommerce-ads',
    notes:'ADSUX reports average winning bids from active advertisers. Click counts show listed inventory and may have a different cutoff. The network uses USD in its campaign calculator. This sample covers one network and can include very low volumes.',
    rows:rows.sort((a,b) => a.market.localeCompare(b.market,'en')),
  }]
}

export const adsuxFeed = {
  file:'adsux', url, load:async (read,sha,day) => parseInventory(await read(), day),
}
