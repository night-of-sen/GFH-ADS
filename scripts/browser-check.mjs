import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { paths } from '../node_modules/.ssr/render.js'
import { coverage, rates, marketPeers, rateLabel, quote } from '../src/rates.js'
import { countryTimeline } from '../src/cpcWatch.js'

const server = await preview({
  preview: { host: '127.0.0.1', port: 0, open: false },
  logLevel: 'error',
})
const baseURL = 'http://127.0.0.1:' + server.httpServer.address().port
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const errors = []
  const tools = paths.filter((path) => path.startsWith('/tools/'))
  const settle = { waitUntil: 'networkidle' }
  for (const path of ['/', '/channels/google/', ...tools]) {
    // A fresh context exposes accidental preloads even after the rates page was tested.
    const page = await browser.newPage({ baseURL })
    const requests = []
    page.on('pageerror', (error) => errors.push([path, error.message]))
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push([path, msg.text()])
    })
    page.on('request', (req) => requests.push(req.url()))
    page.setDefaultTimeout(10000)
    await page.goto(path, settle)
    assert.equal(await page.locator('h1').count(), 1, path)
    assert.equal(
      requests.some((url) => /\/assets\/rates-[^/]+\.js$/.test(url)),
      ['/tools/rates/', '/tools/commissions/'].includes(path),
      path,
    )
    assert.ok(
      requests.every((url) => !/^https?:/.test(url) || new URL(url).origin === baseURL),
      path,
    )
    assert.ok(!requests.some((url) => /\/assets\/history-[^/]+\.js$/.test(url)), path)
    const select = (name, value) =>
      page.getByRole('combobox', { name, exact: true }).selectOption(value)
    if (path === '/tools/trends/') {
      const quantity = page.getByLabel('Target clicks')
      assert.notEqual(
        await quantity.evaluate((el) => getComputedStyle(el).color),
        'rgb(255, 255, 255)',
      )
      const impact = page.locator('.trend-difference')
      await select('Compare against', '2024')
      await quantity.fill('100')
      assert.equal(await impact.innerText(), '$76.00 more')
      await select('Pricing unit', 'cpl')
      await select('Compare against', '2025')
      assert.equal(await impact.innerText(), '$342.00 less')
      const pending = page.waitForEvent('download')
      await page.getByRole('button', { name: 'Export trend' }).click()
      const download = await pending
      assert.match(await readFile(await download.path(), 'utf8'), /2024,All industries,CPL,66.69/)
      await page.reload(settle)
      assert.equal(
        await page.getByRole('combobox', { name: 'Pricing unit', exact: true }).inputValue(),
        'cpl',
      )
      await select('Channel and objective', 'meta-traffic')
      assert.match(await page.locator('.trend-chart').innerText(), /overlap/)
      await page.locator('.trend-list tbody button').nth(1).click()
      assert.equal(
        await page.locator('.trend-chart h2').innerText(),
        await page.getByRole('combobox', { name: 'Industry', exact: true }).inputValue(),
      )
      await page.getByRole('button', { name: 'Source updates' }).click()
      await page.getByLabel('Search tracked prices').fill('Apple Ads Canada CPD')
      const row = rates.find((r) => r.feed === 'adapty' && r.market === 'CA' && r.metric === 'CPD')
      await page.getByLabel(/Tracked price \(/).selectOption(row.key)
      await page.reload(settle)
      assert.equal(await page.getByLabel(/Tracked price \(/).inputValue(), row.key)
      assert.equal(
        await page.locator('.feed-record .trend-value strong').innerText(),
        rateLabel(row),
      )
      await page.getByRole('link', { name: 'View rate and terms' }).click()
      await page.waitForLoadState('networkidle')
      assert.equal(await page.locator('.rate-big strong').innerText(), rateLabel(row))
    }
    if (path === '/tools/commissions/') {
      await page.setViewportSize({ width: 360, height: 820 })
      await page.getByLabel('Approved events').fill('1')
      assert.match(await page.locator('.aff-terms .aff-warning').innerText(), /would not meet/)
      await page.getByLabel('Approved events').fill('5')
      await page.getByLabel('Eligible sale per event').fill('150')
      const offer = page.getByRole('region', { name: 'Offer A' })
      assert.equal(await offer.locator('dd').first().innerText(), 'USD 75.00')
      await page.getByRole('button', { name: 'Change offer A' }).click()
      await select('Published terms for offer A', 'tracking')
      await page.getByLabel('Search offer A').fill('HubSpot')
      await offer
        .getByRole('button', { name: /HubSpot/ })
        .first()
        .click()
      assert.equal(await offer.locator('dd').first().innerText(), 'USD 225.00')
      await select('Sales currency', 'EUR')
      assert.match(await page.locator('.aff-warning').innerText(), /Different currencies/)
      const params = new URL(page.url()).searchParams
      assert.deepEqual([...params.keys()], ['rate', 'other'])
      await page.reload(settle)
      assert.equal(await offer.locator('h2').innerText(), 'HubSpot')
      assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
    }
    if (path === '/tools/match/') {
      await select('Target market', 'US')
      await select('Objective', 'Lead generation')
      await select('Product or service', 'software')
      await select('Audience', 'business')
      await page.getByLabel('Total test budget (optional)').fill('100')
      await page.getByLabel('Your minimum per test (optional)').fill('35')
      const guidance = await page.locator('.match-guidance').innerText()
      assert.match(guidance, /2 channels.*7\.14.*0\.04/)
      assert.match(
        await page.locator('article').filter({ hasText: 'TLDR' }).innerText(),
        /Request a placement quote/,
      )
      await page.getByRole('button', { name: 'Plan a campaign with LinkedIn Ads' }).click()
      assert.equal(await page.locator('dialog [name=budget]').inputValue(), '7.14')
      assert.equal(await page.locator('dialog [name=days]').inputValue(), '7')
    }
    const click = (name) => page.getByRole('button', { name, exact: true }).click()
    const smallScreen = async () => {
      await page.setViewportSize({ width: 320, height: 780 })
      assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth), path)
    }
    if (path === '/tools/creatives/') {
      await click('Add reference')
      await page.locator('dialog [name=brand]').fill('Sample brand')
      await page.locator('dialog [name=source]').fill('https://example.org/ad-a')
      await click('Save reference')
      await page.reload(settle)
      assert.match(await page.locator('.cr-card').innerText(), /Sample brand/)
      await click('Try examples')
      const cards = page.locator('.cr-card')
      assert.equal(await cards.count(), 3)
      for (const index of [0, 1]) await cards.nth(index).getByRole('checkbox').check()
      assert.match(await page.locator('.cr-patterns h2').innerText(), /2 selected/)
      await smallScreen()
      await page.getByRole('button', { name: /Plan test on/ }).click()
      await page.locator('dialog [name=budget]').waitFor()
    }
    if (path === '/tools/policy/') {
      await click('Load example')
      await click('Review ad')
      assert.ok((await page.locator('.policy-finding').count()) > 0)
      await smallScreen()
      await page.getByRole('textbox', { name: 'Ad copy' }).fill('New campaign text')
      assert.equal(await page.locator('.policy-finding').count(), 0)
    }
    if (path === '/tools/optimize/') {
      await click('Load example')
      await click('Optimize budget')
      await page.getByRole('heading', { name: 'Budget recommendation' }).waitFor()
      await smallScreen()
      const download = page.waitForEvent('download')
      await click('Download recommendations CSV')
      assert.ok((await readFile(await (await download).path(), 'utf8')).length > 100)
    }
    if (path === '/tools/accounts/') {
      await click('Try example report')
      assert.equal(await page.locator('.account-results tbody tr').count(), 4)
      await page.getByLabel('Find campaigns').fill('Search')
      assert.equal(await page.locator('.account-results tbody tr').count(), 2)
      assert.match(await page.locator('.account-stats').innerText(), /\$2,800\.00/)
      await page.getByLabel('Find campaigns').fill('Missing campaign')
      assert.equal(await page.locator('.account-stats').count(), 0)
      await click('Reset filters')
      assert.ok(!requests.some((url) => url.includes('/api/ads/')))
      await smallScreen()
      await select('Optimize by', 'campaign')
      await click('Optimize budget')
      assert.match(await page.locator('.opt-imported').innerText(), /By campaign.*4 channel/)
      await click('Optimize budget')
      await page.getByRole('heading', { name: 'Budget recommendation' }).waitFor()
      await page.goto(path, settle)
      await click('Try example report')
      await click('Audit performance')
      await page.getByRole('region', { name: 'Audit results' }).waitFor()
      await click('Optimize this budget')
      assert.match(await page.locator('.opt-imported').innerText(), /3 channel/)
      assert.equal(await page.evaluate(() => sessionStorage.getItem('gfh-report-in-transit')), null)
      assert.equal(new URL(page.url()).search, '?source=report')
    }
    if (path === '/tools/rates/') {
      await page.setViewportSize({ width: 360, height: 800 })
      const card = page.locator('.rate-detail')
      const search = page.getByLabel('Search rates')
      await search.fill('US Puzzle')
      assert.equal(await page.locator('.rate-table tbody tr').count(), 2)
      await page.getByRole('button', { name: /View .*United States .*Puzzle .*Android/ }).click()
      const id = new URL(page.url()).searchParams.get('rate')
      const row = rates.find((rate) => rate.key === id)
      assert.ok(row?.format.includes('Android'))
      await page.reload(settle)
      assert.equal(await search.inputValue(), 'US Puzzle')
      assert.equal(await card.locator('.rate-big strong').innerText(), rateLabel(row))
      await card.getByLabel('Number of installs').fill('250')
      await card.getByRole('combobox').selectOption('BR')
      const peer = marketPeers(row).find((rate) => rate.market === 'BR')
      assert.deepEqual(
        await card.locator('.rate-answer').allTextContents(),
        [row, peer].map((rate) => rateLabel(quote(rate, 250))),
      )
      assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
      await page.getByRole('button', { name: 'Reset filters' }).click()
      assert.ok(!new URL(page.url()).search)
      await page.getByRole('button', { name: 'Next', exact: true }).click()
      await page.reload(settle)
      assert.match(await page.locator('.rate-pager span').innerText(), /^2 \//)
      const publisher = rates.find(r => r.category === 'Publisher earnings' && r.market === 'US')
      await page.goto('/tools/rates/?rate=' + publisher.key, settle)
      await card.getByLabel('Number of confirmed views').fill('2000')
      assert.equal(await card.locator('.rate-answer').first().innerText(), rateLabel(quote(publisher, 2000)))
      assert.match(await card.locator('.rate-source').innerText(), /SHA-256/)
      await page.locator('.rate-info summary').click()
      assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
      assert.equal(await page.locator('.rate-checks article').count(), new Set(rates.map(r=>r.feed)).size)
      await page.goto('/tools/rates/', settle)
      await select('Price type', 'Observed ad costs')
      await select('Channel or program', 'ADSUX')
      const lowVolume = page.getByRole('checkbox', { name: /Hide ADSUX/ })
      await lowVolume.check()
      const count = rates.filter(r => r.feed === 'adsux' && r.clicks >= 30).length
      assert.ok((await page.locator('.rate-list-top h2').innerText()).startsWith(count + ' rates'))
      await page.reload(settle)
      assert.ok(await lowVolume.isChecked())
      const sample = [...coverage.values()].find(r => r.CPC.length || r.CPM.length)
      if (sample) {
        await page.goto('/tools/rates/?rate=' + sample.row.key, settle)
        assert.equal(await card.locator('.rate-math').count(), 0)
        const links = card.locator('.network-context button')
        assert.equal(await links.count(), sample.historical.length + sample.campaigns.length + sample.prior.length + sample.withdrawn.length +
          sample.platforms.length + sample.CPC.length + sample.CPM.length)
        assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
        await links.first().click()
        const target = sample.historical[0] || sample.platforms[0] || sample.CPC[0] || sample.CPM[0] ||
          sample.prior[0] || sample.withdrawn[0] || sample.campaigns[0]
        await card.getByRole('heading', { name: target.channel, level: 2, exact: true }).waitFor()
        assert.equal(new URL(page.url()).searchParams.get('rate'), target.key)
        assert.equal(await card.locator('.rate-big strong').innerText(), rateLabel(target))
        await card.getByRole('button', { name: /ADSUX and other prices/ }).click()
        await card.locator('.network-context').waitFor()
        assert.equal(new URL(page.url()).searchParams.get('rate'), sample.row.key)
      }
      assert.equal(await page.locator('a[href="/tools/rates/cpc-watch.csv"]').count(),1)
      const prior = [...coverage.values()].find(c => c.prior.length)
      if (prior) {
        const ref = prior.prior[0]
        await page.goto('/tools/rates/?rate=' + prior.row.key, settle)
        await card.locator('.network-context button').filter({hasText:ref.period})
          .filter({hasText:ref.channel}).filter({hasText:' CPC'}).first().click()
        await page.waitForURL(url => url.searchParams.get('rate') === ref.key)
        assert.equal(await card.locator('.rate-math').count(),0)
        assert.ok((await card.locator('.rate-source a').evaluateAll(list => list.map(a => a.href))).includes(ref.url))
      }
      for (const market of ['MF','AI']) {
        const item = coverage.get(market)
        if (!item) continue
        const months = countryTimeline(rates,market,item.row.checked)
        if (months.length) {
          await page.goto('/tools/rates/?market=' + market + '&channel=ADSUX', settle)
          const table = card.locator('.cpc-history table')
          assert.equal(await table.locator('tbody tr').count(),months.length)
          const sources = await table.locator('a').evaluateAll(links => links.map(a => a.href))
          const expected = months.flatMap(m => [m.google,m.meta].filter(Boolean).map(r => r.url))
          assert.deepEqual(sources,expected)
          assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
        }
        const refs = [...item.campaigns, ...item.platforms.filter(r => r.provisional && r.metric === 'CPC')]
        for (const ref of refs) {
          await page.goto('/tools/rates/?rate=' + item.row.key, settle)
          await card.locator('.network-context button').filter({hasText:ref.period})
            .filter({hasText:ref.feed === 'meta-survey' ? 'Facebook survey' : ref.channel})
            .filter({hasText:' CPC'}).first().click()
          await page.waitForURL(url => url.searchParams.get('rate') === ref.key)
          assert.equal(await card.locator('.rate-math').count(), 0)
          assert.equal(await card.locator('.rate-big strong').innerText(), rateLabel(ref))
          assert.ok((await card.locator('.rate-source a').evaluateAll(list => list.map(a => a.href))).includes(ref.url))
          assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
        }
      }
      const tier = rates.find(r => r.monthlyTiers)
      await page.goto('/tools/rates/?rate=' + tier.key, settle)
      await card.getByLabel('Total eligible sales this month (EUR)').fill('500.01')
      assert.equal(await card.locator('.rate-answer').first().innerText(), rateLabel(quote(tier, '500.01')))
      assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
      await page.goto('/tools/rates/?rate=retired-example', settle)
      assert.match(await page.getByRole('alert').innerText(), /unavailable/)
    }
    await page.close()
  }
  assert.deepEqual(errors, [])
  const fallback = await browser.newPage({ baseURL })
  await fallback.goto('/channels/google/extra/', settle)
  assert.equal(await fallback.locator('h1').innerText(), 'Page not found')
  await fallback.route('**/assets/rates-*.js', (route) => route.abort())
  await fallback.goto('/tools/rates/', settle)
  assert.match(await fallback.getByRole('alert').innerText(), /reload the page/)
  assert.ok(await fallback.getByLabel('Search rates').isDisabled())
  assert.equal(await fallback.locator('.rate-table tbody tr').count(), 10)
  await fallback.unrouteAll()
  await fallback.getByRole('link', { name: 'reload the page' }).click()
  await fallback.waitForLoadState('networkidle')
  assert.ok(await fallback.getByLabel('Search rates').isEnabled())
  console.log(
    'Passed ' +
      tools.length +
      ' tool routes, ad research, policy review, report transfers, budget optimization, lazy loading, annual trends, price history, affiliate comparisons, budget allocation, deep links and network recovery.',
  )
} finally {
  await browser?.close()
  await server.close()
}
