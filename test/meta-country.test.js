import assert from 'node:assert/strict'
import test from 'node:test'
import { metaCountryFeeds } from '../scripts/meta-country.mjs'
import { checkRefresh } from '../scripts/rate-validation.mjs'

const [countries, dashboard, ghana] = metaCountryFeeds
const row = (values) => '<tr>' + values.map((s) => '<td>' + s + '</td>').join('') + '</tr>'
const load = (feed, html, previous = [], day = '2026-12-30') => feed.load(async () => html, null, day, previous)

const markets = ('United States|Israel|Australia|Germany|Ireland|Switzerland|United Kingdom|Austria|Spain|Canada|' +
  'United Arab Emirates|New Zealand|Japan|Netherlands|Denmark|Sweden|Belgium|Luxembourg|Kuwait|Qatar|Greece|Malta|' +
  'Finland|Malaysia|Norway|Slovenia|Italy|Latvia|Czechia|Estonia|Croatia|Poland|Portugal|Brazil|Hungary|Bulgaria|' +
  'Romania|Slovakia|Saudi Arabia|France|Iceland|South Africa|Mexico|Thailand|Colombia|Chile|Serbia|Ukraine|' +
  'Argentina|Kenya|Vietnam|Egypt|Tunisia|Indonesia|Philippines|Pakistan|India').split('|')
const report = [
  '800+ ad accounts running Meta ads (Facebook and Instagram) in September 2026',
  'Each account counts once. Excludes data with fewer than 10 advertisers.',
  '<table>', row(['Country', 'Median cost per click', 'Typical range', 'Median CPM']),
  ...markets.map((name) => row([name, '$0.32', '$0.20 to $0.49', name === 'Kenya' ? '$3.80' : '$4.30'])),
  '</table>',
].join('\n')

test('Meta country medians distinguish the two price columns and apply quartiles to CPC only', async () => {
  const groups = await load(countries, report)
  checkRefresh([], groups)
  assert.equal(groups[0].rows.length, 114)
  const [cpc, cpm] = groups[0].rows.filter((r) => r.market === 'KE')
  assert.equal(cpm.value, 3.8)
  assert.equal(cpm.detail, undefined)
  assert.equal(cpc.value, 0.32)
  assert.match(cpc.detail, /\$0\.20–\$0\.49/)
  assert.equal(groups[0].period, 'September 2026')
})

test('Meta country reader rejects substituted countries, invalid medians and period changes', async () => {
  for (const bad of [report + report, report.replace('Kenya', 'Egypt'), report.replace('India', 'Nepal'),
    report.replace('September 2026', 'November 2026'), report.replace('$0.20', '$0.38'),
    report.replace('Median CPM', 'Average CPM'), report.replace('$3.80', '€3.80')]) {
    await assert.rejects(load(countries, bad))
  }
})

function monthly(month = 10, accounts = '4,100+') {
  const months = Array.from({ length: 12 }, (_, offset) =>
    new Date(Date.UTC(2026, month - offset, 1)).toLocaleDateString('en-US',
      { month: 'long', year: 'numeric', timeZone: 'UTC' }))
  const titles = ['Meta Ads CPM', 'What is a good CPC for Meta Ads?', 'Meta Ads cost per lead',
    'Meta Ads cost per purchase', 'Meta Ads cost per app install', 'Google Ads CPM', 'Google Ads CPC',
    'Google Ads cost per lead', 'Google Ads cost per purchase', 'TikTok Ads CPM', 'TikTok Ads CPC',
    'TikTok Ads cost per purchase', 'LinkedIn Ads CPM', 'LinkedIn Ads CPC']
  return [
    'Country All countries Amounts in USD. Every advertiser has the same weight. Requires at least 10 advertisers.',
    '<table><caption>Overview</caption><tr><td>',
    ...titles.map((title) => [
      'Typical range ' + months[0] + ' ' + accounts + ' advertisers',
      '<table><caption>' + title + ': 25th percentile, median and 75th percentile by month</caption>',
      row(['Month', '25th percentile', 'Median', '75th percentile']),
      ...months.map((key) => row([key, '$1.00', '$2.00', '$3.00'])),
      '</table>',
    ].join(' ')), '</td></tr></table>',
  ].join('\n')
}

test('AdKit rolling reports preserve attribution, samples and older months across a year boundary', async () => {
  const groups = await load(dashboard, monthly())
  checkRefresh([], groups)
  assert.equal(groups.length, 48)
  assert.equal(groups.flatMap((g) => g.rows).length, 168)
  assert.ok(groups.every((g) => g.rows.every((r) => r.market === 'Global')))
  assert.deepEqual(await load(dashboard, monthly(), groups), groups)
  const next = await load(dashboard, monthly(11, '5,300+'), groups, '2027-01-05')
  checkRefresh(groups, next)
  assert.equal(next.length, 52)
  assert.equal(next.filter(g => g.archived).length, 4)
  const sample = (id) => next.find((g) => g.id === id).rows[0].accountSample
  assert.equal(sample('adkit-meta-2026-11'), '4,100+')
  assert.equal(sample('adkit-meta-2026-12'), '5,300+')
  assert.equal(sample('adkit-meta-2025-12'), undefined)
  await assert.rejects(load(dashboard, monthly(), next, '2027-01-06'), /regressed/)
})

test('AdKit dashboard rejects other locales, missing samples, reordered quartiles and incomplete months', async () => {
  const page = monthly()
  for (const bad of [page.replace('All countries', 'India'), page.replace('4,100+', '9+'),
    page.replace('25th percentile</td>', '50th percentile</td>'),
    page.replace('October 2026', 'October 2025'), monthly(11)]) {
    await assert.rejects(load(dashboard, bad))
  }
})

test('GIET keeps Ghanaian advertiser campaign medians and pooled CPM separate in cedis', async () => {
  const html = [
    '200 Facebook and Instagram campaigns run for 29 businesses in Ghana',
    'Meta Ads Manager 1 January to 20 September 2026',
    '<table>', row(['Cost to reach 1,000 people (CPM)', 'GHS', 'USD']),
    row(['Typical campaign (median)', 'GHS&nbsp;19.00', '$1.52']),
    row(['Middle half of campaigns', 'GHS 13.56 &ndash; GHS 25.00', '$1.08 to $2.00']),
    row(['Across all spend (weighted)', 'GHS 14.50', '$1.16']), '</table>',
  ].join(' ')
  const groups = await load(ghana, html)
  checkRefresh([], groups)
  assert.deepEqual(groups.map((g) => g.rows[0].value), [19, 14.5])
  assert.ok(groups.every((g) => g.currency === 'GHS' && g.notes.includes('Delivery locations are unspecified')))
  await assert.rejects(load(ghana, html.replace('13.56', '20.00')))
  await assert.rejects(load(ghana, html.replace('2026', '2027')))
})
