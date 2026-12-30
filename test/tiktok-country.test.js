import test from 'node:test'
import assert from 'node:assert/strict'
import { checkRefresh } from '../scripts/rate-validation.mjs'
import { parseMetricoolPages, parseRecruitmentTable, tiktokCountryFeeds } from '../scripts/tiktok-country.mjs'

function fixture() {
  const page = (n, text) => 'Estudio TikTok Ads 2024 ' + (n - 1) + ' ' + text
  const places = ['Estados Unidos', 'Canadá', 'Malasia', 'Colombia', 'Francia', 'Suiza', 'México',
    'Italia', 'Perú', 'Chile', 'España', 'Ecuador', 'Sudáfrica']
  const objectives = ['Visualizaciones de vídeo', 'Interacción con la comunidad', 'Promoción de App',
    'Tráfico', 'Generación de oportunidades de venta', 'Venta de producto', 'Conversiones en la web', 'Alcance']
  return {
    4: page(4, '730 cuentas y 5.037 campañas publicitarias desde el 1 de diciembre de 2023 hasta el 29 de febrero de 2024'),
    5: page(5, 'conversión a dólares americanos de todas las divisas'),
    21: page(21, 'CPC medio por país Texto'),
    22: page(22, places.map(country => country + ': 0,25$').join(' ')),
    23: page(23, 'Datos del CPM por campaña ' + objectives.map(goal => goal + ': 1,5 $ por mil impresiones').join(' ')),
    25: page(25, 'CPM medio por país 7$ por mil impresiones. ' +
      [...places, 'Indonesia'].map(country => country + ': 7 $').join(' ')),
  }
}

test('Metricool preserves dates, USD and the observed country/metric intersections', () => {
  const pages = fixture()
  const groups = parseMetricoolPages(pages)
  checkRefresh([], groups)
  const [cpc, cpm, objectives] = groups
  assert.deepEqual(groups.map(g => g.rows.length), [13, 14, 8])
  assert.ok(groups.every(g => g.currency === 'USD' && g.period.includes('2023') && g.period.includes('2024')))
  assert.equal(cpc.rows[0].value, 0.25)
  assert.ok(!cpc.rows.some(r => r.market === 'ID'))
  assert.equal(cpm.rows.find(r => r.market === 'ID').value, 7)
  assert.ok(objectives.rows.every(r => r.market === 'Global' && r.metric === 'CPM'))
  pages[22] = pages[22].replace('Perú: 0,25$', 'Perú: 0,35 $')
  assert.equal(parseMetricoolPages(pages)[0].rows.find(r => r.market === 'PE').value, 0.35)
})

test('Metricool rejects scope drift, currency changes, duplicates, partial tables and non-PDF responses', async () => {
  for (const [n, a, b] of [[5, 'dólares americanos', 'euros'], [4, '2023', '2020'],
    [22, 'Chile', 'Colombia'], [23, 'Alcance', 'Otro'], [25, 'Indonesia: 7 $', '']]) {
    const pages = fixture()
    pages[n] = pages[n].replace(a, b)
    assert.throws(() => parseMetricoolPages(pages))
  }
  await assert.rejects(tiktokCountryFeeds[0].load(async () => Buffer.from('<html>')), /PDF/)
})

function recruitment() {
  const rows = [['Ad Group', 'Ad', 'Impression', 'Reach', 'Clicks', 'CTR', 'Cost', 'CPC', 'Video views']]
  for (const group of ['DE2', 'DE1', 'UK']) {
    for (const [i, ad] of ['MI1', 'RF2', 'RF1', 'YD2', 'YD1'].entries()) {
      const last = group === 'UK' && ad === 'YD1'
      rows.push([...(i ? [] : [group]), ad + group, last ? '65,071' : '10,000', '',
        last ? '803' : '200', '', last ? '107.48' : '20.00', '', ''])
    }
  }
  rows.push(['Total', '-', '205,071', '', '3,603', '', '387.48', '', ''])
  return '<meta charset=windows-1252>' + rows.map(row =>
    '<tr>' + row.map(c => '<td>' + c + '</td>').join('') + '</tr>').join('')
}

test('Methods Bites calculates country rates from matched ads and checks the independent study totals', () => {
  const table = recruitment()
  const [group] = parseRecruitmentTable(Buffer.from(table))
  checkRefresh([], [group])
  assert.equal(group.currency, 'EUR')
  assert.equal(group.rows.length, 4)
  const [cpc, cpm] = group.rows
  assert.equal(cpc.market, 'DE')
  assert.equal(cpc.value, 0.1)
  assert.equal(cpm.value, 2)
  assert.equal(group.rows[2].sample.clicks, 1603)
  assert.throws(() => parseRecruitmentTable(Buffer.from(table.replace('20.00', '20.01'))))
  assert.throws(() => parseRecruitmentTable(Buffer.from(table.replace('RF1UK', 'RF2UK'))))
})
