import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import Papa from 'papaparse'
import { chromium } from 'playwright'
import { siteServer } from '../server/index.mjs'

const endpoints = {
  google: {
    auth: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    scope: 'https://www.googleapis.com/auth/adwords',
    bearer: 'browser-fixture-google-access-token',
    code: 'google-consent-fixture-code',
  },
  meta: {
    auth: 'https://www.facebook.com/v27.0/dialog/oauth',
    token: 'https://graph.facebook.com/v27.0/oauth/access_token',
    scope: 'ads_read',
    bearer: 'browser-fixture-meta-access-token',
    code: 'meta-consent-fixture-code',
  },
  tiktok: {
    auth: 'https://business-api.tiktok.com/portal/auth',
    token: 'https://business-api.tiktok.com/open_api/v1.3/oauth2/access_token/',
    bearer: 'browser-fixture-tiktok-access-token',
    code: 'tiktok-consent-fixture-code',
  },
}
const env = {
  GOOGLE_ADS_CLIENT_ID: 'browser-fixture-google-client',
  GOOGLE_ADS_CLIENT_SECRET: 'browser-fixture-google-secret',
  GOOGLE_ADS_DEVELOPER_TOKEN: 'browser-fixture-google-developer',
  GOOGLE_ADS_VERSION: 'v26',
  META_ADS_APP_ID: 'browser-fixture-meta-client',
  META_ADS_APP_SECRET: 'browser-fixture-meta-secret',
  META_ADS_VERSION: 'v27.0',
  TIKTOK_ADS_APP_ID: 'browser-fixture-tiktok-app',
  TIKTOK_ADS_APP_SECRET: 'browser-fixture-tiktok-secret',
}
const manager = '1234567890'
const client = '9876543210'
const metaAccount = '1357913579'
const advertiser = '7123456789012345678'
const dates = { start: '2025-11-01', end: '2025-11-07' }
const customer = { currencyCode: 'USD', timeZone: 'America/New_York' }
const requested = []
const authorizations = new Map()
const fixtureErrors = []
const secrets = [
  ...Object.values(endpoints).map((provider) => provider.bearer),
  env.GOOGLE_ADS_CLIENT_SECRET,
  env.GOOGLE_ADS_DEVELOPER_TOKEN,
  env.META_ADS_APP_SECRET,
  env.TIKTOK_ADS_APP_SECRET,
]

function assertNoSecrets(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  for (const secret of secrets)
    assert.ok(!text.includes(secret), 'Browser exposed a server credential')
}

function googleCampaign(id, name, cost, value, clicks, conversions) {
  return {
    customer,
    campaign: { id, name },
    metrics: {
      costMicros: String(cost),
      impressions: '500',
      clicks: String(clicks),
      conversions,
      conversionsValue: value,
    },
  }
}

function tiktokResponse(url, init) {
  assert.equal(init.method ?? 'GET', 'GET')
  assert.equal(init.headers['Access-Token'], endpoints.tiktok.bearer)
  if (url.pathname === '/open_api/v1.3/advertiser/info/') {
    assert.deepEqual(JSON.parse(url.searchParams.get('advertiser_ids')), [advertiser])
    assert.deepEqual(JSON.parse(url.searchParams.get('fields')), [
      'advertiser_id',
      'name',
      'currency',
      'timezone',
    ])
    requested.push('tiktok:list')
    return Response.json({
      code: 0,
      data: {
        list: [
          {
            advertiser_id: advertiser,
            name: 'Fixture TikTok advertiser',
            currency: 'USD',
            timezone: 'America/Chicago',
          },
        ],
      },
    })
  }
  assert.equal(url.pathname, '/open_api/v1.3/report/integrated/get/')
  const params = url.searchParams
  const page = Number(params.get('page'))
  assert.ok([1, 2].includes(page), 'Unexpected TikTok report page')
  assert.equal(params.get('page_size'), '500')
  assert.equal(params.get('report_type'), 'BASIC')
  assert.equal(params.get('data_level'), 'AUCTION_CAMPAIGN')
  assert.equal(params.get('advertiser_id'), advertiser)
  assert.equal(params.get('start_date'), dates.start)
  assert.equal(params.get('end_date'), dates.end)
  assert.deepEqual(JSON.parse(params.get('dimensions')), ['campaign_id'])
  assert.deepEqual(JSON.parse(params.get('metrics')), [
    'campaign_name',
    'spend',
    'impressions',
    'clicks',
    'conversion',
  ])
  requested.push('tiktok:report:' + page)
  return Response.json({
    code: 0,
    data: {
      list: [
        {
          dimensions: { campaign_id: '801234567890123456' + page },
          metrics: {
            campaign_name: page === 1 ? 'Fixture TikTok awareness' : 'Fixture TikTok retargeting',
            spend: page === 1 ? '8.40' : '11.60',
            impressions: '200',
            clicks: '10',
            conversion: '2',
          },
        },
      ],
      page_info: { page, total_page: 2, total_number: 2 },
    },
  })
}

async function fixtureFetch(raw, init) {
  const url = new URL(raw)
  const endpoint = url.origin + url.pathname
  try {
    assert.equal(init.redirect, 'error')
    assert.ok(init.signal instanceof AbortSignal)
    assertNoSecrets(url.href)
    const exchanging = Object.entries(endpoints).find(([, config]) => config.token === endpoint)
    if (exchanging) {
      const [provider, config] = exchanging
      const consent = authorizations.get(provider)
      assert.ok(consent, 'Token exchange preceded browser consent')
      assert.equal(init.method, 'POST')
      if (provider === 'tiktok') {
        assert.equal(init.headers['Content-Type'], 'application/json')
        assert.deepEqual(JSON.parse(init.body), {
          app_id: env.TIKTOK_ADS_APP_ID,
          secret: env.TIKTOK_ADS_APP_SECRET,
          auth_code: config.code,
        })
        requested.push('tiktok:exchange')
        // The advertiser ID arrives as a raw 64-bit JSON number in some responses.
        return new Response(
          `{"code":0,"data":{"access_token":"${config.bearer}","advertiser_ids":[${advertiser}],"expires_in":2700}}`,
          { headers: { 'Content-Type': 'application/json' } },
        )
      }
      assert.equal(init.body.get('code'), config.code)
      assert.equal(init.body.get('redirect_uri'), consent.get('redirect_uri'))
      assert.equal(
        init.body.get('client_secret'),
        provider === 'google' ? env.GOOGLE_ADS_CLIENT_SECRET : env.META_ADS_APP_SECRET,
      )
      if (provider === 'google') {
        const hash = createHash('sha256').update(init.body.get('code_verifier')).digest('base64url')
        assert.equal(hash, consent.get('code_challenge'))
      }
      requested.push(provider + ':exchange')
      return Response.json({ access_token: config.bearer, scope: config.scope, expires_in: 2700 })
    }

    if (url.origin === 'https://googleads.googleapis.com') {
      assert.equal(init.headers.Authorization, 'Bearer ' + endpoints.google.bearer)
      assert.equal(init.headers['developer-token'], env.GOOGLE_ADS_DEVELOPER_TOKEN)
      if (url.pathname === '/v26/customers:listAccessibleCustomers') {
        assert.equal(init.method ?? 'GET', 'GET')
        requested.push('google:list')
        return Response.json({ resourceNames: ['customers/' + manager] })
      }
      assert.equal(init.method, 'POST')
      assert.equal(init.headers['login-customer-id'], manager)
      const { query } = JSON.parse(init.body)
      if (url.pathname === `/v26/customers/${manager}/googleAds:search`) {
        assert.match(query, /FROM customer_client/)
        requested.push('google:clients')
        return Response.json({
          results: [
            {
              customerClient: {
                id: client,
                descriptiveName: 'Fixture client account',
                ...customer,
              },
            },
          ],
        })
      }
      assert.equal(url.pathname, `/v26/customers/${client}/googleAds:search`)
      assert.match(query, new RegExp(`segments.date BETWEEN '${dates.start}' AND '${dates.end}'`))
      requested.push('google:report')
      return Response.json({
        results: [
          googleCampaign('101', 'Fixture brand search', 12500000, 100, 25, 5),
          googleCampaign('102', 'Fixture generic search', 20250000, 75, 18, 3),
        ],
      })
    }

    if (url.origin === 'https://business-api.tiktok.com') return tiktokResponse(url, init)

    assert.equal(url.origin, 'https://graph.facebook.com')
    assert.equal(init.method ?? 'GET', 'GET')
    assert.equal(init.headers.Authorization, 'Bearer ' + endpoints.meta.bearer)
    if (url.pathname === '/v27.0/me/adaccounts') {
      requested.push('meta:list')
      return Response.json({
        data: [
          {
            account_id: metaAccount,
            name: 'Fixture Meta account',
            currency: 'USD',
            timezone_name: 'UTC',
          },
        ],
      })
    }
    assert.equal(url.pathname, `/v27.0/act_${metaAccount}/insights`)
    assert.deepEqual(JSON.parse(url.searchParams.get('time_range')), {
      since: dates.start,
      until: dates.end,
    })
    requested.push('meta:report')
    return Response.json({
      data: [
        {
          campaign_id: '201',
          campaign_name: 'Fixture catalog ads',
          account_currency: 'USD',
          spend: '15.25',
          impressions: '300',
          inline_link_clicks: '25',
          actions: [{ action_type: 'purchase', value: '4' }],
          action_values: [{ action_type: 'purchase', value: '80' }],
        },
      ],
    })
  } catch (error) {
    fixtureErrors.push(error)
    throw error
  }
}

async function closeServer(server) {
  if (server?.listening) {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    )
  }
}

const reservation = createServer().listen(0, '127.0.0.1')
await once(reservation, 'listening')
const { port } = reservation.address()
await closeServer(reservation)
const origin = 'http://127.0.0.1:' + port

let browser
let server
try {
  server = siteServer({ env: { ...env, ADS_ORIGIN: origin }, fetcher: fixtureFetch }).listen(
    port,
    '127.0.0.1',
  )
  await once(server, 'listening')
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const context = await browser.newContext({
    baseURL: origin,
    serviceWorkers: 'block',
    acceptDownloads: true,
  })
  const apiBodies = []
  // Record JSON before the app navigates away after a successful connect request.
  await context.exposeBinding('recordAccountFixtureBody', (_source, text) => {
    apiBodies.push(text)
  })
  await context.addInitScript(() => {
    const fetch = window.fetch.bind(window)
    window.fetch = async (...args) => {
      const response = await fetch(...args)
      if (response.ok && response.url.startsWith(location.origin + '/api/ads/')) {
        await window.recordAccountFixtureBody(await response.clone().text())
      }
      return response
    }
  })
  const unexpected = []
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin === origin) return route.continue()
    const match = Object.entries(endpoints).find(
      ([, config]) => config.auth === url.origin + url.pathname,
    )
    if (!match) {
      unexpected.push(url.origin + url.pathname)
      return route.abort()
    }
    try {
      const [provider, config] = match
      assertNoSecrets(url.href)
      const params = url.searchParams
      assert.match(params.get('state'), /^[\w-]{43}$/)
      const redirect = new URL(params.get('redirect_uri'))
      assert.equal(redirect.href, origin + '/api/ads/callback/' + provider)
      if (provider === 'tiktok') assert.equal(params.get('app_id'), env.TIKTOK_ADS_APP_ID)
      else assert.equal(params.get('scope'), config.scope)
      if (provider === 'google') assert.equal(params.get('code_challenge_method'), 'S256')
      authorizations.set(provider, params)
      redirect.searchParams.set('state', params.get('state'))
      redirect.searchParams.set(provider === 'tiktok' ? 'auth_code' : 'code', config.code)
      const href = redirect.href.replaceAll('&', '&amp;')
      return route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><h1>Mock ${provider} consent</h1><a href="${href}">Authorize fixture access</a>`,
      })
    } catch (error) {
      fixtureErrors.push(error)
      return route.abort()
    }
  })
  const page = await context.newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const status = () => page.evaluate(async () => (await fetch('/api/ads/status')).json())
  const cookie = async () => (await context.cookies(origin)).find((item) => item.name === 'gfh_ads')
  const platform = (label) =>
    page.getByRole('group', { name: 'Reporting platforms' }).getByRole('button', { name: label })
  const report = () => page.getByRole('region', { name: 'Imported campaigns' })
  const table = () => page.getByRole('region', { name: 'Campaign metrics' }).getByRole('table')
  const action = (name) => page.getByRole('button', { name, exact: true })
  const loadDates = async () => {
    await page.getByLabel('Start date', { exact: true }).fill(dates.start)
    await page.getByLabel('End date', { exact: true }).fill(dates.end)
    await action('Import campaigns').click()
  }
  async function consent(provider, label) {
    await action('Connect ' + label).click()
    const approval = page.getByRole('link', { name: 'Authorize fixture access', exact: true })
    await approval.waitFor()
    const pending = await cookie()
    assert.equal(pending?.httpOnly, true)
    assert.equal(pending.sameSite, 'Lax')
    assertNoSecrets(pending)
    await approval.click()
    await page.waitForURL((value) => value.searchParams.get('connection') === 'connected')
    await action('List ad accounts').waitFor()
    const connected = await cookie()
    assert.equal(connected?.httpOnly, true)
    assert.notEqual(connected.value, pending.value)
    assertNoSecrets(connected)
    assert.equal(new URL(page.url()).searchParams.get('channel'), provider)
  }

  await page.goto('/tools/accounts/')
  assert.equal(await page.locator('h1').innerText(), 'Ad account reports')
  await consent('google', 'Google Ads')
  await platform(/Meta Ads/).click()
  await consent('meta', 'Meta Ads')
  assert.deepEqual(Object.keys((await status()).connected).sort(), ['google', 'meta'])
  await action('List ad accounts').click()
  await page.getByRole('option', { name: /Fixture Meta account/ }).waitFor({ state: 'attached' })
  await loadDates()
  await table()
    .getByRole('row', { name: /Fixture catalog ads/ })
    .waitFor()

  await platform(/Google Ads/).click()
  await action('List ad accounts').click()
  await action('Browse this manager’s clients').click()
  await page.getByRole('option', { name: /Fixture client account/ }).waitFor({ state: 'attached' })
  assert.equal(await page.getByLabel('Ad account').inputValue(), client)
  await loadDates()
  const brand = table().getByRole('row', { name: /Fixture brand search/ })
  await brand.waitFor()
  assert.equal(await table().getByRole('row').count(), 4)
  assert.match(await report().innerText(), /\$48\.00/)
  assert.equal(await brand.getByRole('cell').nth(5).innerText(), '—')
  assert.equal(await brand.getByRole('cell').nth(6).innerText(), '$100.00')
  await page.getByRole('checkbox', { name: /verified Google conversion values/ }).check()
  assert.equal(await brand.getByRole('cell').nth(5).innerText(), '$100.00')

  const pendingDownload = page.waitForEvent('download')
  await page.getByText('Export report', { exact: true }).click()
  const csv = await readFile(await (await pendingDownload).path(), 'utf8')
  const exported = Papa.parse(csv, { header: true, skipEmptyLines: true })
  assert.deepEqual(exported.errors, [])
  assert.deepEqual(
    exported.data.map((row) => row.Revenue),
    ['80', '100', '75'],
  )
  assertNoSecrets(csv)
  assertNoSecrets(await context.storageState({ indexedDB: true }))
  assertNoSecrets(
    await page.evaluate(() => ({
      session: { ...sessionStorage },
      local: { ...localStorage },
      cookies: document.cookie,
    })),
  )

  await platform(/Meta Ads/).click()
  await action('Disconnect').click()
  await action('Connect Meta Ads').waitFor()
  assert.deepEqual(Object.keys((await status()).connected), ['google'])
  assert.equal(await table().getByRole('row').count(), 3)
  assert.ok(await cookie())

  await report().getByRole('button', { name: 'Optimize budget', exact: true }).click()
  await page.waitForURL('**/tools/optimize/?source=report')
  await page
    .getByRole('status')
    .filter({ hasText: /Account report/ })
    .waitFor()
  assert.equal(await page.getByLabel('Total budget', { exact: true }).inputValue(), '32.75')
  const names = page.getByLabel('Channel name', { exact: true })
  assert.equal(await names.count(), 2)
  assert.match(await names.first().inputValue(), /Fixture brand search/)
  assert.equal(await page.evaluate(() => sessionStorage.getItem('gfh-report-in-transit')), null)
  await action('Optimize budget').click()
  await page.getByRole('heading', { name: 'Budget recommendation' }).waitFor()

  await page.goto('/tools/accounts/')
  await action('Disconnect').click()
  await action('Connect Google Ads').waitFor()
  assert.deepEqual((await status()).connected, {})
  assert.equal(await cookie(), undefined)

  await platform(/TikTok Ads/).click()
  await consent('tiktok', 'TikTok Ads')
  assert.deepEqual(Object.keys((await status()).connected), ['tiktok'])
  await action('List ad accounts').click()
  await page
    .getByRole('option', { name: /Fixture TikTok advertiser/ })
    .waitFor({ state: 'attached' })
  assert.equal(await page.getByLabel('Ad account').inputValue(), advertiser)
  await loadDates()
  const awareness = table().getByRole('row', {
    name: /8012345678901234561.*Fixture TikTok awareness/,
  })
  const retargeting = table().getByRole('row', {
    name: /8012345678901234562.*Fixture TikTok retargeting/,
  })
  await awareness.waitFor()
  await retargeting.waitFor()
  assert.equal(await table().getByRole('row').count(), 3)
  assert.match(await report().innerText(), /\$20\.00/)
  assert.equal(await retargeting.getByRole('cell').nth(5).innerText(), '—')
  await report().getByLabel('Find campaigns', { exact: true }).fill('retargeting')
  await report().getByRole('status').filter({ hasText: '1 of 2 campaigns match' }).waitFor()
  await awareness.waitFor({ state: 'hidden' })
  assert.equal(await table().getByRole('row').count(), 2)
  assert.match(await report().innerText(), /\$11\.60/)
  await action('Reset filters').click()
  await awareness.waitFor()
  assert.match(await report().innerText(), /\$20\.00/)
  assertNoSecrets(await context.storageState({ indexedDB: true }))
  assertNoSecrets(
    await page.evaluate(() => ({ session: { ...sessionStorage }, cookie: document.cookie })),
  )

  await action('Clear results').click()
  await report().waitFor({ state: 'hidden' })
  assert.deepEqual(Object.keys((await status()).connected), ['tiktok'])
  await loadDates()
  await retargeting.waitFor()
  await action('Disconnect').click()
  await action('Connect TikTok Ads').waitFor()
  await report().waitFor({ state: 'hidden' })
  assert.deepEqual((await status()).connected, {})
  assert.equal(await cookie(), undefined)
  assertNoSecrets(await context.storageState({ indexedDB: true }))
  assertNoSecrets(
    await page.evaluate(() => ({
      session: { ...sessionStorage },
      local: { ...localStorage },
      cookies: document.cookie,
      html: document.documentElement.outerHTML,
    })),
  )
  assert.ok(apiBodies.length >= 10)
  for (const body of apiBodies) assertNoSecrets(body)
  assert.deepEqual(unexpected, [])
  assert.deepEqual(errors, [])
  assert.deepEqual(fixtureErrors, [])
  assert.deepEqual(requested, [
    'google:exchange',
    'meta:exchange',
    'meta:list',
    'meta:report',
    'google:list',
    'google:clients',
    'google:report',
    'tiktok:exchange',
    'tiktok:list',
    'tiktok:report:1',
    'tiktok:report:2',
    'tiktok:report:1',
    'tiktok:report:2',
  ])
  console.log(
    'Passed mocked Google, Meta and TikTok consent, manager and paginated reporting, filtering, CSV, optimizer transfer, clear, disconnect and credential isolation.',
  )
} catch (error) {
  if (fixtureErrors.length)
    throw new AggregateError([error, ...fixtureErrors], 'Mocked account browser checks failed')
  throw error
} finally {
  await browser?.close()
  await closeServer(server)
}
