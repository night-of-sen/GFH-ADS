import test from 'node:test'
import assert from 'node:assert/strict'
import { networkFeeds } from '../scripts/network-feeds.mjs'
import { checkRefresh } from '../scripts/rate-validation.mjs'

const load = (file, html) => networkFeeds.find((f) => f.file === file).load(async () => html)
const table = (header, data) =>
  '<table><tr><th>' + header.replaceAll('|', '</th><th>') + '</th></tr>' +
  data.map((r) => '<tr><td>' + r.join('</td><td>') + '</td></tr>').join('') + '</table>'

test('PPCmate requires a billed sample, preserves device pooling and keeps fractional CPC', async () => {
  const countries = ['United States', 'Canada', 'United Kingdom', 'Germany', 'Philippines', 'Turkey',
    'Japan', 'Bangladesh', 'Brazil', 'India', 'Russia', 'Egypt', 'Algeria', 'Indonesia', 'Pakistan']
  const html = [
    'advertisers paid per 1,000 valid impressions · at least 3 different advertisers',
    'All prices are in USD. Period: September 30 – October 29, 2026.',
    'Pop (Popunder) CPM by Country',
    table('Country|Avg CPM', countries.map((s) => [s, '$1.52'])),
    'Mobile vs desktop pop',
    table('Device|Avg CPM', ['Mobile', 'Desktop', 'Tablet'].map((s) => [s, '$1.99'])),
    'Push CPC by Country',
    table('Country|Avg CPC', countries.slice(0, 8).map((s) => [s, '$0.009'])),
    table('Country|Minimum CPM', [['Canada', '$0.01']]),
  ].join('\n')
  const result = await load('ppcmate', html)
  checkRefresh([], result)
  const [pop, push] = result
  assert.equal(pop.rows.find((r) => r.market === 'CA').value, 1.52)
  assert.equal(pop.rows.filter((r) => r.market === 'Pooled markets').length, 3)
  assert.equal(push.rows[0].value, 0.009)
  assert.equal(push.rows[0].metric, 'CPC')
  await assert.rejects(load('ppcmate', html.replace('advertisers paid', 'publishers earned')))
  await assert.rejects(load('ppcmate', html.replace('October 29', 'November 29')))
  await assert.rejects(load('ppcmate', html.replace('Algeria', 'Japan')), /Duplicate/)
  await assert.rejects(load('ppcmate', html.replace('$1.52', '€1.52')), /Invalid reported/)
})

test('Kiin requires the dated advertiser panel and a complete industry table', async () => {
  const heading = '8 Sep 2025 to 7 Sep 2026. Median advertiser account, USD, LinkedIn Audience Network excluded.'
  const industry = table('Industry targeted|CPM|LP CTR|LP CPC|Engagement rate|Accounts', [
    ['Education', '$12', '0.1%', '$10', '1%', '22'],
  ])
  await assert.rejects(load('kiin', heading + industry), /Incomplete network table/)
  await assert.rejects(load('kiin', heading + industry + industry), /ambiguous/)
  await assert.rejects(load('kiin', heading.replace('USD', 'EUR') + industry), /USD/)
})

test('Kiin preserves pooled regions, separates click definitions and skips overlapping rows', async () => {
  const regions = [
    'US', 'Canada', 'UK', 'US and Canada', 'DACH', 'Nordics', 'Benelux', 'MENA/Africa',
    'Europe, other single country (FR, ES, IT, IE, PT, PL…)', 'Europe, multi-country',
    'Multi-region (US + Europe etc.)', 'APAC', 'ANZ', 'LATAM',
  ]
  const labels = (n) => Array.from({ length: n }, (_, i) => 'Audience ' + i)
  const lead = '|CPM|form open rate|form completion (all offers)|leads per 1,000 impressions|Accounts'
  const prices = '|CPM|LP CTR|LP CPC|Engagement rate|Accounts'
  const fields = prices.replace('Engagement', 'engagement')
  const sample = (scope) => [scope, '$23', '0.21%', '$9', '1.5%', '28']
  const forms = (scope) => [scope, '$45', '0.20%', '2%', '0.13', '27']
  const html = [
    '8 Sep 2025 to 7 Sep 2026. Median advertiser account, USD, LinkedIn Audience Network excluded.',
    table('Industry targeted' + prices, labels(145).map(sample)),
    table('Region targeted (all feed formats and objectives)' + fields, regions.map(sample)),
    table('Region targeted, lead generation objective' + lead, regions.map(forms)),
    table('Feed format (every objective except lead generation)|CPM|CTR total|CPC total|LP CTR|LP CPC|engagement rate|Accounts',
      labels(10).map((s, i) => [s, '$13', '2%', '$6.25', '1%', i ? '$12.50' : 'withheld', '3%', '40'])),
    table('Format on the lead generation objective' + lead, labels(5).map(forms)),
    table('Format · objective' + prices, labels(26).map((s, i) =>
      sample(s + (i < 4 ? ' · lead generation' : ' · website visits')))),
    ...['Audience type', 'Cold audience size', 'Seniority targeted', 'Company size targeted']
      .map((s, i) => table(s + ' (all feed formats)' + fields, labels(i % 2 ? 5 : 3).map(sample))),
  ].join('\n')
  const result = await load('kiin', html)
  checkRefresh([], result)
  const get = (id) => result.find((r) => r.id === 'kiin-' + id + '-2026').rows
  assert.equal(get('industry').length, 290)
  assert.equal(get('region').length, 26)
  assert.equal(get('lead-region').length, 14)
  assert.equal(get('setup').length, 44)
  assert.equal(get('region').filter((r) => r.market === 'US').length, 2)
  assert.equal(get('region').filter((r) => r.market === 'US and Canada').length, 2)
  assert.ok(get('feed').filter((r) => r.metric === 'CPC').every((r) =>
    r.value === (r.format.endsWith('All clicks') ? 6.25 : 12.5)))
  await assert.rejects(load('kiin', html.replace('US and Canada', 'North America')), /Unknown/)
})

test('Kiin lead samples omit withheld and pooled offers, with separate sample sizes', async () => {
  const data = Array.from({ length: 107 }, (_, i) => [
    'Industry ' + i, '55', '120', '$150 (40)', i < 27 ? '$117 (20)' : 'withheld',
    i < 3 ? '$360 (11)' : 'withheld',
  ])
  const html = 'Median account, USD, 8 Sep 2025 to 7 Sep 2026. Cells under ten accounts are withheld.' +
    table('Industry targeted|Accounts|Campaigns|All forms|Content offer|Demo request', data)
  const result = await load('kiin-cpl', html)
  checkRefresh([], result)
  const [{ rows }] = result
  assert.equal(rows.length, 30)
  assert.deepEqual(rows.slice(0, 2).map((r) => r.value), [117, 360])
  assert.ok(rows.every((r) => r.market === 'Pooled markets' && r.metric === 'CPL'))
  assert.match(rows[1].detail, /^11 accounts/)
  await assert.rejects(load('kiin-cpl', html.replace('(11)', '(9)')), /Invalid lead sample/)
  await assert.rejects(load('kiin-cpl', html.replace('(11)', '(56)')), /Invalid lead sample/)
  await assert.rejects(load('kiin-cpl', html.replace('$117', '$0')), /Invalid network cost/)
})
