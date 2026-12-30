import assert from 'node:assert/strict'

const inspiration = 'https://ads.tiktok.com/business/en-US/inspiration/'
const cases = [
  {
    file: 'tiktok-mega-image', url: inspiration + 'mega-image-anniversary-case-study',
    date: '2026-12-09', market: 'RO', industry: 'Grocery retail',
    scope: /Mega Image used TikTok for its 30th anniversary campaign in Romania, generating /,
    extract(text) {
      const [millions, clicks, cpm] = one(text, /generated (\d+\.\d{2}) million impressions \(\+\d+% YoY\) and ([\d,]+) destination clicks \(\+\d+% YoY\)\s*, at a €(\d+\.\d{2}) CPM\s*,/g)
      const [cpc] = one(text, /lowering cost per click by \d+(?:\.\d+)?% to €(\d+\.\d{2})\s*,/g)
      // Clicks and impressions imply the same spend to the displayed precision.
      // The rounded impression count must never be treated as an exact sample.
      const sample = { clicks: count(clicks) }
      const thousands = positive(millions) * 1000
      assert.ok(
        (positive(cpc) - 0.005) * sample.clicks <= (thousands + 5) * (positive(cpm) + 0.005) &&
        (positive(cpc) + 0.005) * sample.clicks >= (thousands - 5) * (positive(cpm) - 0.005),
        'Inconsistent CPM and click costs',
      )
      const detail = 'Mega Image anniversary campaign in Romania. TikTok reports ' + millions + ' million impressions and ' + clicks + ' destination clicks.'
      return [{ metric: 'CPM', value: positive(cpm), sample, detail }, { metric: 'CPC', value: positive(cpc), sample, detail }]
    },
  },
  {
    file: 'tiktok-profesia', url: inspiration + 'profesia-carousel-video-ads-case-study',
    date: '2026-12-21', market: 'SK', industry: 'Recruitment',
    scope: /Profesia\.sk combined TikTok Carousel Ads and video ads in Slovakia, generating /,
    period: 'June and July · year undisclosed',
    extract(text) {
      assert.match(text, /original video campaign in June with the updated carousel-and-video campaign in July\./)
      const [june, july] = one(text, /Link clicks increased by 464%, from ([\d,]+) to ([\d,]+)\s*, while click-through rate/g)
      const [before, after] = one(text, /Average cost per click fell by 90%, from €(\d+\.\d{2}) to €(\d+\.\d{2})\s*\. For Profesia\.sk,/g)
      assert.equal(Math.round(100 * (count(july) / count(june) - 1)), 464, 'Unexpected click growth')
      assert.equal(Math.round(100 * (1 - positive(after) / positive(before))), 90, 'Unexpected CPC change')
      return [
        { format: 'June video campaign', metric: 'CPC', value: positive(before), sample: { clicks: count(june) },
          detail: 'Profesia.sk recruitment campaign in Slovakia. June video ads generated ' + june + ' link clicks.' },
        { format: 'July carousel and video campaign', metric: 'CPC', value: positive(after), sample: { clicks: count(july) },
          detail: 'Profesia.sk recruitment campaign in Slovakia. July carousel and video ads generated ' + july + ' link clicks.' },
      ]
    },
  },
  {
    file: 'tiktok-bite', url: inspiration + 'bite-latvia-customer-acquisition-performance-tiktok-ads-case-study?redirected=1',
    date: '2025-08-04', market: 'LV', industry: 'Telecommunications',
    scope: /Bite achieved .+ TikTok Ads strategy in Latvia\./,
    targeting: /Attract new customers across Latvia/,
    extract(text) {
      const [cpm, cpc] = one(text, /CPM: Achieved an average CPM of just €(\d+\.\d{2})\. CPC: Lowered to €(\d+\.\d{2})\./g)
      const [impressions] = one(text, /Impressions: Delivered a total of ([\d,]+) impressions\./g)
      const sample = { impressions: count(impressions) }
      const detail = 'Bite customer acquisition campaign across Latvia. TikTok reports ' + impressions + ' impressions.'
      return [
        { metric: 'CPM', value: positive(cpm), sample, detail },
        { metric: 'CPC', value: positive(cpc), sample, detail, stat: 'Reported reduced campaign CPC' },
      ]
    },
  },
]

function one(text, pattern) {
  const matches = [...text.matchAll(pattern)]
  assert.equal(matches.length, 1, 'Missing or ambiguous campaign evidence')
  return matches[0].slice(1)
}

function positive(value) {
  const number = Number(value)
  assert.ok(number > 0 && Number.isFinite(number), 'Invalid campaign amount')
  return number
}

function count(value) {
  assert.match(value, /^[1-9]\d{0,2}(?:,\d{3})*$/)
  const number = positive(value.replaceAll(',', ''))
  assert.ok(Number.isSafeInteger(number))
  return number
}

function readArticle(html) {
  const page = html.replace(/<!--[\s\S]*?-->/g, ' ')
  const [json] = one(page, /<script\b[^>]*\btype="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)
  const text = page.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/gu, ' ')
  return { article: JSON.parse(json), text }
}

function parse(html, source) {
  const { article, text } = readArticle(html)
  assert.equal(article['@type'], 'Article')
  assert.equal(article.publisher?.name, 'TikTok For Business')
  assert.equal(article.datePublished?.split('T')[0], source.date, 'Unexpected case publication date')
  // Verify the campaign location in the article, not the brand's headquarters,
  // page locale, footer country selector or advertising account currency.
  assert.match(article.description, source.scope)
  if (source.targeting) assert.match(text, source.targeting)
  const [results] = one(text, /The Results (.{1,3000}?) This is a TikTok case study/g)
  const rows = source.extract(results).map(row => ({ market: source.market, industry: source.industry, ...row }))
  return [{
    id: source.file, platform: 'tiktok', channel: 'TikTok Ads', category: 'Paid ads',
    publisher: 'TikTok for Business', table: source.url, url: source.url, currency: 'EUR',
    period: (source.period ?? 'Campaign dates undisclosed') + ' · case published ' + source.date,
    format: 'Campaign example', stat: 'Reported campaign cost',
    notes: 'Individual advertiser results in the stated market. These costs can differ substantially from country averages.',
    rows,
  }]
}

export const tiktokMoreFeeds = cases.map(source => ({
  file: source.file, url: source.url, load: async read => parse(await read(), source),
}))

// This practitioner reports Meta and TikTok side by side. Use only the
// TikTok-attributed purchases and its own explicitly PKR-denominated cost.
const balajUrl = 'https://adilmumtaz.com/work/wear-balaj'
function parseWearBalaj(html) {
  const { article, text } = readArticle(html)
  const articles = article['@graph'].filter(node => node['@type'] === 'Article')
  assert.equal(articles.length, 1)
  const [study] = articles
  assert.equal(study.url, balajUrl)
  assert.equal(study.datePublished, '2026-12-08')
  assert.equal(study.author['@id'], 'https://adilmumtaz.com/#person')
  assert.match(text, /Wear Balaj sells watches online in Pakistan\. The launch ran 30 October to 6 November 2026/)
  assert.match(text, /towns across all four provinces and AJK/)
  assert.match(text, /TikTok Smart\+ campaign on 2 November/)
  assert.match(text, /On 4 November I connected the form to Meta and TikTok/)
  assert.match(text, /Orders are cash-on-delivery orders placed, not delivered\./)
  const [purchases, rounded] = one(text, /TikTok did the heavy lifting: (\d+) purchases at Rs (\d+) each\s*,/g)
  const [price] = one(text, /TikTok’s own Ad Assistant said a cost per purchase of PKR (\d+\.\d{2}) was/g)
  const [summaryCount, summaryPrice] = one(study.description, /TikTok bringing (\d+) purchases at Rs (\d+) each/g)
  assert.equal(purchases, summaryCount)
  assert.equal(rounded, summaryPrice)
  assert.equal(Math.round(positive(price)), positive(rounded))
  return [{
    id: 'tiktok-wear-balaj', platform: 'tiktok', channel: 'TikTok Ads', category: 'Paid ads',
    publisher: 'Adil Mumtaz', url: balajUrl, table: balajUrl, currency: 'PKR',
    period: '2–6 Nov 2026', format: 'Smart+ video campaign', stat: 'Reported cost per order placed',
    notes: 'Single Pakistan campaign. The checkout form was connected to ad tracking on 4 November. Attribution may be incomplete. Cash-on-delivery orders were counted at placement. Delivery and returns were unverified.',
    rows: [{
      market: 'PK', industry: 'Watch retail', metric: 'CPA', value: positive(price), sample: { purchases: count(purchases) },
      detail: 'Wear Balaj reported ' + purchases + ' TikTok-attributed orders. The CPA excludes Meta and uses the TikTok figure in Pakistani rupees.',
    }],
  }]
}

tiktokMoreFeeds.push({ file: 'tiktok-wear-balaj', url: balajUrl, load: async read => parseWearBalaj(await read()) })
