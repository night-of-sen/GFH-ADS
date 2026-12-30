import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseBrazil, parsePalmerston, parseTikTokCase, tiktokEvidenceFeeds,
} from '../scripts/tiktok-evidence.mjs'
import { checkRefresh } from '../scripts/rate-validation.mjs'

const australia = {
  167: '2025 Palmerston Youth Festival marketing campaign for Palmerston and the greater Darwin region. Promotion began in May and ran throughout June and July',
  168: 'CHANNEL IMPRESSIONS* VIEWS** CLICKS*** CLICK- THROUGH RATE**** MEDIA SPEND ' +
    'In-app Gaming 1,000 100 10 1% $10 YouTube 1,000 500 20 2% $12 ' +
    'TikTok 2,000 1,000 40 2% $25 Total 4,000 1,600 70 1.75% $47',
  169: 'Paid TikTok ads Impressions 2,000 Views (100%) 1,000 Clicks 40 CTR 2% ' +
    'CPM = (total spend per thousand) $13 Cost per click (CPC) $0.63',
}

test('the Australian council totals and second TikTok table must agree', () => {
  const groups = parsePalmerston(australia)
  checkRefresh([], groups)
  const [tik, youtube] = groups
  assert.equal(tik.currency, 'AUD')
  assert.deepEqual(tik.rows.map(r => [r.market, r.metric, r.value]), [['AU', 'CPC', 0.625], ['AU', 'CPM', 12.5]])
  assert.equal(youtube.rows[0].value, 0.6)
  for (const [page, from, to] of [[167, 'Darwin', 'Perth'], [168, '$47', '$49'], [169, '40 CTR', '60 CTR'],
    [169, '$0.63', '$0.32'], [168, 'YouTube', 'Other']]) {
    assert.throws(() => parsePalmerston({ ...australia, [page]: australia[page].replace(from, to) }))
  }
})

function brazil() {
  const placements = ['GOOGLE CPV', 'META CPM', 'META CPE', 'META CPV', 'TIKTOK CPM', 'KWAI CPM', 'PINTEREST CPM']
  const lines = placements.map(label => {
    const [network, model] = label.split(' ')
    const extra = network === 'META' && model !== 'CPM'
    const planned = extra ? '- ' + model : 'DE 25/03 A 31/05 ' + model + ' 1.000 900,00 R$'
    return network + ' REDES SOCIAIS NACIONAL ' + planned + ' DE 27/03 A 31/05 500 100,00 R$'
  })
  return {
    1: 'CAMPANHA DE VACINAÇÃO 2026 - 1º SEMESTRE Data de emissão: 18/09/2026',
    13: lines.join(' '),
    14: 'RESUMO PROGRAMAÇÃO DE INTERNET RESULTADOS VEICULADOS ' +
      lines.map(l => l + ' 2.000 50 120').join(' ') +
      ' TOTAL - REDES SOCIAIS 5.000 4.500,00 R$ 3.500 700,00 R$ 14.000 350 840 ' +
      'PLANEJADO VEICULADO Impressões Cliques VALOR 94,5% APROVADO PERÍODO VALOR 94,5% VEICULADO END',
  }
}

test('Brazil uses delivered spend and impressions, separate from budgets and contracted or delivered volume', () => {
  const data = brazil()
  const groups = parseBrazil(data)
  checkRefresh([], groups)
  assert.equal(groups.length, 7)
  assert.equal(groups.filter(g => g.platform === 'meta').length, 3)
  const tik = groups.find(g => g.platform === 'tiktok')
  assert.equal(tik.currency, 'BRL')
  assert.deepEqual(tik.rows.map(r => [r.market, r.metric, r.value]), [['BR', 'CPC', 2], ['BR', 'CPM', 50]])
  for (const [page, from, to] of [[1, '2026', '2027'], [13, '100,00', '110,00'], [14, 'NACIONAL', 'REGIONAL'],
    [14, 'CPE', 'CPM'], [14, 'R$', 'USD'], [14, '14.000', '20.000'], [14, '700,00', '999,00']]) {
    assert.throws(() => parseBrazil({ ...data, [page]: data[page].replace(from, to) }))
  }
})

function page(date, text) {
  return '<script type="application/ld+json">{"datePublished":"' + date + 'T00:00:00"}</script>' +
    '<script>ignore this copy: ' + text + '</script><p>' + text + '</p>'
}

test('official TikTok cases keep local currency, objectives and partial observations', () => {
  const sa = page('2025-05-14', 'Lavera Clinic Targeting individuals in Riyadh. ' +
    'Ramadan campaign achieved 2,345 website clicks, a CPC of 1.21 SAR, and a CPM of 4.47 SAR.')
  const [group] = parseTikTokCase(sa, 'lavera')
  assert.equal(group.currency, 'SAR')
  assert.deepEqual(group.rows.map(r => [r.market, r.value]), [['SA', 1.21], ['SA', 4.47]])
  for (const bad of [sa.replaceAll('SAR', 'USD'), sa.replaceAll('Riyadh', 'Paris'), sa.replace('05-14', '05-15')])
    assert.throws(() => parseTikTokCase(bad, 'lavera'))
  const [it] = parseTikTokCase(page('2025-10-03',
    'Ninja Italy campaign was launched in Italy. An average cost-per-link click of just €0.27. CPM around €0.28.'), 'ninja')
  assert.deepEqual(it.rows.map(r => r.metric), ['CPC'])
  const [fi] = parseTikTokCase(page('2026-04-22', 'The campaign ran from November to December 2025, targeting TikTok users in Finland. ' +
    'The campaign for Maskun Kalustetalo was a resounding success, generating 42,590 link clicks at a cost per click of €0.19 and more.'), 'maskun')
  assert.equal(fi.period, 'Nov–Dec 2025')
  assert.equal(fi.rows[0].sample.clicks, 42590)
  const [se] = parseTikTokCase(page('2026-05-18', 'Halloween in Sweden to build awareness for Hemmet. ' +
    'The reach campaign achieved a CPM as low as 1.03 EUR. The campaign also generated 753 clicks with a CPC of 0.51 EUR.'), 'nonstop')
  assert.match(se.rows[1].stat, /Lowest observed/)
  const [es] = parseTikTokCase(page('2026-12-18', 'elrow Málaga XXL campaign ran across Spain from 17 June to 22 August 2026. ' +
    'A cost per ticket purchase of just €2.50. 10.5M impressions, over 115K clicks and 6.77M video views. ' +
    'With a CPM of just €1.47 and a CPC of €0.18, the event sold tickets.'), 'elrow')
  assert.equal(es.rows.find(r => r.metric === 'CPA').value, 2.5)
  checkRefresh([], [group, it, se, es, fi])
})

test('agency study isolates the TikTok results and keeps a zero-sale campaign free of inferred CPA', () => {
  const text = page('2026-10-23', 'Meta CPA €0.15. TikTok results Two campaigns were launched on 3 September, for the Czech Republic and Germany. ' +
    'ITF_Sales CZ started slowly and brought no purchases. Over its lifetime it received 51,005 views (CPM €0.75) and 351 clicks (CPC €0.11). ' +
    'ITF_Sales DE continued. We recorded 8 sales with an average cost per purchase (CPA) of €14.23. ' +
    'The campaign received 22,200 views (CPM €5.12) and 300 clicks (CPC €0.38). Optimising ads in the German campaign')
  const [group] = parseTikTokCase(text, 'itforce')
  assert.deepEqual(group.rows.filter(r => r.metric === 'CPA').map(r => [r.market, r.value]), [['DE', 14.23]])
  assert.equal(group.rows.length, 5)
  assert.throws(() => parseTikTokCase(text.replaceAll('TikTok results', 'Meta results'), 'itforce'))
})

test('public campaign reports reject an HTML error or interstitial before opening the PDF', async () => {
  for (const feed of tiktokEvidenceFeeds.filter(feed => feed.binary))
    await assert.rejects(feed.load(async () => Buffer.from('<html>unavailable</html>')), /PDF/)
})
