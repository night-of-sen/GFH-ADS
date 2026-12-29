import assert from 'node:assert/strict'

const apple = 'https://www.apptweak.com/en/aso-blog/apple-ads-benchmarks'
const google = 'https://agencyanalytics.com/blog/google-ads-cost'
const social = 'https://www.guptamedia.com/insights/social-media-ads-cost'
const slug = (text) => text.toLowerCase().replaceAll(' ', '-')
const plain = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ')
  .replaceAll('&amp;', '&').replace(/&ndash;|&#8211;/g, '–').replace(/\s+/g, ' ').trim()

function usd(text) {
  assert.match(text, /^\$\d{1,6}\.\d{2}$/, 'Expected a USD amount, in dollars and cents')
  const n = Number(text.slice(1))
  assert.ok(n > 0, 'Invalid advertising cost')
  return n
}

// Use the caption as well as the header. AppTweak repeats the same placement
// columns for CPM and conversion rate, and campaign columns for CPT and CPI.
function report(source) {
  const html = source.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
  const tables = [...html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)].map((match) => {
    const rows = [...match[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
      .map(([, tr]) => [...tr.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([, td]) => plain(td)))
    const context = plain(html.slice(Math.max(0, match.index - 8192), match.index)).split(' ')
    return { context: context.slice(-140).join(' '), body: match[1], rows }
  })
  function table(caption, columns) {
    const found = tables.filter(({ context, rows }) => context.includes(caption) &&
      JSON.stringify(rows[0]) === JSON.stringify(columns))
    assert.equal(found.length, 1, 'Missing or ambiguous table for ' + caption)
    const [{ body, rows }] = found
    assert.doesNotMatch(body, /\b(?:rowspan|colspan)\s*=\s*["']?(?:0|[2-9]|\d{2,})/i)
    const result = new Map()
    for (const [key, ...cells] of rows.slice(1)) {
      assert.ok(key && !result.has(key), 'Missing or repeated row label in ' + caption)
      assert.equal(cells.length, columns.length - 1, 'Invalid column count in ' + caption)
      result.set(key, cells)
    }
    return result
  }
  return { table, text: plain(html) }
}

function exactRows(rows, labels) {
  assert.deepEqual([...rows.keys()].sort(), [...labels].sort(), 'Benchmark coverage changed')
  return labels.map((label) => [label, ...rows.get(label)])
}

const countries = {
  Argentina: 'AR', Austria: 'AT', Australia: 'AU', Belgium: 'BE', Brazil: 'BR', Canada: 'CA',
  Chile: 'CL', Colombia: 'CO', Denmark: 'DK', Finland: 'FI', France: 'FR', Germany: 'DE',
  India: 'IN', Indonesia: 'ID', Ireland: 'IE', Italy: 'IT', Japan: 'JP', Malaysia: 'MY', Mexico: 'MX',
  Netherlands: 'NL', Norway: 'NO', 'New Zealand': 'NZ', Philippines: 'PH', Poland: 'PL',
  Portugal: 'PT', Romania: 'RO', 'Saudi Arabia': 'SA', Singapore: 'SG', 'South Africa': 'ZA',
  'South Korea': 'KR', Spain: 'ES', Sweden: 'SE', Thailand: 'TH', Turkey: 'TR',
  'United Arab Emirates': 'AE', 'United States': 'US', 'United Kingdom': 'GB', Vietnam: 'VN',
}
const categories = [
  'Sports', 'Finance', 'Business', 'News', 'Entertainment', 'Games', 'Magazines & Newspapers',
  'Health & Fitness', 'Travel', 'Productivity', 'Education', 'Photo & Video', 'Lifestyle',
  'Utilities', 'Reference', 'Navigation', 'Music', 'Weather', 'Books', 'Social Networking', 'Shopping',
]
const placements = ['Search Results', 'Search Tab', 'Today Tab', 'Product Pages']
const quote = (market, metric, cost, industry = 'All industries') =>
  ({ market, industry, metric, value: usd(cost) })

async function appTweak(read) {
  const { table, text } = report(await read())
  assert.ok(text.includes('50,000 campaigns and $1B in ad spend, 38 countries, four placements, 2025.'),
    'AppTweak sample or period changed')
  const groups = []
  function add(id, format, rows, title, us = false) {
    groups.push({
      id: 'apptweak-apple-' + id + '-2025', publisher: 'AppTweak', platform: 'apple',
      channel: 'Apple Ads', category: 'App acquisition', currency: 'USD', stat: 'Median',
      format, period: '2025', url: apple, table: apple + '#:~:text=' + encodeURIComponent(title),
      notes: us
        ? 'AppTweak studied about 2,800 advertisers running US search results campaigns. The country tables use a separate sample.'
        : 'AppTweak Campaign Manager covered nearly 3,500 apps and 50,000 campaigns across 38 countries. The report gives no sample size for each placement and country.',
      rows,
    })
  }
  const cpi = table('median CPI benchmarks for search results campaigns by country',
    ['Country', 'Median cost per install (CPI)'])
  add('country-cpi', 'Search Results', exactRows(cpi, Object.keys(countries))
    .map(([name, cost]) => quote(countries[name], 'CPI', cost)), 'Apple Ads cost-per-install benchmarks by country')
  const cpmTitle = 'Apple Ads cost-per-mille benchmarks by country and ad placement type'
  const cpm = exactRows(table(cpmTitle, ['Country', ...placements]), Object.keys(countries))
  placements.forEach((name, i) => add('cpm-' + slug(name), name,
    cpm.map(([country, ...prices]) => quote(countries[country], 'CPM', prices[i])), cpmTitle))
  const taps = [...text.matchAll(/The following benchmarks are the median cost per tap \(CPT\) for search results campaigns\. (.*?) Apple Ads cost-per-tap by category/g)]
  assert.equal(taps.length, 1, 'Missing or ambiguous Apple CPT list')
  const names = { 'U.S.': 'US', 'U.K.': 'GB', Canada: 'CA', Australia: 'AU', Japan: 'JP', Germany: 'DE', France: 'FR' }
  const entries = [...taps[0][1].matchAll(/(\S+): (\$\d+\.\d\d)/g)]
  assert.equal(entries.map(([pair]) => pair).join(' '), taps[0][1], 'Incomplete CPT list')
  assert.deepEqual(entries.map(([, label]) => label).sort(), Object.keys(names).sort())
  add('country-cpt', 'Search Results', entries.map(([, name, cost]) => quote(names[name], 'CPT', cost)),
    'Apple Ads cost-per-tap by country')
  for (const metric of ['CPT', 'CPI']) {
    const title = 'Median ' + metric + ' by category, U.S. search results, 2025'
    const genres = table(title + ' (~2,800 advertisers tracked by AppTweak)', ['Category', 'Median ' + metric])
    add('category-' + slug(metric), 'Search Results · US category',
      exactRows(genres, categories).map(([name, cost]) => quote('US', metric, cost, name)), title, true)
    const campaignTitle = 'Median ' + metric + ' by campaign type, U.S. search results, 2025'
    const campaign = table(campaignTitle, ['Campaign type', 'Apps', 'Games'])
    const rows = exactRows(campaign, ['Brand', 'Generic', 'Competitor', 'Discovery'])
      .flatMap(([name, apps, games]) => [quote('US', metric, apps, 'Apps'), quote('US', metric, games, 'Games')]
        .map((row) => ({ ...row, format: 'Search Results · ' + name })))
    add('campaign-' + slug(metric), 'Search Results · US campaign type', rows, campaignTitle, true)
  }
  return groups
}

async function agencyAnalytics(read) {
  const { table, text } = report(await read())
  assert.ok(text.includes('44,000+ data points') && text.includes('AgencyAnalytics'), 'Google sample changed')
  const regions = ['United States', 'Denmark', 'Canada', 'Australia', 'United Kingdom', 'Germany',
    'New Zealand', 'Ireland', 'South Africa', 'India']
  const industries = ['Dentists & Dental Services', 'Attorneys & Legal Services', 'HVAC – Repair, Services & Parts',
    'Automotive – Repair, Service & Parts', 'Construction & Excavation', 'Health & Fitness',
    'Home & Home Improvement', 'Real Estate', 'Beauty & Personal Care', 'Restaurants & Food']
  return ['Country', 'Industry'].map((dimension) => {
    const byCountry = dimension === 'Country'
    const period = byCountry ? 'October 2025' : 'February 2025'
    const key = slug(dimension)
    const prices = table('Google Ads costs by ' + key + ' (as of ' + period + ').',
      [dimension, 'Average Cost Per Click (CPC)', 'Average Cost Per Mille (CPM)', 'Average Cost Per Conversion'])
    // Mixed conversion events cannot be labelled as purchases or leads.
    const rows = exactRows(prices, byCountry ? regions : industries).flatMap(([name, cpc, cpm]) => {
      const market = byCountry ? countries[name] : 'Global'
      const industry = byCountry ? 'All industries' : name
      return [quote(market, 'CPC', cpc, industry), quote(market, 'CPM', cpm, industry)]
    })
    return {
      id: 'agencyanalytics-google-' + key + '-2025', publisher: 'AgencyAnalytics', platform: 'google',
      channel: 'Google Ads', category: 'Paid ads', currency: 'USD', stat: 'Reported average',
      format: 'Google Ads by ' + key, period: 'As of ' + period, url: google,
      table: google + '#average-google-ads-cpc-cpm-and-cost-per-conversion-by-' + key,
      notes: 'AgencyAnalytics reports more than 44,000 observations overall. The publication does not give counts per segment, a measurement window or a placement split. The country and industry tables have separate reporting dates.',
      rows,
    }
  })
}

const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December']
const platforms = [
  ['Meta', ['MONTH', 'Meta Avg CPM', 'Meta Avg CPLC', 'Meta Avg LCTR']],
  ['TikTok', ['MONTH', 'TikTok Avg CPM', 'TikTok Avg CPLC', 'TikTok Avg LCTR']],
  ['Snapchat', ['MONTH', 'CPM', 'CPLC', 'LCTR']],
  ['YouTube', ['Month', 'YouTube Avg. CPM']],
]

async function guptaMedia(read, sha, day) {
  const { table, text } = report(await read())
  assert.match(text, /cost per link click \(CPLC\)/i)
  const groups = []
  for (const [name, header] of platforms) {
    const data = table(name, header)
    const monthly = new Map()
    for (const [period, costs] of data) {
      const match = period.match(/^([A-Za-z]+\.?) (20\d\d)$/)
      assert.ok(match, 'Unrecognized period ' + period)
      const [, label, year] = match
      if (year < '2024') continue
      const i = months.findIndex((month) => month === label || month.slice(0, 3) + '.' === label)
      const key = year + '-' + String(i + 1).padStart(2, '0')
      assert.ok(i >= 0 && key <= day.slice(0, 7) && !monthly.has(key), 'Invalid or duplicate month ' + period)
      monthly.set(key, { period: months[i] + ' ' + year, costs })
    }
    // Start with the first two complete calendar years common to all platforms.
    for (const year of ['2024', '2025']) {
      for (let i = 1; i <= 12; i++)
        assert.ok(monthly.has(year + '-' + String(i).padStart(2, '0')), 'Incomplete ' + name + ' ' + year)
    }
    for (const key of [...monthly.keys()].sort().reverse()) {
      const { period, costs: [cpm, cplc, lctr] } = monthly.get(key)
      const rows = [quote('Unspecified', 'CPM', cpm)]
      // The February 2024 Meta row lists "$.059" next to a dollar-denominated
      // click-through rate. Keep its valid CPM and omit the ambiguous click cost.
      const suspect = name === 'Meta' && key === '2024-02' && cplc === '$.059' && lctr === '$1.10'
      if (cplc !== undefined && !suspect) rows.push({
        ...quote('Unspecified', 'CPC', cplc), format: 'Monthly · Link clicks',
        detail: 'Gupta Media measures cost per link click (CPLC).',
      })
      groups.push({
        id: 'gupta-' + slug(name) + '-' + key, platform: slug(name), channel: name + ' Ads',
        publisher: 'Gupta Media', category: 'Paid ads', currency: 'USD', stat: 'Monthly average',
        period, format: name === 'Meta' ? 'Monthly · Facebook and Instagram' : 'Monthly',
        url: social, notes: 'Gupta Media reports monthly advertiser costs across its campaign sample. Country mix, placement weights and counts per month are unavailable.',
        rows,
      })
    }
  }
  return groups
}

export const buyerFeeds = [
  { file: 'apptweak-apple', url: apple, load: appTweak },
  { file: 'agency-google', url: google, load: agencyAnalytics },
  { file: 'gupta-social', url: social, load: guptaMedia },
]
