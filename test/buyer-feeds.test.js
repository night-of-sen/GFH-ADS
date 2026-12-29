import assert from 'node:assert/strict'
import test from 'node:test'
import { buyerFeeds } from '../scripts/buyer-feeds.mjs'
import { checkRefresh } from '../scripts/rate-validation.mjs'

const [apple, google, gupta] = buyerFeeds
const load = (feed, html) => feed.load(async () => html, null, '2026-12-29', [])
const table = (caption, rows) => '<h3>' + caption + '</h3><table>' +
  rows.map((row) => '<tr>' + row.map((value) => '<td><span>' + value + '</span></td>').join('') +
    '</tr>').join('') + '</table>'
const count = (groups) => groups.flatMap((g) => g.rows).length
const countries = ('Argentina|Austria|Australia|Belgium|Brazil|Canada|Chile|Colombia|Denmark|Finland|France|Germany|' +
  'India|Indonesia|Ireland|Italy|Japan|Malaysia|Mexico|Netherlands|Norway|New Zealand|Philippines|Poland|Portugal|' +
  'Romania|Saudi Arabia|Singapore|South Africa|South Korea|Spain|Sweden|Thailand|Turkey|United Arab Emirates|' +
  'United States|United Kingdom|Vietnam').split('|')
const categories = ('Sports|Finance|Business|News|Entertainment|Games|Magazines &amp; Newspapers|Health & Fitness|' +
  'Travel|Productivity|Education|Photo & Video|Lifestyle|Utilities|Reference|Navigation|Music|Weather|Books|' +
  'Social Networking|Shopping').split('|')
const placementHeader = ['Country', 'Search Results', 'Search Tab', 'Today Tab', 'Product Pages']
const appleReport = [
  '50,000 campaigns and $1B in ad spend, 38 countries, four placements, 2025.',
  'The following benchmarks are the median cost per tap (CPT) for search results campaigns.',
  'U.S.: $2.00 U.K.: $1.99 Canada: $2.14 Australia: $1.25 Japan: $0.89 Germany: $1.13 France: $0.89',
  'Apple Ads cost-per-tap by category',
  table('median CPI benchmarks for search results campaigns by country', [
    ['Country', 'Median cost per install (CPI)'],
    ...countries.map((country) => [country, '$1.23']),
  ]),
  table('Apple Ads cost-per-mille benchmarks by country and ad placement type',
    [placementHeader, ...countries.map((c) => [c, '$9.99', '$8.88', '$7.77', '$6.66'])]),
  table('Conversion rates', [placementHeader, ['France', '20%', '7%', '8%', '12%']]),
  ...['CPT', 'CPI'].flatMap((metric) => [
    table('Median ' + metric + ' by category, U.S. search results, 2025 (~2,800 advertisers tracked by AppTweak)',
      [['Category', 'Median ' + metric], ...categories.map((c) => [c, '$1.45'])]),
    table('Median ' + metric + ' by campaign type, U.S. search results, 2025', [
      ['Campaign type', 'Apps', 'Games'],
      ...['Brand', 'Generic', 'Competitor', 'Discovery'].map((type) =>
        [type, '$1.25', metric === 'CPT' ? '$2.01' : '$4.23']),
    ]),
    'spacer '.repeat(145),
  ]),
].join(' ')

test('AppTweak isolates country, placement, category and campaign cohorts', async () => {
  const groups = await load(apple, appleReport)
  checkRefresh([], groups)
  assert.equal(count(groups), 255)
  const byName = (id) => groups.find((g) => g.id === 'apptweak-apple-' + id + '-2025')
  assert.equal(byName('country-cpt').rows.find((r) => r.market === 'GB').value, 1.99)
  assert.equal(byName('cpm-product-pages').rows.find((r) => r.market === 'TR').value, 6.66)
  assert.equal(byName('campaign-cpi').rows.find((r) => r.industry === 'Games').value, 4.23)
  assert.ok(byName('category-cpi').rows.every((r) => r.market === 'US'))
  const next = await load(apple, appleReport.replace('$1.23', '$1.33'))
  checkRefresh(groups, next)
  assert.equal(next[0].rows[0].value, 1.33)
})

test('AppTweak rejects scope changes, duplicate markets, changed units and partial tap lists', async () => {
  for (const changed of [
    appleReport.replace('2025.', '2026.'), appleReport.replace('Vietnam', 'Canada'),
    appleReport.replace('$7.77', '7.77%'), appleReport.replace('France: $0.89', ''),
    appleReport.replace('Search Tab', 'Search Results'),
  ]) await assert.rejects(load(apple, changed))
})

const regionNames = ['United States', 'Denmark', 'Canada', 'Australia', 'United Kingdom', 'Germany',
  'New Zealand', 'Ireland', 'South Africa', 'India']
const verticalNames = ['Dentists & Dental Services', 'Attorneys & Legal Services',
  'HVAC – Repair, Services & Parts', 'Automotive – Repair, Service & Parts', 'Construction & Excavation',
  'Health & Fitness', 'Home & Home Improvement', 'Real Estate', 'Beauty & Personal Care', 'Restaurants & Food']
const googleReport = 'AgencyAnalytics 44,000+ data points ' + ['Country', 'Industry'].map((key, i) =>
  table('Google Ads costs by ' + key.toLowerCase() + ' (as of ' + (i ? 'February' : 'October') + ' 2025).', [
    [key, 'Average Cost Per Click (CPC)', 'Average Cost Per Mille (CPM)', 'Average Cost Per Conversion'],
    ...(i ? verticalNames : regionNames).map((k) => [k, '$0.89', '$12.50', '$90.55']),
  ])).join(' ')

test('Google reporting dates stay separate and mixed conversion events do not become purchases', async () => {
  const groups = await load(google, googleReport)
  checkRefresh([], groups)
  assert.equal(count(groups), 40)
  assert.deepEqual(groups.map((g) => g.period), ['As of October 2025', 'As of February 2025'])
  assert.ok(groups.flatMap((g) => g.rows).every((r) => r.metric === 'CPC' || r.metric === 'CPM'))
  for (const bad of [googleReport.replace('October', 'March'), googleReport.replace('Denmark', 'Norway'),
    googleReport.replace('$0.89', '€0.89')]) await assert.rejects(load(google, bad))
})

const months = Array.from({ length: 24 }, (_, i) =>
  new Date(Date.UTC(2024, i)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }))
const socialReport = 'cost per link click (CPLC) ' + ['TikTok', 'Meta', 'Snapchat', 'YouTube'].map((name) => {
  const youtube = name === 'YouTube'
  const prefix = name === 'Snapchat' ? '' : name + ' Avg '
  return table(name, [
    youtube ? ['Month', 'YouTube Avg. CPM'] : ['MONTH', prefix + 'CPM', prefix + 'CPLC', prefix + 'LCTR'],
    ...months.map((m) => youtube ? [m, '$4.99'] : [m, '$5.99', '$0.79', '0.75%']),
  ])
}).join(' ')

test('Gupta keeps month and network distinct and rejects partial monthly coverage', async () => {
  const groups = await load(gupta, socialReport)
  checkRefresh([], groups)
  assert.equal(count(groups), 168)
  assert.equal(groups.find((g) => g.id === 'gupta-youtube-2024-02').rows.length, 1)
  assert.match(groups.find((g) => g.id === 'gupta-snapchat-2025-04').rows[1].detail, /link click/)
  await assert.rejects(load(gupta, socialReport.replace('January 2024', 'January 2023')))
  await assert.rejects(load(gupta, socialReport.replace('January 2024', 'January 2027')))
  await assert.rejects(load(gupta, socialReport.replace('TikTok Avg CPLC', 'TikTok Avg CPC')))
})

test('Gupta retains the CPM while excluding one malformed Meta link-click observation', async () => {
  const bad = socialReport.replace(/(<h3>Meta[\s\S]*?February 2024[\s\S]*?)\$0\.79(.*?)0\.75%/,
    (_, prefix, middle) => prefix + '$.059' + middle + '$1.10')
  const groups = await load(gupta, bad)
  assert.equal(count(groups), 167)
  const meta = groups.find((g) => g.id === 'gupta-meta-2024-02')
  assert.equal(meta.rows[0].metric, 'CPM')
  assert.equal(meta.rows.length, 1)
})
