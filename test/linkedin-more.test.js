import assert from 'node:assert/strict'
import test from 'node:test'
import { linkedinMoreFeeds } from '../scripts/linkedin-more.mjs'
import { checkRefresh } from '../scripts/rate-validation.mjs'

const [jp, cz, synter, zoopa] = linkedinMoreFeeds
const table = (rows) => '<table>' + rows.map((row) => '<tr>' +
  row.split('|').map((c) => '<td><span>' + c + '</span></td>').join('') + '</tr>').join('') + '</table>'
async function load(feed, source) {
  const groups = await feed.load(async () => source)
  checkRefresh([], groups)
  assert.ok(groups.every((g) => g.archived && g.referenceOnly && g.table.split('#')[0] === feed.url))
  return groups
}

test('Japanese domestic campaign uses the approximate lead cost in ten-thousand yen units', async () => {
  const text = '2024/10/20 製造会社様 LinkedInのドキュメント広告を国内において展開 実施した結果とファインディング ' +
    '結果 コンバージョン率(CV率): 約2.2% リード単価: 約4万円'
  const [g] = await load(jp, text)
  assert.equal(g.currency, 'JPY')
  assert.equal(g.rows[0].market, 'JP')
  assert.equal(g.rows[0].value, 40000)
  assert.equal(g.rows[0].metric, 'CPL')
  assert.equal((await load(jp, text.replace('4万円', '4.5万円')))[0].rows[0].value, 45000)
  for (const bad of [text + ' ' + text, text.replace('国内', '国外'), text.replace('万円', '円')])
    await assert.rejects(load(jp, bad))
})

test('Czech image evidence must be reviewed again if any PDF bytes change', async () => {
  assert.equal(cz.binary, true)
  assert.equal(cz.mode, 'evidence')
  await assert.rejects(load(cz, Buffer.from('%PDF-1.4 changed')), /dashboard changed/)
})

const account = 'our own OpenAI Ads account. June 2 to June 10, 2026. ' +
  'separate campaigns per country: US, UK, Canada, Australia, New Zealand. ' +
  'We expanded to the other four markets on June 7. Spend figures are USD.' +
  table(['Market|Impressions|Clicks|CTR|CPC|CPM|Spend',
    ...['US', 'UK', 'Canada', 'Australia', 'New Zealand'].map((m) => m + '|10,000|20|0.20%|$2.00|$4.00|$40.00'),
    'Total|50,000|100|0.20%|$2.00|$4.00|$200.00'])

test('Synter separates the US from later launches and omits the combined row', async () => {
  const [us, more] = await load(synter, account)
  assert.equal(us.period, '2–10 Jun 2026')
  assert.equal(more.period, '7–10 Jun 2026')
  assert.equal(us.channel, 'ChatGPT Ads')
  assert.deepEqual(us.rows.map((r) => r.value), [2, 4])
  assert.deepEqual(more.rows.filter((r) => r.metric === 'CPC').map((r) => r.market), ['GB', 'CA', 'AU', 'NZ'])
  assert.equal(more.rows.length, 8)
  assert.match(more.rows[0].detail, /Small sample/)
})

test('Synter reconciles per-country CPC and CPM as well as sums against the account total', async () => {
  for (const [from, to] of [
    ['$2.00', '$2.01'], ['$4.00', '$3.80'], ['$40.00', '€40.00'], ['USD', 'CAD'],
    ['>Canada<', '>US<'], ['June 7', 'June 6'], ['>20<', '>0<'], ['Clicks', 'Sessions'],
  ]) await assert.rejects(load(synter, account.replace(from, to)))
  await assert.rejects(load(synter, account.replace('50,000', '50,001')), /totals disagree/)
})

const spain = '5 and 15 October 2026. OpenAI Ads Manager. Clicks objective. four ChatGPT Ads campaigns in Spain.' +
  table(['Campaign|Landing page|Country setting|UTM tagging', 'A|Service|All countries|Yes',
    'B|Influencer|Spain|Yes', 'C|Reputation|Spain|No', 'D|Audit|Spain|Yes']) +
  table(['Campaign|Spend|Impressions|Clicks|CTR|CPC|Sessions|Leads',
    'A|€100.00|5,000|100|2.00%|€1.00|73|0', 'B|€75.00|2,500|50|2.00%|€1.50|30|0',
    'C|€75.00|2,500|50|2.00%|€1.50|30*|0', 'D|€150.00|5,000|100|2.00%|€1.50|66|0',
    'The three campaigns in Spain|€300.00|10,000|200|2.00%|€1.50|126|0',
    'Total|€400.00|15,000|300|2.00%|€1.33|199|0'])

test('Zoopa uses only the three Spain-targeted campaigns and excludes analytics sessions', async () => {
  const [g] = await load(zoopa, spain)
  assert.deepEqual(g.rows.map((r) => r.value), [1.5, 30])
  assert.deepEqual(g.rows[0].sample, { spend: 300, impressions: 10000, clicks: 200 })
  assert.equal(g.rows[0].market, 'ES')
  assert.equal(g.currency, 'EUR')
  for (const [from, to] of [['All countries', 'Spain'], ['>B<', '>C<'], ['10,000', '10,001'], ['€1.50', '€1.55']])
    await assert.rejects(load(zoopa, spain.replace(from, to)))
})
