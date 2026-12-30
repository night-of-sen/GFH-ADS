import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'

// Only public benchmark controls and rendered tables. A plain GET can return
// the all-countries page even when the share URL specifies a country.
const site = 'https://adkit.so/benchmarks'
const platforms = { google: 'Google', meta: 'Meta', tiktok: 'TikTok', linkedin: 'LinkedIn' }
const priority = 'CA FR ID NL SA US AD AG AI BM BT GF KN LC MF SC SR SX TC VC VI WS YT'.split(' ')
const share = (month, platform, code) =>
  site + '?' + new URLSearchParams({ period: month, platform, country: code })
const codes = new Map([
  ['Turkey', 'TR'], ['Czech Republic', 'CZ'], ['Falkland Islands (Islas Malvinas)', 'FK'],
  ['Macao', 'MO'], ['Hong Kong', 'HK'], ['Taiwan', 'TW'],
])
const regions = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' })
for (const a of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') for (const b of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
  const label = regions.of(a + b)
  if (label && new Intl.Locale('en-' + a + b).region === a + b) codes.set(label, a + b)
}

function countryButton(page) {
  return page.getByRole('button', { name: 'Country', exact: true })
}

async function choosePlatform(page, platform) {
  const input = page.getByLabel('Platform', { exact: true })
  const name = platforms[platform] + ' Ads'
  if (await input.inputValue() === name) return
  await input.click()
  await page.getByText(name, { exact: true }).last().click()
}

async function countryList(page, monthName) {
  const supported = new Map()
  for (const platform of ['google', 'meta', 'tiktok', 'linkedin']) {
    await choosePlatform(page, platform)
    const table = page.locator('caption:visible').filter({
      hasText: new RegExp('^' + platforms[platform] + ' Ads benchmarks(?: \\(Facebook and Instagram\\))?, ' + monthName + ':'),
    }).first()
    try {
      await table.waitFor({ timeout:20000 })
    } catch (error) {
      if (error.name !== 'TimeoutError' ||
        /benchmarks could not load|too many requests|rate limit/i.test(await page.locator('body').innerText())) throw error
      console.warn('::warning::AdKit country menu unavailable for ' + platform + ' in ' + monthName)
      continue
    }
    await countryButton(page).click()
    const choices = page.getByRole('option')
    await choices.first().waitFor()
    const labels = (await choices.allTextContents()).map((s) => s.trim()).filter((s) => s !== 'All countries')
    await page.keyboard.press('Escape')
    assert.ok(labels.length, 'Empty AdKit country list for ' + platform)
    for (const label of labels) {
      const code = codes.get(label)
      if (!code) continue
      if (!supported.has(code)) supported.set(code, { code, label, platforms: [] })
      const item = supported.get(code)
      assert.equal(label, item.label, 'Ambiguous AdKit country code')
      item.platforms.push(platform)
    }
    await delay(450)
  }
  return supported
}

async function selectMarket(page, item) {
  const [platform] = item.platforms
  await choosePlatform(page, platform)
  const selector = countryButton(page)
  if ((await selector.innerText()).trim() === item.label) return
  await selector.click()
  const option = page.getByRole('option', { name: item.label, exact: true })
  await option.click()
}

async function snapshot(page, item, month, monthName) {
  // Inactive tabs keep old data while other tables load. Validate each
  // platform's own caption, date and location, including its sample text.
  const rendered = await page.evaluate(() => {
    const visible = document.body.innerText
    const tables = [...document.querySelectorAll('caption')].filter((c) =>
      c.textContent.includes('per metric')).map((c) => ({
      caption: c.textContent.trim(),
      text: c.closest('table').outerHTML.replace(/<[^>]+>/g, ' ').replaceAll('&amp;', '&')
        .replaceAll('&nbsp;', ' ').replace(/\s+/g, ' ').trim(),
    }))
    return {
      tables, usd: visible.includes('Amounts in USD'),
      failed: /benchmarks could not load|too many requests|rate limit|try again later/i.test(visible),
    }
  })
  assert.ok(!rendered.failed, 'AdKit signalled a loading or rate-limit error. Stopping this batch.')
  if (!rendered.usd || (await countryButton(page).innerText()).trim() !== item.label) return []
  const records = []
  for (const platform of item.platforms) {
    const title = platforms[platform] + ' Ads benchmarks' + (platform === 'meta' ? ' (Facebook and Instagram)' : '')
    const caption = title + ', ' + monthName + ', ' + item.label + ': 25th percentile, median and 75th percentile per metric'
    const matches = rendered.tables.filter((t) => t.caption === caption)
    assert.ok(matches.length <= 1, 'Duplicate AdKit country table')
    const text = matches[0]?.text
    if (!text || !text.includes('Typical range ' + monthName + ' ') ||
      !text.includes('advertisers ' + item.label + ' Middle 50%') &&
      !text.includes('early data (under 20 advertisers) ' + item.label + ' Middle 50%')) continue
    records.push({ code: item.code, label: item.label, platform, caption, text,
      url: share(month, platform, item.code) })
  }
  return records
}

export async function renderMarkets(month, onRecord, options = {}) {
  assert.match(month, /^20\d\d-(?:0[1-9]|1[0-2])$/)
  const skipCodes = options.skipCodes ?? new Set()
  assert.ok(skipCodes instanceof Set, 'AdKit skipCodes must be a Set')
  const requested = options.codes ? new Set(options.codes) : null
  if (requested && [...requested].every((code) => skipCodes.has(code))) return 0
  const monthName = new Date(month + '-01T00:00:00Z')
    .toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined })
  try {
    const context = await browser.newContext({ locale: 'en-US' })
    const page = await context.newPage()
    page.setDefaultTimeout(12000)
    // Country lists vary by platform and month. Start from the global view
    // so a single unsupported location cannot prevent all four lists loading.
    const response = await page.goto(site + '?period=' + month + '&platform=google',
      { waitUntil: 'domcontentloaded', timeout: 30000 })
    assert.ok(response?.ok(), 'AdKit benchmark page could not load')
    // The server sends the default Meta table before the browser restores
    // the shared filter. Do not click controls until Google is selected.
    await page.locator('caption:visible').filter({
      hasText: 'Google Ads benchmarks, ' + monthName + ':',
    }).first().waitFor({ timeout:30000 })
    const supported = await countryList(page, monthName)
    const queue = requested ?? new Set([...priority, ...supported.keys()])
    let count = 0
    for (const code of queue) {
      if (skipCodes.has(code)) continue
      const item = supported.get(code)
      if (!item) continue
      await selectMarket(page, item)
      const start = Date.now()
      let records = []
      do {
        await delay(records.length ? 650 : 1050)
        records = await snapshot(page, item, month, monthName)
      } while (Date.now() - start < 7500 && records.length < item.platforms.length)
      // Publish only platforms that matched this market and period. Omitted
      // tables may be unavailable or still show a previous or pooled view.
      for (const record of records) await onRecord(record)
      count += records.length
      if (!records.length) console.warn('No matched AdKit table for ' + code)
      // One page, one visible country selection at a time. No concurrent tabs.
      await delay(Math.max(750, 3000 - (Date.now() - start)))
    }
    return count
  } finally {
    await browser.close()
  }
}
