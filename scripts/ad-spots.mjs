import assert from 'node:assert/strict'

// Each rule binds the quoted unit to one particular placement on the publisher's page.
// Reject changed text rather than treating an adjacent bundle price as the same unit.
const offers = [
  [
    'DEV Community',
    'pro.dev.to',
    'Native',
    'Software development',
    'Native Billboards',
    'CPM',
    /^\$([\d,.]+) per 1,000 impressions$/,
  ],
  [
    'Programiz',
    'www.programiz.com',
    'Niche',
    'Coding education',
    'Tutorial banners',
    'CPM',
    /^CPM \$([\d.]+)–\$([\d.]+)$/,
  ],
  [
    'Codrops',
    'discover.buysellads.com',
    'Native',
    'Software development',
    'Sponsored article or demo',
    'Post',
    /^\$([\d,]+) per post$/,
  ],
  [
    'Smashing Magazine',
    'www.smashingmagazine.com',
    'Native',
    'Design',
    'Sponsored article',
    'Post',
    /^Sponsored article €([\d,]+);/,
  ],
  [
    'TecMint',
    'www.tecmint.com',
    'Native',
    'DevOps',
    'Sponsored tutorial',
    'Post',
    /; sponsored tutorial \$([\d,]+)$/,
  ],
  [
    'DevTools Daily',
    'www.devtoolsdaily.com',
    'Native',
    'Software development',
    'Sponsored blog post',
    'Post',
    /; sponsored post \$([\d,]+)$/,
  ],
  [
    'codewithmukesh',
    'codewithmukesh.com',
    'Native',
    'Software development',
    'Dedicated tutorial article',
    'Post',
    /; dedicated article \$([\d,]+)$/,
  ],
  [
    'Pixel Envy',
    'pxlnv.com',
    'Native',
    'Consumer technology',
    'Two sponsored links per week',
    'Week',
    /^\$([\d,]+)\/wk$/,
  ],
  [
    'Sidebar',
    'sidebar.io',
    'Native',
    'Design',
    'Sponsored homepage link bundle',
    'Package',
    /^\$([\d,]+) package$/,
  ],
  [
    'Write the Docs',
    'writethedocs.org',
    'Niche',
    'Technical writing',
    'Sidebar ad',
    'Month',
    /^\$([\d,]+)\/mo$/,
  ],
  [
    'Converting Colors',
    'kkolma.gumroad.com',
    'Niche',
    'Design',
    'Sidebar ad',
    'Month',
    /^\$([\d,]+)\/mo$/,
  ],
  [
    'Code with Andrea',
    'codewithandrea.com',
    'Niche',
    'Software development',
    'Flutter content sponsorship',
    'Week',
    /^\$([\d,]+)\/wk$/,
  ],
  [
    'Fatbobman',
    'fatbobman.com',
    'Niche',
    'iOS development',
    'Sidebar and newsletter',
    'Week',
    /^\$([\d,]+)\/wk$/,
  ],
  [
    '512 Pixels',
    '512pixels.net',
    'Niche',
    'Consumer technology',
    'Sidebar and blog bundle',
    'Week',
    /^\$([\d,]+)\/wk$/,
  ],
  [
    'Babel',
    'opencollective.com',
    'Niche',
    'Software development',
    'Silver logo sponsorship',
    'Month',
    /^Silver \$([\d,]+)\/mo;/,
  ],
  [
    'daisyUI',
    'opencollective.com',
    'Niche',
    'Software development',
    'Premium logo sponsorship',
    'Month',
    /^\$([\d,]+)\/mo$/,
  ],
  [
    'Bitdoze',
    'www.bitdoze.com',
    'Niche',
    'Software development',
    'Sidebar ad',
    'Month',
    /^Sidebar \$([\d,]+)\/mo$/,
  ],
  [
    'HackerNoon',
    'business.hackernoon.com',
    'Niche',
    'Software development',
    'Targeted ads',
    'Week',
    /^Targeted ads from \$([\d,]+)\/wk$/,
  ],
]
export function parseSpots(markdown, sha) {
  const lines = markdown.split('\n')
  return offers.map(([channel, host, category, industry, format, metric, pattern]) => {
    const matches = lines
      .map((line, i) => ({
        cells: line
          .split('|')
          .map((c) => c.trim())
          .slice(1, -1),
        i,
      }))
      .filter(({ cells }) => cells.length === 6 && cells[0].startsWith('[' + channel + ']('))
    assert.equal(matches.length, 1, channel + ' row missing or ambiguous')
    const [{ cells, i }] = matches
    const link = new URL(cells[0].slice(channel.length + 3, -1))
    assert.ok(
      link.protocol === 'https:' &&
        link.hostname === host &&
        !link.username &&
        !link.password &&
        !link.port,
    )
    const price = pattern.exec(cells[3])
    assert.ok(price, channel + ' pricing format changed')
    const value = Number(price[1].replaceAll(',', ''))
    assert.match(cells[5], /^[A-Z][a-z]{2} 20\d{2}$/)
    return {
      id: 'spots-' + channel.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      channel,
      category,
      format,
      stat: cells[3].includes('from ') ? 'Published starting rate' : 'Listed price',
      period: 'Checked ' + cells[5],
      publisher: 'Awesome Ad Spots',
      url: link.href,
      table:
        'https://github.com/atharvtathe/awesome-ad-spots/blob/' + sha + '/README.md#L' + (i + 1),
      notes:
        'Selected rate from a public directory of publisher offers. No country breakdown is available. Confirm availability, targeting and included deliverables with the publisher.',
      currency: cells[3].includes('€') ? 'EUR' : 'USD',
      rows: [
        {
          market: 'Unspecified',
          industry,
          metric,
          value,
          ...(price[2] ? { high: Number(price[2]) } : {}),
        },
      ],
    }
  })
}
