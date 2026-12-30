import test from 'node:test'
import assert from 'node:assert/strict'
import { checkRefresh } from '../scripts/rate-validation.mjs'
import { tiktokMoreFeeds } from '../scripts/tiktok-more.mjs'

function article(date, description, results, objective = '') {
  const data = {
    '@type': 'Article', publisher: { name: 'TikTok For Business' },
    datePublished: date + 'T11:22+01:00', description,
  }
  return '<script type="application/ld+json">' + JSON.stringify(data) + '</script>' +
    objective + ' The Results ' + results + ' This is a TikTok case study.'
}

const pages = {
  'tiktok-mega-image': article('2026-12-09', 'Mega Image used TikTok for its 30th anniversary campaign in Romania, generating interest.',
    'The ads generated 2.00 million impressions (+12% YoY) and 4,000 destination clicks (+56% YoY), ' +
    'at a <strong>€1.00 CPM</strong>, lowering cost per click by 5% to €0.50, for this campaign.'),
  'tiktok-profesia': article('2026-12-21', 'Profesia.sk combined TikTok Carousel Ads and video ads in Slovakia, generating traffic.',
    'Compare the original video campaign in June with the updated carousel-and-video campaign in July. ' +
    'Link clicks increased by 464%, from 1,000 to 5,640, while click-through rate also rose. ' +
    'Average cost per click fell by 90%, from €0.20 to €0.02. For Profesia.sk, both campaigns delivered traffic.'),
  'tiktok-bite': article('2025-08-04', 'Bite achieved solid results from its TikTok Ads strategy in Latvia.',
    'CPM: Achieved an average CPM of just €1.20. CPC: Lowered to €0.25. ' +
    'Impressions: Delivered a total of 1,111,222 impressions.', 'Attract new customers across Latvia'),
}
const load = (file, html = pages[file]) => tiktokMoreFeeds.find(feed => feed.file === file).load(async () => html)

test('TikTok campaigns retain market, Euro amounts and the measured sample', async () => {
  const groups = (await Promise.all(Object.keys(pages).map(file => load(file)))).flat()
  checkRefresh(groups, groups)
  for (const g of groups) {
    assert.equal(g.platform, 'tiktok')
    assert.equal(g.table, g.url)
    assert.equal(g.currency, 'EUR')
    assert.equal(new URL(g.url).hostname, 'ads.tiktok.com')
  }
  const [mega, profesia, bite] = groups
  assert.deepEqual(mega.rows.map(r => [r.market, r.metric, r.value, r.sample]), [
    ['RO', 'CPM', 1, { clicks: 4000 }], ['RO', 'CPC', 0.5, { clicks: 4000 }],
  ])
  assert.match(profesia.period, /year undisclosed/)
  assert.deepEqual(profesia.rows.map(r => [r.market, r.metric, r.value, r.sample.clicks, r.format.split(' ')[0]]), [
    ['SK', 'CPC', 0.20, 1000, 'June'], ['SK', 'CPC', 0.02, 5640, 'July'],
  ])
  assert.deepEqual(bite.rows.map(r => [r.market, r.metric, r.value, r.sample.impressions]), [
    ['LV', 'CPM', 1.2, 1111222], ['LV', 'CPC', 0.25, 1111222],
  ])
})

test('a new geography, ambiguous evidence or currency change requires review', async () => {
  for (const [file, html] of Object.entries(pages)) {
    for (const invalid of [
      html.replace(/in (Romania|Slovakia|Latvia)/, 'in Spain'),
      html.replace(/in (Romania|Slovakia|Latvia)/, '$&' + ', Hungary and Spain'),
      html.replace('TikTok For Business', 'Other Publisher'),
      html.replace('202', '201'), html.replace('€', '$'), html + html,
      html.replace('The Results', 'The Budget'),
    ]) await assert.rejects(load(file, invalid))
  }
})

test('reject mismatched denominators, phases, implausible changes and renamed metrics', async () => {
  for (const [file, from, to] of [
    ['tiktok-mega-image', '€1.00', '€2.70'],
    ['tiktok-mega-image', '4,000', '40,00'],
    ['tiktok-profesia', 'in June', 'in April'],
    ['tiktok-profesia', '€0.02', '€0.16'],
    ['tiktok-profesia', '5,640', '5,040'],
    ['tiktok-bite', 'across Latvia', 'across Europe'],
    ['tiktok-bite', 'CPC:', 'CPA:'],
    ['tiktok-bite', '€0.25', '€0.00'],
    ['tiktok-bite', '1,111,222', '1,11,222'],
  ]) await assert.rejects(load(file, pages[file].replace(from, to)))
})

test('Pakistan launch uses the platform-specific order cost and verification from the article summary', async () => {
  const file = 'tiktok-wear-balaj'
  const json = { '@graph': [{
    '@type': 'Article', url: 'https://adilmumtaz.com/work/wear-balaj',
    datePublished: '2026-12-08', author: { '@id': 'https://adilmumtaz.com/#person' },
    description: 'TikTok bringing 23 purchases at Rs 353 each.',
  }] }
  const html = '<script type="application/ld+json">' + JSON.stringify(json) + '</script>' +
    'Wear Balaj sells watches online in Pakistan. The launch ran 30 October to 6 November 2026. ' +
    'Orders from towns across all four provinces and AJK. TikTok Smart+ campaign on 2 November. ' +
    'On 4 November I connected the form to Meta and TikTok. Orders are cash-on-delivery orders placed, not delivered. ' +
    'Meta and TikTok blended price PKR 444.50. TikTok did the heavy lifting: 23 purchases at Rs 353 each , ' +
    'TikTok’s own Ad Assistant said a cost per purchase of PKR 352.96 was excellent.'
  const groups = await load(file, html)
  checkRefresh(groups, groups)
  assert.equal(groups[0].currency, 'PKR')
  assert.match(groups[0].notes, /tracking on 4 November/)
  assert.deepEqual(groups[0].rows.map(r => [r.market, r.metric, r.value, r.sample.purchases]), [['PK', 'CPA', 352.96, 23]])
  for (const [from, to] of [
    ['in Pakistan.', 'in Sri Lanka.'], ['all four provinces', 'three countries'],
    ['PKR 352.96', 'INR 352.96'], ['PKR 352.96', 'PKR 450.75'],
    ['bringing 23', 'bringing 32'], ['TikTok did', 'Meta did'],
    ['2 November', '6 November'], ['not delivered', 'confirmed delivered'],
  ]) await assert.rejects(load(file, html.replace(from, to)))
})
