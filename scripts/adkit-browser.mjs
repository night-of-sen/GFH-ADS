import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'

// Only public benchmark controls and rendered tables. A plain GET can return
// the all-countries page even when the share URL specifies a country.
const site = 'https://adkit.so/benchmarks'
const platforms = { google: 'Google', meta: 'Meta', tiktok: 'TikTok', linkedin: 'LinkedIn' }
const priority = 'MF AI CA FR ID NL SA US AD AG BM BT GF KN LC SC SR SX TC VC VI WS YT'.split(' ')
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

// Observe status codes only. The dashboard's HTML supplies the prices.
function watchAccess(page) {
  let blocked
  page.on('response', response => {
    if ([403, 429].includes(response.status()) && /(^|\.)adkit\.so$/.test(new URL(response.url()).hostname))
      blocked = response.status()
  })
  return () => assert.ok(!blocked, 'AdKit HTTP ' + blocked + '. Stopping this batch.')
}

export function checkDashboard(text) {
  const limit = text.match(/too many requests|rate limit|try again later|access denied/i)
  assert.ok(!limit, 'AdKit access warning: ' + limit?.[0] + '. Stopping this batch.')
  if (/benchmarks could not load/i.test(text))
    throw Object.assign(new Error('AdKit: benchmarks could not load.'), {code:'ADKIT_LOAD_FAILED'})
}

async function choosePlatform(page, platform) {
  const input = page.getByLabel('Platform', { exact: true })
  const name = platforms[platform] + ' Ads'
  if (await input.inputValue() === name) return
  await input.click()
  await page.getByText(name, { exact: true }).last().click()
}

async function countryList(page, monthName, selected, checkAccess, expired) {
  const supported = new Map()
  for (const platform of selected) {
    if (expired()) break
    checkAccess()
    await choosePlatform(page, platform)
    const table = page.locator('caption:visible').filter({
      hasText: new RegExp('^' + platforms[platform] + ' Ads benchmarks(?: \\(Facebook and Instagram\\))?, ' + monthName + ':'),
    }).first()
    try {
      await table.waitFor({ timeout:20000 })
    } catch (error) {
      checkAccess()
      checkDashboard(await page.locator('body').innerText())
      if (error.name !== 'TimeoutError') throw error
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

async function selectMarket(page, label) {
  const selector = countryButton(page)
  if ((await selector.innerText()).trim() === label) return
  await selector.click()
  const option = page.getByRole('option', { name: label, exact: true })
  await option.click()
}

export function dashboardRange(text, period, partial) {
  const match = text.match(/(([A-Z][a-z]{2}) 1 to ([A-Z][a-z]{2}) (\d{1,2}), (20\d\d)) - Amounts in USD/)
  if (!match) return null
  const [, range, first, last, day, year] = match
  const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
  const annual = period.length === 4
  const month = annual ? 0 : Number(period.slice(-2)) - 1
  const end = months.indexOf(last)
  const lastDay = new Date(Date.UTC(Number(year), end + 1, 0)).getUTCDate()
  if (year !== period.slice(0, 4) || first !== months[month] || end < 0 ||
    (!annual && end !== month) || Number(day) < 1 || Number(day) > lastDay ||
    (!partial && (Number(day) !== lastDay || (annual && end !== 11)))) return null
  return range
}

async function snapshot(page, item, month, monthName, active, partial) {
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
      tables, visible,
      platform: document.querySelector('input[aria-label="Platform"]')?.value,
      industry: document.querySelector('input[aria-label="Industry"]')?.value,
    }
  })
  rendered.country = (await countryButton(page).innerText()).trim()
  return matchingTables(rendered, item, month, monthName, active, partial)
}

export function matchingTables(rendered, item, month, monthName, active, partial) {
  checkDashboard(rendered.visible)
  const range = dashboardRange(rendered.visible, month, partial)
  if (!range || rendered.visible.includes('Loading new numbers') || rendered.industry !== 'All industries' ||
    rendered.platform !== platforms[active] + ' Ads' || rendered.country !== item.label ||
    codes.get(item.label) !== item.code)
    return { records: [], insufficient: false }
  const records = []
  let insufficient = false
  // Platforms can have different cut-off dates in a period in progress.
  // Only the selected platform owns the visible date range.
  for (const platform of partial ? [active] : item.platforms) {
    const title = platforms[platform] + ' Ads benchmarks' + (platform === 'meta' ? ' (Facebook and Instagram)' : '')
    const caption = title + ', ' + monthName + ', ' + item.label + ': 25th percentile, median and 75th percentile per metric'
    const matches = rendered.tables.filter((t) => t.caption === caption)
    assert.ok(matches.length <= 1, 'Duplicate AdKit country table')
    const text = matches[0]?.text
    if (text?.includes('CPM Cost per 1,000 impressions — — — Not enough cohort data') &&
      text.includes('CPC Cost per click — — — Not enough cohort data')) {
      if (platform === active) insufficient = true
      continue
    }
    if (!text || !text.includes('Typical range ' + monthName + ' ') ||
      !text.includes('advertisers ' + item.label + ' Middle 50%') &&
      !text.includes('early data (under 20 advertisers) ' + item.label + ' Middle 50%')) continue
    records.push({ code: item.code, label: item.label, platform, caption, text, range,
      url: share(month, platform, item.code) })
  }
  return { records, insufficient }
}

export function marketPlan(month, options = {}) {
  assert.match(month, /^20\d\d(?:-(?:0[1-9]|1[0-2]))?$/)
  const selected = options.platforms ?? Object.keys(platforms)
  assert.ok(Array.isArray(selected) && selected.length && selected.every(p => Object.hasOwn(platforms, p)),
    'Invalid AdKit platforms')
  const skipCodes = options.skipCodes ?? new Set()
  assert.ok(skipCodes instanceof Set, 'AdKit skipCodes must be a Set')
  const seen = options.skipPairs ?? new Set()
  assert.ok(seen instanceof Set, 'AdKit skipPairs must be a Set')
  const skipPairs = new Set(seen)
  const requested = options.codes ? new Set(options.codes) : null
  const restrictions = new Map(Object.entries(options.codesByPlatform ?? {}).map(([platform, list]) => {
    assert.ok(Object.hasOwn(platforms, platform) && Array.isArray(list) &&
      list.every(code => /^[A-Z]{2}$/.test(code)), 'Invalid AdKit platform market list')
    return [platform, new Set(list)]
  }))
  const periodName = month.length === 4 ? month : new Date(month + '-01T00:00:00Z')
    .toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const monthName = periodName + (options.partial ? ' so far' : '')
  const needed = (platform, code) => selected.includes(platform) && (!requested || requested.has(code)) &&
    (!restrictions.has(platform) || restrictions.get(platform).has(code)) &&
    !skipCodes.has(code) && !skipPairs.has(platform + '-' + code)
  const pending = [...new Set(selected)].filter(platform => {
    const candidates = requested ?? restrictions.get(platform)
    return !candidates || [...candidates].some(code => needed(platform, code))
  })
  return { monthName, requested, pending, needed, mark: (platform, code) => skipPairs.add(platform + '-' + code) }
}

export async function renderMarkets(month, onRecord, options = {}) {
  const { monthName, requested, pending, needed, mark } = marketPlan(month, options)
  if (!pending.length) return 0
  const expired = () => options.deadline != null && Date.now() >= options.deadline
  const timedOut = (count) => {
    console.warn('::warning::AdKit ' + month + ' collection deadline reached after ' + count + ' verified tables')
    return count
  }
  if (expired()) return timedOut(0)
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined })
  const unverified = new Set()
  try {
    const context = await browser.newContext({ locale: 'en-US' })
    const page = await context.newPage()
    const checkAccess = watchAccess(page)
    page.setDefaultTimeout(12000)
    // Country lists vary by platform and month. Start from the global view
    // so a single unsupported location cannot prevent all four lists loading.
    const response = await page.goto(site + '?period=' + month + '&platform=google',
      { waitUntil: 'domcontentloaded', timeout: 30000 })
    checkAccess()
    assert.ok(response?.ok(), 'AdKit benchmark page could not load')
    // The server sends the default Meta table before the browser restores
    // the shared filter. Do not click controls until Google is selected.
    await page.locator('caption:visible').filter({
      hasText: 'Google Ads benchmarks, ' + monthName + ':',
    }).first().waitFor({ timeout:30000 }).catch(async error => {
      checkAccess()
      checkDashboard(await page.locator('body').innerText())
      throw error
    })
    const supported = await countryList(page, monthName, pending, checkAccess, expired)
    const queue = requested ?? new Set([...priority, ...supported.keys()])
    for (const code of queue) {
      for (const platform of supported.get(code)?.platforms ?? [])
        if (needed(platform, code)) unverified.add(platform + '-' + code)
    }
    let count = 0
    let loadErrors = 0
    // Inactive tables sometimes keep a prior country indefinitely. Select
    // each missing platform explicitly, without repeating verified pairs.
    for (const platform of pending) {
      if (expired()) return timedOut(count)
      const countries = [...queue].filter(code => needed(platform, code) &&
        supported.get(code)?.platforms.includes(platform))
      if (!countries.length) continue
      checkAccess()
      await selectMarket(page, 'All countries')
      await choosePlatform(page, platform)
      await delay(1200)
      for (const code of countries) {
        if (expired()) return timedOut(count)
        checkAccess()
        const item = supported.get(code)
        await selectMarket(page, item.label)
        const start = Date.now()
        let records, insufficient
        do {
          await delay(950)
          if (expired()) return timedOut(count)
          checkAccess()
          let result
          try {
            result = await snapshot(page, item, month, monthName, platform, options.partial)
          } catch (error) {
            checkAccess()
            if (error.code !== 'ADKIT_LOAD_FAILED') throw error
            console.warn('::warning::AdKit could not load ' + platform + '-' + code + '. Skipping this market.')
            if (++loadErrors >= 2) {
              console.warn('::warning::Stopping AdKit batch after two loading errors')
              return count
            }
            if (options.deadline != null && Date.now() + 20000 >= options.deadline) return timedOut(count)
            await delay(20000)
            records = undefined
            break
          }
          records = result.records
          insufficient = result.insufficient
        } while (Date.now() - start < 10500 && !insufficient && !records.some(r => r.platform === platform))
        if (!records) continue
        for (const record of records) {
          if (!needed(record.platform, code)) continue
          await onRecord(record)
          mark(record.platform, code)
          unverified.delete(record.platform + '-' + code)
          count++
        }
        if (needed(platform, code)) console.warn('::warning::AdKit ' + platform + '-' + code +
          (insufficient ? ' has insufficient samples' : ' was not verified within the time limit'))
        // One page, one visible country selection at a time. No concurrent tabs.
        await delay(Math.max(1000, 6000 - (Date.now() - start)))
      }
    }
    return count
  } finally {
    await browser.close()
    if (unverified.size) console.warn('::warning::AdKit ' + month + ' unverified market reports (' +
      unverified.size + '): ' + [...unverified].join(', '))
  }
}
