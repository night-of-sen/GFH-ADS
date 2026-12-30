import assert from 'node:assert/strict'
import test from 'node:test'
import { metaSurveyFeed, parseSurveyTable } from '../scripts/meta-survey.mjs'
import { checkRefresh } from '../scripts/rate-validation.mjs'

// Preserve the PDF token boundaries for names, superscripts and headings.
// Only Anguilla uses the paper's real counts. Other numeric cells are synthetic.
const places = [
  'Antigua & Barbuda', 'Anguilla', 'American Samoa', 'Aruba', 'Barbados', 'Bermuda',
  'Bonaire-Sint Eustatius-Saba', 'Bahamas', 'Belize (Cayes)', 'San Andr´ es and Providencia',
  'Cape Verde', 'Curac ¸ao', 'Dominica', 'Dominican Republic', 'Fiji', 'Micronesia', 'Grenada',
  'Guadeloupe', 'Guam', 'Bay Islands (Honduras)', 'Haiti', 'Jamaica', 'Kiribati', 'Comoros',
  'Saint Kitts and Nevis', 'Cayman Islands', 'Saint Lucia', 'Saint Martin (France)',
  'Marshall Islands', 'Northern Mariana Islands', 'Martinique', 'Mauritius', 'Maldives',
  'New Caledonia', 'Nauru', 'French Polynesia', 'Papua New Guinea', 'Puerto Rico', 'Palau',
  'R´ eunion', 'Solomon Islands', 'Seychelles', 'S˜ ao Tom´ e and Pr´ ıncipe', 'Sint Maarten (NL)',
  'Turks and Caicos', 'Tonga', 'Trinidad and Tobago', 'Tuvalu', 'Hawaii (US)',
  'St. Vincent and the Gren.', 'Virgin Islands (UK)', 'US Virgin Islands', 'Vanuatu', 'Samoa',
  'Mayotte (France)',
]

function fixture() {
  const data = places.map((name, index) => {
    if (name === 'Anguilla') return [name, '$614.76', '41', '853', '8,276', '96,626']
    const note = index === 9 ? ['3'] : name === 'Puerto Rico' ? ['4'] : []
    return [...name.split(' '), '$' + (200 + index) + '.00', '50', '1,000',
      index < 40 ? '10,000' : '35,000', ...note, '25,000']
  })
  return [[
    '6', 'Facebook Sampling Costs', 'Supplementary Table 6:',
    'Facebook ad cost and reach statistics by target', 'geography',
    'Country', 'Total Spend', 'Conversions', 'Link Clicks', 'Reach', 'Impressions',
    ...data.slice(0, 28).flat(), '3', 'Estimated only, lower bound.', '22',
  ], [
    ...data.slice(28).flat(), '4', 'Estimated lower bound', '23',
  ]]
}

function replaceCell(from, to) {
  return fixture().map((page) => page.map((value) => value === from ? to : value))
}

test('PNAS uses the 2022 survey window, target geography and link clicks for Meta campaign costs', () => {
  const groups = parseSurveyTable(...fixture())
  checkRefresh([], groups)
  const [group] = groups
  assert.equal(group.period, 'Jun–Jul 2022')
  assert.equal(group.archived, true)
  assert.equal(group.currency, 'USD')
  assert.equal(group.channel, 'Meta Ads')
  assert.equal(group.rows.filter((r) => r.metric === 'CPC').length, 51)
  assert.equal(group.rows.filter((r) => r.metric === 'CPM').length, 37)
  assert.ok(group.rows.every((r) => r.industry === 'Survey recruitment'))
  const [cpc, cpm] = group.rows.filter((r) => r.market === 'AI')
  assert.match(cpc.format, /Facebook.*Link clicks/)
  assert.match(cpc.table, /#page=22$/)
  assert.deepEqual(cpc.sample, { spend: 614.76, clicks: 853, impressions: 96626 })
  assert.equal(cpc.value, 0.7207034)
  assert.equal(cpm.value, 6.36226275)
  const refresh = parseSurveyTable(...replaceCell('$614.76', '$853.00'))
  checkRefresh(groups, refresh)
  assert.equal(refresh[0].rows.find((r) => r.market === 'AI').value, 1)
})

test('Campaigns distinguish territories and omit partial markets and inconsistent impression counts', () => {
  const [{ rows }] = parseSurveyTable(...fixture())
  const market = (code) => rows.filter((r) => r.market === code)
  for (const excluded of ['BZ', 'CO', 'HN', 'US', 'BH']) assert.equal(market(excluded).length, 0)
  assert.equal(market('BS')[0].sample.spend, 207)
  assert.equal(market('MF')[0].sample.spend, 227)
  assert.equal(market('SX')[0].sample.spend, 243)
  assert.equal(market('PR')[1].sample.impressions, 25000)
  assert.match(market('PR')[1].table, /#page=23$/)
  assert.deepEqual(market('SX').map((r) => r.metric), ['CPC'])
  assert.equal(market('SX')[0].sample.impressions, undefined)
  assert.match(market('SX')[0].detail, /reach exceeds impressions/)
})

test('PNAS rejects bad denominators, ambiguous targets, changed scope and footnote shifts', () => {
  for (const [from, to] of [
    ['853', '0'], ['853', '0.4'], ['853', '1'], ['853', '1,000,000'], ['96,626', '96,6'],
    ['$614.76', '$0.00'], ['$614.76', '€614.76'], ['Link Clicks', 'All Clicks'],
    ['Anguilla', 'Aruba'], ['(NL)', ''], ['4', '5'], ['Estimated lower bound', 'Estimated spend'],
  ]) assert.throws(() => parseSurveyTable(...replaceCell(from, to)))
  const [a, b] = fixture()
  assert.throws(() => parseSurveyTable(a, b.slice(6)))
})

test('PNAS accepts only binary PDF downloads within the size limit', async () => {
  assert.equal(metaSurveyFeed.binary, true)
  for (const bytes of ['%PDF-', Buffer.from('<!DOCTYPE html>'), new Uint8Array(7 * 1024 * 1024)]) {
    await assert.rejects(metaSurveyFeed.load(async () => bytes), /Invalid PNAS supplement/)
  }
})
