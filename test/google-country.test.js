import test from 'node:test'
import assert from 'node:assert/strict'
import { googleCountryFeeds } from '../scripts/google-country.mjs'
import { checkRefresh } from '../scripts/rate-validation.mjs'

const load = (slug, html) => googleCountryFeeds.find((f) => f.file === 'google-' + slug).load(async () => html)
const table = (header, rows) =>
  '<table><tr><th>' + header.replaceAll('|', '</th><th>') + '</th></tr>' +
  rows.map((r) => '<tr><td>' + r.join('</td><td>') + '</td></tr>').join('') + '</table>'

test('Brazil uses account medians and local currency, with device and metric separation', async () => {
  const html = 'Google Ads no Brasil. 65 contas da carteira Marktech em julho de 2026. 1.000 impressões. CC BY 4.0.' +
    table('Métrica|P25|Mediana|P75|Ponderado', [
      ['CTR', '7%', '8%', '9%', '8.5%'],
      ['CPC', 'R$ 1,11', 'R$ 1,24', 'R$ 1,38', 'R$ 1,15'],
      ['CPM', 'R$ 17,01', 'R$ 18,14', 'R$ 20,42', 'R$ 19,31'],
    ]) + table('Mediana por dispositivo|Computador|Celular', [
      ['CPC', 'R$ 2,18', 'R$ 1,19'], ['CPM', 'R$ 28,17', 'R$ 32,20'], ['CTR', '5%', '10%'],
    ])
  const groups = await load('br', html)
  checkRefresh([], groups)
  const [g] = groups
  assert.equal(g.currency, 'BRL')
  assert.equal(g.period, 'July 2026')
  assert.deepEqual(g.rows.map((r) => r.value), [1.24, 2.18, 1.19, 18.14, 28.17, 32.2])
  assert.equal(g.rows[5].metric, 'CPM')
  assert.match(g.rows[5].format, /Mobile/)
  await assert.rejects(load('br', html.replace('1,24', '2,01')))
  await assert.rejects(load('br', html.replace('julho', 'junho')))
  await assert.rejects(load('br', html.replace('R$ 1,24', '$1.24')))
})

test('Chile keeps Google and Meta portfolio CPL separate and excludes calibrated keyword costs', async () => {
  const names = ['E-commerce', 'Inmobiliaria', 'Fintech', 'Tecnología / SaaS', 'Salud / Clínicas',
    'Educación', 'Servicios Legales', 'Automotriz', 'Turismo', 'Construcción', 'Moda / Retail',
    'Seguros', 'Gastronomía', 'Deportes / Fitness', 'Veterinaria']
  const html = '+200 campañas activas en Chile. Período: 2024 — Q1 2026. Valores en CLP. 3 de marzo, 2026. ' +
    'Los benchmarks son promedios P25-P75. El CPL y ROAS se recalculan mensualmente en base al portfolio de clientes activos.' +
    table('Industria|CPL Google|CPL Meta|CAC|ROAS Google|ROAS Meta|CPC Google',
      names.map((name) => [name, '$48.250', '$77.990', '$45.500', '5x', '4x', '$999']))
  const groups = await load('cl', html)
  checkRefresh([], groups)
  const [g, meta] = groups
  assert.deepEqual(groups.map((r) => [r.id, r.channel, r.platform]), [
    ['google-cl-leads', 'Google Ads', 'google'], ['meta-cl-leads', 'Meta Ads', 'meta'],
  ])
  assert.ok(groups.every((r) => r.period === '2024 – partial Q1 2026' && r.notes.includes('3 March 2026')))
  assert.equal(g.currency, 'CLP')
  assert.equal(g.rows.length, 15)
  assert.ok(g.rows.every((r) => r.market === 'CL' && r.value === 48250 && r.metric === 'CPL'))
  assert.equal(meta.rows.length, 15)
  assert.ok(meta.rows.every((r) => r.market === 'CL' && r.value === 77990 && r.metric === 'CPL'))
  await assert.rejects(load('cl', html.replace('3 de marzo', '3 de abril')))
  await assert.rejects(load('cl', html.replace('77.990', '77,99')))
  await assert.rejects(load('cl', html.replace('CPL Google</th><th>CPL Meta', 'CPL Meta</th><th>CPL Google')))
  await assert.rejects(load('cl', html.replace('48.250', '48,25')))
  await assert.rejects(load('cl', html.replace('CPL Google', 'CPL Other')))
  await assert.rejects(load('cl', html.replace('Inmobiliaria', 'Fintech')))
})

test('AdKit selects the table directly below the US caption even when worldwide has the same row count', async () => {
  const countries = ['United States', 'United Kingdom', 'Ireland', 'Canada', 'Australia',
    'Germany', 'France', 'Slovakia', 'India', 'Brazil']
  const cells = (k) => [k, '$1.22', '$0.49 to $2.32']
  const header = 'Industry|Median cost per click|Typical range'
  const sectors = ['Books', 'Software', 'Restaurants', 'Travel', 'Music', 'Education'].map(cells)
  const caption = 'United States (6 industries)'
  const html = '1,000+ ad accounts running Google Search campaigns in September 2026. Each account counts once. ' +
    'fewer than 10 advertisers. Where your audience lives. <h3>every country, with ranges</h3>' +
    table('Country|Median cost per click|Typical range', countries.map(cells)) +
    ' worldwide (6 industries)' + table(header, sectors).replaceAll('$1.22', '$2.00') +
    '<h3>' + caption + '</h3>' + table(header, sectors)
  const [g] = await load('adkit', html)
  assert.equal(g.rows.length, 16)
  assert.equal(g.rows.filter((r) => r.market === 'US').length, 7)
  await assert.rejects(load('adkit', html.replace('Brazil', 'Other')))
  await assert.rejects(load('adkit', html.replace('$1.22', '$3.12')))
  assert.ok(g.rows.filter((r) => r.industry !== 'All industries').every((r) => r.value === 1.22))
  await assert.rejects(load('adkit', html + caption + table(header, sectors)))
  await assert.rejects(load('adkit', html.replace(caption, caption + ' worldwide')))
  await assert.rejects(load('adkit', html.replace(caption, caption + table('Unrelated', [['Other']]))))
})

test('1stplace validates the per-account filters and a five-account publication minimum', async () => {
  const labels = ['E-commerce', 'Medycyna i zdrowie', 'Usługi prawne i finansowe',
    'Dom, budownictwo i instalacje', 'Turystyka, gastronomia i eventy', 'Przemysł i B2B']
  const html = '105 kont · grudzień 2025 do listopada 2026. polskim rynku. CC BY 4.0. ' +
    'co najmniej 200 kliknięciami i 1000 zł kosztu. Grupy z mniej niż 5 kontami pomijamy. Mediana CPC 1,10 zł Mediana CTR' +
    table('Grupa branż|Konta|CPC|CTR|Współczynnik konwersji|Koszt konwersji',
      labels.map((name) => [name, '5', '1,20 zł 0,85 zł do 1,45 zł', '5%', '2%', '80 zł']))
  const [group] = await load('pl', html)
  assert.equal(group.rows.length, 7)
  assert.equal(group.rows[0].detail, '5 accounts.')
  assert.equal(group.rows.at(-1).value, 1.1)
  await assert.rejects(load('pl', html.replace('<td>5</td>', '<td>4</td>')))
  await assert.rejects(load('pl', html.replace('200 kliknięciami', '100 kliknięciami')))
  await assert.rejects(load('pl', html.replace('1000 zł', '500 zł')))
})
