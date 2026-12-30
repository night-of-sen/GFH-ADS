import assert from 'node:assert/strict'
import test from 'node:test'
import { socialEvidenceFeeds } from '../scripts/social-evidence.mjs'
import { checkRefresh } from '../scripts/rate-validation.mjs'

const [kiin, zen] = socialEvidenceFeeds
const table = (rows) => '<table>' + rows.map((row) => '<tr>' +
  row.map((cell) => '<td><p>' + cell + '</p></td>').join('') + '</tr>').join('') + '</table>'
const load = (feed, source, before = [], day = '2026-12-30') => feed.load(() => source, null, day, before)

const names = ['United States', 'Norway', 'Australia', 'United Kingdom', 'Germany', 'Spain', 'France',
  'Sweden', 'United Arab Emirates', 'Israel', 'Netherlands', 'Denmark', 'Brazil', 'India']
const countryHtml = [
  '8 Sep 2025 to 7 Sep 2026, USD at ECB rates. LinkedIn Audience Network excluded.',
  'Median advertiser account, single-country campaigns. A dot means fewer than 10 accounts.',
  table([['Country', 'Single image CPM', 'Cost per website click', 'Cost per lead'],
    ...names.map((name, i) => [name, '$18.35 (45)', i < 10 ? '$7.15 (24)' : '·', i < 6 ? '$118 (12)' : '·'])]),
].join('\n')

test('Kiin country cells have metric-specific counts and omit withheld observations', async () => {
  const groups = await load(kiin, countryHtml)
  checkRefresh([], groups)
  const [g] = groups
  assert.equal(g.rows.length, 30)
  assert.deepEqual(g.rows.filter((r) => r.market === 'NO').map((r) => r.value), [18.35, 7.15, 118])
  assert.deepEqual(g.rows.filter((r) => r.market === 'IN').map((r) => r.metric), ['CPM'])
  assert.match(g.rows.find((r) => r.metric === 'CPC').format, /Website clicks/)
  assert.match(g.rows.find((r) => r.metric === 'CPC').detail, /24 advertiser accounts/)
  const update = await load(kiin, countryHtml.replace('$7.15', '$7.75'), groups)
  checkRefresh(groups, update)
  assert.equal(update[0].rows[1].value, 7.75)
})

test('Kiin requires the same edition, market, scope, currency and account threshold', async () => {
  for (const altered of [
    countryHtml.replace('Norway', 'Spain'), countryHtml.replace('Norway', 'Japan'),
    countryHtml.replace('7 Sep 2026', '7 Sep 2027'), countryHtml.replace('USD', 'NOK'),
    countryHtml.replace('Single image CPM', 'Video CPM'), countryHtml.replace('(12)', '(9)'),
    countryHtml.replace('$18.35', '$0.00'), countryHtml.replace('$7.15 (24)', '·'),
  ]) await assert.rejects(load(kiin, altered))
})

function zenPage() {
  const countries = ['United States', 'Finland', 'Australia', 'Netherlands', 'India']
  const headers = ['Country', 'Accounts', 'Ad spend', 'CPM', 'CPC (all clicks)', 'CTR (all clicks)',
    'Cost per landing-page click', 'Pipeline per $1', 'ROAS', 'Deal open rate', 'Ad spend per deal']
  const rows = countries.map((name) => [name, '8', '$1,200', '$60.00', '$4.00', '1.50%',
    name === 'Australia' ? '—' : '$10.00', '—', '—', '—', '—'])
  const total = {
    month: null, bucket: null, objective: null, teams: 8, costInUsd: 1200, impressions: 20000, clicks: 300,
    lpCostInUsd: 700, lpImpressions: 10000, landingPageClicks: 70,
  }
  const targetCountries = countries.map((label) => ({
    label, key: label.toUpperCase().replaceAll(' ', '_'), teams: 3,
    report: { ads: [
      { ...total, month: 0, costInUsd: 45 }, { ...total, bucket: 'VIDEO', costInUsd: 99 }, total,
    ] },
  }))
  const data = JSON.stringify({ targetCountries, unused: [] })
  const chunk = (s) => '<script>self.__next_f.push(' + JSON.stringify([1, s]) + ')</script>'
  return [
    'Dec 2025–Nov 2026 data · updated monthly',
    'Each row covers the ad sets that target that one country only. Countries with under 5 accounts are left out.',
    'spend-weighted averages', table([headers, ['All (global)', ...headers.slice(1)], ...rows]),
    chunk(data.slice(0, 77)), chunk(data.slice(77)),
  ].join('\n')
}

test('ZenABM reconciles prices with the full-period per-country totals and separates all and landing clicks', async () => {
  const [g] = await load(zen, zenPage())
  checkRefresh([], [g])
  assert.equal(g.period, 'Dec 2025 – Nov 2026')
  assert.equal(g.rows.length, 14)
  const finland = g.rows.filter((r) => r.market === 'FI')
  assert.deepEqual(finland.map((r) => r.value), [60, 4, 10])
  assert.match(finland[0].detail, /8 accounts \(small sample\).*1,200.00.*20,000 impressions and 300 clicks/)
  assert.match(finland[2].detail, /700.00.*70 landing-page clicks/)
  assert.equal(finland[0].accountSample, '8')
  assert.equal(finland[0].early, true)
  assert.deepEqual(finland[0].sample, {spend:1200, impressions:20000, clicks:300})
  assert.equal(finland[2].sample.clicks, 70)
  assert.equal(g.rows.filter((r) => r.market === 'AU').length, 2)
  assert.ok(g.rows.every((r) => r.market !== 'Global'))
})

test('ZenABM rejects mismatched counts, spend, CTR, prices, measurement columns and missing evidence', async () => {
  const html = zenPage()
  for (const altered of [
    html.replace('$60.00', '$60.10'), html.replace('$4.00', '$4.05'), html.replace('$10.00', '$9.90'),
    html.replace('1.50%', '1.55%'), html.replace('$1,200', '$1,999'),
    html.replace('CPC (all clicks)', 'CPC (landing clicks)'), html.replace('targetCountries', 'countries'),
    html.replace('<p>8</p>', '<p>9</p>'), html.replace('United States', 'United Kingdom'),
    html.replace('Dec 2025', 'Aug 2025'), html.replace('self.__next_f.push', 'ignored'),
  ]) await assert.rejects(load(zen, altered))
})

test('ZenABM excludes impossible landing subsets while keeping independently verified CPM and all-click CPC', async () => {
  for (const changed of [zenPage().replaceAll('10000', '25000'), zenPage().replaceAll('700', '1300')]) {
    const [group] = await load(zen, changed)
    assert.equal(group.rows.length, 10)
    assert.ok(group.rows.every((r) => !r.format.includes('Landing-page')))
  }
})

test('ZenABM preserves rolling editions separately and prevents date rollback or future periods', async () => {
  const html = zenPage()
  const first = await load(zen, html)
  const updated = html.replace('Dec 2025–Nov 2026', 'Jan 2026–Dec 2026')
  await assert.rejects(load(zen, updated, first))
  const second = await load(zen, updated, first, '2027-01-03')
  checkRefresh(first, second)
  assert.deepEqual(second[1], first[0])
  assert.deepEqual(await load(zen, updated, second, '2027-01-08'), second)
  await assert.rejects(load(zen, html, second, '2027-01-08'), /regressed/)
})
