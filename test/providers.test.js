import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, createHmac } from 'node:crypto'
import {
  accounts,
  authorizationUrl,
  checkPeriod,
  exchange,
  providerConfig,
  report,
  ReportError,
} from '../server/providers.mjs'

const env = {
  GOOGLE_ADS_CLIENT_ID: 'google-test-id',
  GOOGLE_ADS_CLIENT_SECRET: 'google-test-secret',
  GOOGLE_ADS_DEVELOPER_TOKEN: 'google-test-developer',
  GOOGLE_ADS_VERSION: 'v26',
  META_ADS_APP_ID: 'meta-test-id',
  META_ADS_APP_SECRET: 'meta-test-secret',
  META_ADS_VERSION: 'v27.0',
  TIKTOK_ADS_APP_ID: 'tiktok-test-id',
  TIKTOK_ADS_APP_SECRET: 'tiktok-test-secret',
}
const configs = providerConfig(env)
const google = 'https://googleads.googleapis.com/v26/'
const graph = 'https://graph.facebook.com/v27.0/'
const tiktok = 'https://business-api.tiktok.com/open_api/v1.3/'
const scope = 'https://www.googleapis.com/auth/adwords'
const code = 'sample+code & proof'
const token = 'fixture-token-only'
const period = { start: '2024-02-01', end: '2024-02-29' }
const request = { account: '101', ...period }
const pending = (provider) => ({
  provider,
  redirect: 'https://example.test/callback/' + provider,
  verifier: 'v'.repeat(43),
  state: 'state + &',
})
const connection = (provider) => ({
  provider,
  token,
  advertisers: ['101'],
  allowed: new Map([['/101', { id: '101', currency: 'USD', zone: 'UTC' }]]),
})

// Only scripted in-memory Responses. Inspect captured requests outside the fetcher
// because the provider adapter turns thrown network errors into ReportError.
function fixture(...responses) {
  const calls = []
  async function fetcher(url, options) {
    calls.push({ url: new URL(url), ...options })
    const next = responses.shift()
    if (next instanceof Error) throw next
    if (next instanceof Response) return next
    if (next === undefined) throw new Error('Unexpected request')
    return Response.json(next)
  }
  fetcher.calls = calls
  return fetcher
}

function inspect(call, endpoint, method = 'GET') {
  assert.equal(call.url.origin + call.url.pathname, endpoint)
  assert.equal(call.method || 'GET', method)
  assert.equal(call.redirect, 'error')
  assert.ok(call.signal instanceof AbortSignal)
  assert.ok(!call.url.href.includes(token))
  return Object.fromEntries(call.url.searchParams)
}
const failure = (status) => (error) => {
  assert.ok(error instanceof ReportError)
  assert.equal(error.status, status)
  assert.doesNotMatch(error.message, /fixture-token-only|sample\+code|test-secret|private-payload/)
  return true
}

const customer = { currencyCode: 'USD', timeZone: 'America/New_York' }
const googleRow = {
  customer,
  campaign: { id: '007', name: 'Brand\nvideo' },
  metrics: {
    costMicros: '1234567',
    impressions: '10',
    clicks: '3',
    conversions: 1.5,
    conversionsValue: -2.75,
  },
}
const metaRow = {
  campaign_id: '20',
  campaign_name: 'Spring',
  account_currency: 'USD',
  spend: '20.55',
}
const action = (action_type, value) => ({ action_type, value })
const ttPage = (id, page, total_page, total_number) => ({
  code: 0,
  data: {
    list: [
      {
        dimensions: { campaign_id: id },
        metrics: {
          campaign_name: 'Launch',
          spend: '8.4',
          impressions: '100',
          clicks: '5',
          conversion: '2',
        },
      },
    ],
    page_info: { page, total_page, total_number },
  },
})

test('only fully configured providers are available and version settings cannot replace endpoints', () => {
  assert.deepEqual(providerConfig({}), {})
  assert.deepEqual(
    providerConfig({
      GOOGLE_ADS_CLIENT_ID: 'a',
      GOOGLE_ADS_CLIENT_SECRET: 'b',
      META_ADS_APP_ID: 'c',
      TIKTOK_ADS_APP_SECRET: 'd',
    }),
    {},
  )
  assert.equal(configs.google.base, google)
  assert.equal(configs.meta.base, graph)
  assert.throws(() => providerConfig({ ...env, GOOGLE_ADS_VERSION: 'v26/other' }), /version/)
  assert.throws(
    () => providerConfig({ ...env, META_ADS_VERSION: 'https://example.test' }),
    /version/,
  )
})

test('authorization directs browsers to the correct provider, preserves state and keeps secrets out', () => {
  const endpoints = {
    google: 'https://accounts.google.com/o/oauth2/v2/auth',
    meta: 'https://www.facebook.com/v27.0/dialog/oauth',
    tiktok: 'https://business-api.tiktok.com/portal/auth',
  }
  for (const provider of Object.keys(endpoints)) {
    const p = pending(provider)
    const url = new URL(authorizationUrl(configs[provider], p))
    assert.equal(url.origin + url.pathname, endpoints[provider])
    const params = Object.fromEntries(url.searchParams)
    assert.equal(params.state, p.state)
    assert.equal(params.redirect_uri, p.redirect)
    assert.equal(params[provider === 'tiktok' ? 'app_id' : 'client_id'], configs[provider].client)
    assert.doesNotMatch(url.href, /test-secret|test-developer|code_verifier/)
    if (provider === 'google') {
      assert.equal(params.scope, scope)
      assert.equal(params.code_challenge_method, 'S256')
      assert.equal(
        params.code_challenge,
        createHash('sha256').update(p.verifier).digest('base64url'),
      )
      assert.equal(params.access_type, 'online')
    }
    if (provider === 'meta') assert.equal(params.scope, 'ads_read')
  }
})

test('Google and Meta exchange form-encoded codes with the exact redirect and bounded session lifetimes', async () => {
  for (const provider of ['google', 'meta']) {
    const cfg = configs[provider],
      p = pending(provider)
    const fetcher = fixture({
      access_token: token,
      expires_in: provider === 'google' ? 60 : 86400,
      scope: provider === 'google' ? scope : 'ads_read',
    })
    const start = Date.now()
    const conn = await exchange(fetcher, cfg, p, code)
    const duration = (provider === 'google' ? 60 : 2700) * 1000
    assert.ok(conn.expires >= start + duration && conn.expires <= Date.now() + duration)
    assert.equal(conn.token, token)
    assert.equal(conn.provider, provider)
    assert.equal(conn.allowed.size, 0)
    assert.equal(fetcher.calls.length, 1)
    const call = fetcher.calls[0]
    assert.deepEqual(
      inspect(
        call,
        provider === 'google'
          ? 'https://oauth2.googleapis.com/token'
          : graph + 'oauth/access_token',
        'POST',
      ),
      {},
    )
    assert.ok(call.body instanceof URLSearchParams)
    assert.deepEqual(Object.fromEntries(call.body), {
      client_id: cfg.client,
      client_secret: cfg.secret,
      redirect_uri: p.redirect,
      code,
      ...(provider === 'google'
        ? { grant_type: 'authorization_code', code_verifier: p.verifier }
        : {}),
    })
  }
})

test('token exchange rejects missing tokens, wrong Google scopes, expired sessions and invalid advertiser IDs', async () => {
  for (const [provider, body, status] of [
    ['meta', {}, 502],
    ['google', { access_token: token, scope: 'profile email' }, 502],
    ['google', { access_token: token, expires_in: 0 }, 401],
    ['tiktok', { code: 0, data: { access_token: token, advertiser_ids: ['invalid'] } }, 502],
    ['tiktok', { code: 0, data: { access_token: token } }, 502],
  ])
    await assert.rejects(
      exchange(fixture(body), configs[provider], pending(provider), code),
      failure(status),
    )
})

test('Google lists accessible managers, scopes client IDs and converts cost micros without rounding', async () => {
  const conn = connection('google')
  const fetcher = fixture(
    { resourceNames: ['customers/123', 'customers/456'] },
    { results: [{ customerClient: { id: '789', descriptiveName: 'West', ...customer } }] },
    {
      results: [googleRow, { ...googleRow, campaign: { id: '008' }, metrics: { costMicros: '0' } }],
    },
    { results: [] },
  )
  const direct = await accounts(fetcher, configs.google, conn)
  assert.deepEqual(
    direct.map((a) => a.id),
    ['123', '456'],
  )
  assert.ok(!conn.allowed.has('/101'))
  const clients = await accounts(fetcher, configs.google, conn, '123')
  assert.deepEqual(clients, [
    { id: '789', manager: '123', currency: 'USD', zone: customer.timeZone, name: 'West' },
  ])
  const input = { ...period, account: '789', manager: '123' }
  for (const manager of ['', '456'])
    await assert.rejects(report(fetcher, configs.google, conn, { ...input, manager }), failure(403))
  const result = await report(fetcher, configs.google, conn, input)
  assert.deepEqual(result, {
    ...period,
    account: '789',
    currency: 'USD',
    zone: customer.timeZone,
    provider: 'google',
    rows: [
      {
        campaign: '[007] Brand video',
        channel: 'Google Ads',
        spend: 1.234567,
        impressions: 10,
        clicks: 3,
        conversions: 1.5,
        revenue: -2.75,
      },
      {
        campaign: '[008] Campaign',
        channel: 'Google Ads',
        spend: 0,
        impressions: null,
        clicks: null,
        conversions: null,
        revenue: null,
      },
    ],
  })
  assert.deepEqual(await accounts(fetcher, configs.google, conn, '456'), [])
  assert.ok(!conn.allowed.has('123/789'))
  assert.equal(fetcher.calls.length, 4)
  const [list, manager, stats] = fetcher.calls
  const headers = { Authorization: 'Bearer ' + token, 'developer-token': configs.google.developer }
  assert.deepEqual(inspect(list, google + 'customers:listAccessibleCustomers'), {})
  assert.deepEqual(list.headers, headers)
  for (const [id, call] of [
    ['123', manager],
    ['789', stats],
  ]) {
    assert.deepEqual(inspect(call, google + 'customers/' + id + '/googleAds:search', 'POST'), {})
    assert.deepEqual(call.headers, {
      ...headers,
      'login-customer-id': '123',
      'Content-Type': 'application/json',
    })
  }
  assert.match(
    JSON.parse(manager.body).query,
    /FROM customer_client WHERE customer_client.manager = FALSE AND customer_client.status = 'ENABLED' LIMIT 2001$/,
  )
  const { query } = JSON.parse(stats.body)
  assert.match(query, /metrics.cost_micros/)
  assert.match(query, /segments.date BETWEEN '2024-02-01' AND '2024-02-29' LIMIT 2001$/)
})

test('Google rejects mixed currencies, unsafe micros, partial pages and repeated campaign IDs', async () => {
  for (const [body, status] of [
    [
      {
        results: [
          googleRow,
          { ...googleRow, campaign: { id: '2' }, customer: { currencyCode: 'EUR' } },
        ],
      },
      502,
    ],
    [{ results: [{ ...googleRow, customer: {} }] }, 502],
    [{ results: [{ ...googleRow, metrics: { costMicros: '9007199254740993' } }] }, 502],
    [{ results: [{ ...googleRow, metrics: { costMicros: '3.1' } }] }, 502],
    [{ results: [googleRow, googleRow] }, 502],
    [{ results: [googleRow], nextPageToken: 'more' }, 422],
  ])
    await assert.rejects(
      report(fixture(body), configs.google, connection('google'), request),
      failure(status),
    )
})

test('Google rejects an array masquerading as a customer resource name', async () => {
  const conn = connection('google')
  const fetcher = fixture({ resourceNames: ['customers/102', ['customers/103']] })
  await assert.rejects(accounts(fetcher, configs.google, conn), failure(502))
  assert.deepEqual([...conn.allowed.keys()], ['/101'])
})

test('Google rejects an array masquerading as cost micros', async () => {
  const metrics = { ...googleRow.metrics, costMicros: ['1700000'] }
  const fetcher = fixture({ results: [{ ...googleRow, metrics }] })
  await assert.rejects(report(fetcher, configs.google, connection('google'), request), failure(502))
})

test('Meta uses page cursors on a fixed host, selects one purchase type and matches only its own value', async () => {
  const conn = connection('meta')
  const fetcher = fixture(
    { data: [{ account_id: '101', name: 'Primary', timezone_name: 'UTC', currency: 'USD' }] },
    {
      data: [
        {
          ...metaRow,
          impressions: '500',
          inline_link_clicks: '12',
          clicks: 30,
          actions: [action('purchase', '3'), action('omni_purchase', '4')],
          action_values: [action('purchase', '300'), action('omni_purchase', '360')],
        },
      ],
      paging: { next: 'https://outside.example/ignored', cursors: { after: 'a+b & next' } },
    },
    {
      data: [
        {
          ...metaRow,
          campaign_id: '21',
          actions: [action('purchase', '0')],
          action_values: [action('purchase', '0')],
        },
        {
          ...metaRow,
          campaign_id: '22',
          actions: [action('omni_purchase', '2')],
          action_values: [action('purchase', '99')],
        },
        { ...metaRow, campaign_id: '23', actions: [action('link_click', '19')] },
      ],
    },
  )
  await accounts(fetcher, configs.meta, conn)
  const result = await report(fetcher, configs.meta, conn, request)
  assert.deepEqual(result.rows[0], {
    channel: 'Meta Ads',
    campaign: '[20] Spring',
    spend: 20.55,
    impressions: 500,
    clicks: 12,
    conversions: 4,
    revenue: 360,
  })
  assert.deepEqual(
    result.rows.slice(1).map((r) => [r.conversions, r.revenue]),
    [
      [0, 0],
      [2, null],
      [null, null],
    ],
  )
  const common = {
    limit: '250',
    appsecret_proof: createHmac('sha256', configs.meta.secret).update(token).digest('hex'),
  }
  const params = {
    ...common,
    level: 'campaign',
    time_range: JSON.stringify({ since: period.start, until: period.end }),
    fields:
      'campaign_id,campaign_name,account_currency,spend,impressions,inline_link_clicks,actions,action_values',
  }
  assert.equal(fetcher.calls.length, 3)
  for (const call of fetcher.calls) assert.equal(call.headers.Authorization, 'Bearer ' + token)
  const [list, first, next] = fetcher.calls
  assert.deepEqual(inspect(list, graph + 'me/adaccounts'), {
    ...common,
    fields: 'account_id,name,currency,timezone_name',
  })
  assert.deepEqual(inspect(first, graph + 'act_101/insights'), params)
  assert.deepEqual(inspect(next, graph + 'act_101/insights'), { ...params, after: 'a+b & next' })
})

test('Meta discards invalid rows, partial pages and mixed currency responses', async () => {
  for (const invalid of [
    { account_currency: 'EUR' },
    { spend: undefined },
    { spend: '-1' },
    { spend: 1e13 },
    { impressions: '1.5' },
    { inline_link_clicks: 'invalid' },
    { actions: {} },
    { campaign_id: 'test' },
  ])
    await assert.rejects(
      report(
        fixture({ data: [metaRow, { ...metaRow, campaign_id: '21', ...invalid }] }),
        configs.meta,
        connection('meta'),
        request,
      ),
      failure(502),
    )
  for (const cursors of [{}, { after: 'same' }]) {
    const page = { data: [], paging: { next: 'https://outside.example', cursors } }
    await assert.rejects(
      report(fixture(page, page), configs.meta, connection('meta'), request),
      failure(502),
    )
  }
})

test('TikTok authenticates by JSON, preserves 64-bit IDs and requests basic auction campaign metrics', async () => {
  // Simulate provider responses containing bare JSON integer IDs, not rounded JS numbers.
  const advertiser = '7123456789012345678'
  const fetcher = fixture(
    new Response(
      '{"code":0,"data":{"access_token":"' + token + '","advertiser_ids":[' + advertiser + ']}}',
    ),
    {
      code: 0,
      data: {
        list: [
          {
            advertiser_id: advertiser,
            name: 'US Ads',
            currency: 'USD',
            timezone: 'America/Chicago',
          },
        ],
      },
    },
    ttPage('801', 1, 2, 2),
    ttPage('802', 2, 2, 2),
  )
  const conn = await exchange(fetcher, configs.tiktok, pending('tiktok'), code)
  assert.deepEqual(conn.advertisers, [advertiser])
  const list = await accounts(fetcher, configs.tiktok, conn)
  assert.deepEqual(list, [
    { id: advertiser, manager: '', name: 'US Ads', currency: 'USD', zone: 'America/Chicago' },
  ])
  const result = await report(fetcher, configs.tiktok, conn, { ...period, account: advertiser })
  assert.equal(result.zone, 'America/Chicago')
  assert.deepEqual(
    result.rows,
    ['801', '802'].map((campaign) => ({
      campaign: '[' + campaign + '] Launch',
      channel: 'TikTok Ads',
      spend: 8.4,
      impressions: 100,
      clicks: 5,
      conversions: 2,
      revenue: null,
    })),
  )
  assert.equal(fetcher.calls.length, 4)
  const [auth, info, ...pages] = fetcher.calls
  assert.deepEqual(inspect(auth, tiktok + 'oauth2/access_token/', 'POST'), {})
  assert.equal(auth.headers['Content-Type'], 'application/json')
  assert.deepEqual(JSON.parse(auth.body), {
    app_id: configs.tiktok.client,
    secret: configs.tiktok.secret,
    auth_code: code,
  })
  assert.deepEqual(inspect(info, tiktok + 'advertiser/info/'), {
    advertiser_ids: JSON.stringify([advertiser]),
    fields: '["advertiser_id","name","currency","timezone"]',
  })
  for (const call of [info, ...pages]) assert.deepEqual(call.headers, { 'Access-Token': token })
  for (const [i, page] of pages.entries()) {
    assert.deepEqual(inspect(page, tiktok + 'report/integrated/get/'), {
      advertiser_id: advertiser,
      report_type: 'BASIC',
      data_level: 'AUCTION_CAMPAIGN',
      dimensions: '["campaign_id"]',
      metrics: '["campaign_name","spend","impressions","clicks","conversion"]',
      start_date: period.start,
      end_date: period.end,
      page: String(i + 1),
      page_size: '500',
    })
  }
})

test('TikTok sends at most 50 account IDs per call and rejects ungranted advertisers', async () => {
  const conn = connection('tiktok')
  const ids = Array.from({ length: 51 }, (_, i) => String(i + 1))
  conn.advertisers = ids
  const details = (batch) => ({
    code: 0,
    data: { list: batch.map((advertiser_id) => ({ advertiser_id, currency: 'USD' })) },
  })
  const fetcher = fixture(details(ids.slice(0, 50)), details(ids.slice(50)))
  assert.equal((await accounts(fetcher, configs.tiktok, conn)).length, 51)
  const batches = fetcher.calls.map((c) => JSON.parse(c.url.searchParams.get('advertiser_ids')))
  assert.deepEqual(batches, [ids.slice(0, 50), ids.slice(50)])
  await assert.rejects(accounts(fixture(details(['999'])), configs.tiktok, conn), failure(502))
  assert.ok(!conn.allowed.has('/999'))
  conn.advertisers = Array.from({ length: 501 }, (_, i) => String(i + 1))
  await assert.rejects(accounts(fetcher, configs.tiktok, conn), failure(422))
  assert.equal(fetcher.calls.length, 2)
})

test('TikTok rejects missing, inconsistent and truncated pagination before returning any rows', async () => {
  for (const pages of [
    [{ code: 0, data: { list: [] } }],
    [ttPage('1', 2, 2, 1)],
    [ttPage('1', 1, 0, 1)],
    [ttPage('1', 1, 1, 2)],
    [ttPage('1', 1, 3, 3), ttPage('2', 2, 2, 2)],
    [ttPage('1', 1, 2, 3), ttPage('2', 2, 2, 2)],
    [ttPage('1', 1, 2, 2), ttPage('1', 2, 2, 2)],
  ])
    await assert.rejects(
      report(fixture(...pages), configs.tiktok, connection('tiktok'), request),
      failure(502),
    )
})

test('invalid account, manager and date selections fail before any provider request', async () => {
  const fetcher = fixture(),
    conn = connection('google')
  for (const manager of [101, ['101'], '999', '../101', null]) {
    await assert.rejects(accounts(fetcher, configs.google, conn, manager), failure(400))
  }
  await assert.rejects(accounts(fetcher, configs.meta, connection('meta'), '101'), failure(400))
  for (const invalid of [
    { account: 101 },
    { account: '1'.repeat(31) },
    { account: '101/' },
    { manager: ['101'] },
    { manager: '  ' },
    { start: '2024-02-30' },
    { end: '2024-01-31' },
    { start: '2023-12-01' },
  ])
    await assert.rejects(
      report(fetcher, configs.google, conn, { ...request, ...invalid }),
      failure(400),
    )
  await assert.rejects(
    report(fetcher, configs.google, conn, { ...request, account: '102' }),
    failure(403),
  )
  assert.equal(fetcher.calls.length, 0)
})

test('dates allow 31 inclusive UTC days, leap days and one-day windows without rollover', () => {
  const today = '2024-03-31'
  for (const [start, end] of [
    ['2024-03-01', today],
    ['2024-02-29', '2024-02-29'],
    [today, today],
  ])
    assert.doesNotThrow(() => checkPeriod(start, end, today))
  for (const [start, end] of [
    ['2024-02-29', today],
    ['2024-03-31', '2024-04-01'],
    ['2024-02-30', '2024-03-01'],
    ['2024-03-01', '2024-02-29'],
    ['2024-2-1', '2024-02-06'],
    [null, today],
  ])
    assert.throws(() => checkPeriod(start, end, today), failure(400))
})

test('response validation rejects coercible ID arrays, non-decimal spend and malformed currencies', async () => {
  for (const invalid of [{ campaign_id: ['20'] }, { spend: '0xFF' }, { spend: '0b101' }]) {
    await assert.rejects(
      report(
        fixture({ data: [{ ...metaRow, ...invalid }] }),
        configs.meta,
        connection('meta'),
        request,
      ),
      failure(502),
    )
  }
  for (const currency of ['US', 'usd', 'USD1', '']) {
    const conn = connection('meta')
    conn.allowed.get('/101').currency = currency
    await assert.rejects(
      report(
        fixture({ data: [{ ...metaRow, account_currency: currency }] }),
        configs.meta,
        conn,
        request,
      ),
      failure(502),
    )
  }
})

test('the campaign cap is inclusive across pages and overflow discards all pages', async () => {
  function metaPages(count) {
    return Array.from({ length: Math.ceil(count / 250) }, (_, page) => {
      const data = Array.from({ length: Math.min(250, count - page * 250) }, (_, i) => ({
        campaign_id: String(page * 250 + i + 1),
        spend: '0',
      }))
      const paging =
        (page + 1) * 250 < count
          ? { next: 'next', cursors: { after: 'cursor-' + page } }
          : undefined
      return { data, paging }
    })
  }
  const read = (count) =>
    report(fixture(...metaPages(count)), configs.meta, connection('meta'), request)
  const result = await read(2000)
  assert.equal(result.rows.length, 2000)
  assert.equal(result.rows.at(-1).campaign, '[2000] Campaign')
  await assert.rejects(read(2001), failure(422))
  const over = Array.from({ length: 2001 }, (_, i) => ({
    ...googleRow,
    campaign: { id: String(i + 1) },
  }))
  await assert.rejects(
    report(fixture({ results: over }), configs.google, connection('google'), request),
    failure(422),
  )
})

test('provider, transport and oversized response failures map to safe errors without leaking payloads', async () => {
  for (const [response, status] of [
    ...[401, 403, 429].map((status) => [new Response('private-payload', { status }), status]),
    [new Response('private-payload', { status: 500 }), 502],
    [{ error: { code: 190, message: 'private-payload' } }, 401],
    [{ error: { status: 'UNAUTHENTICATED' } }, 401],
    [{ code: 40105 }, 401],
    [{ code: 42, message: 'private-payload' }, 502],
    [{ error: { message: 'private-payload' } }, 502],
    [new Error('private-payload'), 502],
    [new Response('['.repeat(6 * 1024 * 1024 + 1)), 422],
  ]) {
    const fetcher = fixture(response)
    await assert.rejects(
      report(fetcher, configs.meta, connection('meta'), request),
      failure(status),
    )
    assert.equal(fetcher.calls.length, 1)
  }
})

test('a report reads only approved account fields and never forwards request or provider extras', async () => {
  const fetcher = fixture({
    results: [
      {
        ...googleRow,
        extra: 'private-payload',
        customer: { ...customer, description: 'private-payload' },
        metrics: { ...googleRow.metrics, other: 'private-payload' },
      },
    ],
  })
  const result = await report(fetcher, configs.google, connection('google'), {
    ...request,
    url: 'https://outside.example/',
    query: 'private-payload',
    metrics: ['other'],
    currency: 'EUR',
  })
  const [call] = fetcher.calls
  assert.deepEqual(inspect(call, google + 'customers/101/googleAds:search', 'POST'), {})
  assert.equal(call.headers['login-customer-id'], undefined)
  assert.deepEqual(Object.keys(JSON.parse(call.body)), ['query'])
  assert.doesNotMatch(call.body, /outside\.example|private-payload|EUR/)
  assert.equal(result.currency, 'USD')
  assert.doesNotMatch(JSON.stringify(result), /private-payload|fixture-token-only|test-developer/)
})

test('a failed second page leaves the previously authorized account list intact', async () => {
  const conn = connection('meta')
  const before = [...conn.allowed]
  const fetcher = fixture(
    {
      data: [{ account_id: '102', currency: 'EUR' }],
      paging: { next: 'more', cursors: { after: 'cursor' } },
    },
    new Response(null, { status: 429 }),
  )
  await assert.rejects(accounts(fetcher, configs.meta, conn), failure(429))
  assert.deepEqual([...conn.allowed], before)
  await assert.rejects(
    report(fetcher, configs.meta, conn, { ...request, account: '102' }),
    failure(403),
  )
  assert.equal(fetcher.calls.length, 2)
})
