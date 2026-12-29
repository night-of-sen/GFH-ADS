import assert from 'node:assert/strict'
import test from 'node:test'
import { yandexFeed } from '../scripts/yandex-direct.mjs'
import { checkRefresh } from '../scripts/rate-validation.mjs'

const row = (cells) => '<tr>' + cells.map((c) => '<td><p>' + c + '</p></td>').join('') + '</tr>'
const currencies = ['USD', 'EUR', 'KZT', 'BYN', 'TRY', 'CHF']
const html = [
  '<table>' + row(['Display region', 'RUB']) + '</table>',
  '<p>Bid or CPM on a new Yandex&nbsp;Browser tab</p>',
  '<table id="currency"><tbody>',
  row(['Payment currency', 'Moscow and Moscow region', 'Russia (without Moscow and Moscow region)',
    'Belarus', 'Kazakhstan', 'Other countries']),
  ...currencies.map((code, i) => row([code, 5.23 + i, '4.21', '3.04', '2.62', '0.55'])),
  '</tbody></table><p>All amounts do not include VAT.</p>',
].join('\n')
const load = (text) => yandexFeed.load(async () => text, null, '2026-12-29', [])

test('Yandex imports the new-tab table by payment currency, region and placement', async () => {
  const groups = await load(html)
  checkRefresh([], groups)
  assert.equal(groups.flatMap((g) => g.rows).length, 30)
  const usd = groups.find((group) => group.currency === 'USD')
  assert.deepEqual(usd.rows.map((r) => r.market), ['RU', 'RU', 'BY', 'KZ', 'Other countries'])
  assert.notEqual(usd.rows[0].format, usd.rows[1].format)
  assert.equal(usd.rows[0].value, 5.23)
  assert.equal(usd.table, yandexFeed.url + '#currency')
  assert.equal(usd.period, 'Undated rate card')
  const next = await load(html.replace('5.23', '5.33'))
  checkRefresh(groups, next)
  assert.equal(next.find((group) => group.currency === 'USD').rows[0].value, 5.33)
})

test('Yandex rejects region, tax, placement, unit or currency drift and duplicate evidence', async () => {
  for (const sample of [
    html + html, html.replace('new Yandex', 'different Yandex'),
    html.replace('do not include', 'include'), html.replace('Belarus', 'Other countries'),
    html.replace('CHF', 'USD'), html.replace('KZT', 'RUB'),
    html.replace('5.23', '0'), html.replace('5.23', '5.23%'),
    html.replace('<td><p>USD', '<td colspan="2"><p>USD'),
  ]) await assert.rejects(load(sample))
})
