import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { paths } from '../node_modules/.ssr/render.js'
import { rates, marketPeers, rateLabel, quote } from '../src/rates.js'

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
    await page.goto(path, settle)
    assert.equal(await page.locator('h1').count(), 1, path)
    assert.equal(
      requests.some((url) => /\/assets\/rates-[^/]+\.js$/.test(url)),
      path === '/tools/rates/',
      path,
    )
    assert.ok(
      requests.every((url) => !/^https?:/.test(url) || new URL(url).origin === baseURL),
      path,
    )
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
      ' tool routes, lazy loading, mobile comparison, deep links, 404 and network recovery.',
  )
} finally {
  await browser?.close()
  await server.close()
}
