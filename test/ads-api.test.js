import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { createAdsAPI } from '../server/api.mjs'
import { accountView, addReport, range, sampleReport } from '../src/accountReports.js'
import { importCampaigns } from '../src/performance.js'
import Papa from 'papaparse'

const origin = 'https://ads.globalfacthub.com'
const env = {
  ADS_ORIGIN: origin,
  GOOGLE_ADS_CLIENT_ID: 'example-client',
  GOOGLE_ADS_CLIENT_SECRET: 'example-secret',
  GOOGLE_ADS_DEVELOPER_TOKEN: 'example-developer',
}
const dates = { start: '2025-01-01', end: '2025-01-07' }
const account = '1234567890'
const cookie = (r) => r.headers.get('set-cookie').split(';')[0]
const containsSecret = /example-secret|example-developer|private-token|example-code/

async function client(t, fetcher) {
  const api = createAdsAPI({ env, fetcher })
  const server = createServer((req, res) => api.handle(req, res, new URL(req.url, origin)))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    api.close()
  })
  const base = 'http://127.0.0.1:' + server.address().port + '/api/ads/'
  const get = (path, cookie = '') => fetch(base + path, { headers: { cookie }, redirect: 'manual' })
  const post = (path, cookie = '', body = {}, headers = {}) =>
    fetch(base + path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-GFH-Report': '1',
        origin,
        cookie,
        ...headers,
      },
      body: JSON.stringify({ provider: 'google', ...body }),
    })
  async function initiate() {
    const r = await post('connect')
    assert.equal(r.status, 200)
    assert.match(r.headers.get('set-cookie'), /^__Host-gfh_ads=.*; HttpOnly; SameSite=Lax; Secure$/)
    const { url } = await r.json()
    assert.doesNotMatch(url, containsSecret)
    const params = new URL(url).searchParams
    assert.equal(params.get('redirect_uri'), origin + '/api/ads/callback/google')
    assert.ok(params.get('state'))
    return {
      pending: cookie(r),
      callback: 'callback/google?code=example-code&state=' + params.get('state'),
    }
  }
  return { post, get, initiate }
}

test('account service requires a trusted configured origin and explicit JSON requests', async (t) => {
  for (const ADS_ORIGIN of [
    undefined,
    'http://ads.globalfacthub.com',
    'https://example.org/private',
  ]) {
    assert.throws(() => createAdsAPI({ env: { ...env, ADS_ORIGIN } }), /ADS_ORIGIN/)
  }
  const { post, get } = await client(t, async () => assert.fail())
  assert.equal((await post('connect', '', {}, { origin: 'https://example.org' })).status, 403)
  assert.equal((await post('connect', '', {}, { 'X-GFH-Report': '' })).status, 403)
  assert.equal((await post('connect', '', {}, { 'Content-Type': 'text/plain' })).status, 415)
  assert.equal((await post('connect', '', { provider: 'meta' })).status, 400)
  assert.equal((await post('report', '', { payload: 'x'.repeat(4096) })).status, 413)
  assert.equal((await post('update-budget')).status, 404)
  assert.equal((await get('accounts')).status, 404)
})

test('OAuth state is one-time and bound to a browser, sign-in rotates the session, disconnect clears access', async (t) => {
  let calls = 0
  const { get, post, initiate } = await client(t, async (url) => {
    calls++
    if (url.endsWith('/token'))
      return Response.json({ access_token: 'private-token', expires_in: 3600 })
    if (url.endsWith('listAccessibleCustomers'))
      return Response.json({ resourceNames: ['customers/' + account] })
    return Response.json({
      results: [
        {
          customer: { currencyCode: 'USD', timeZone: 'UTC' },
          campaign: { id: '55', name: 'Test' },
          metrics: {
            costMicros: '20000000',
            clicks: '45',
            impressions: '1234',
            conversions: 4,
            conversionsValue: 200,
          },
        },
      ],
    })
  })
  const { pending, callback } = await initiate()
  const other = await initiate()
  for (const [query, sid] of [
    [callback + 'x', pending],
    [callback, other.pending],
    [callback, ''],
  ]) {
    assert.match((await get(query, sid)).headers.get('location'), /connection=invalid/)
  }
  assert.equal(calls, 0)
  const reply = await get(callback, pending)
  assert.equal(reply.status, 303)
  assert.equal(
    reply.headers.get('location'),
    '/tools/accounts/?channel=google&connection=connected',
  )
  const active = cookie(reply)
  assert.notEqual(active, pending)
  assert.match((await get(callback, active)).headers.get('location'), /connection=invalid/)
  assert.equal(calls, 1)
  for (const sid of [pending, other.pending, '']) {
    assert.equal((await post('accounts', sid)).status, 401)
    assert.deepEqual((await (await get('status', sid)).json()).connected, {})
  }
  const status = await get('status', active)
  assert.equal(status.headers.get('cache-control'), 'no-store')
  const body = await status.json()
  assert.doesNotMatch(JSON.stringify(body), containsSecret)
  assert.ok(body.connected.google <= Date.now() + 2700000 && body.connected.google > Date.now())
  assert.equal((await post('report', active, { account, ...dates })).status, 403)
  const list = await (await post('accounts', active)).json()
  assert.doesNotMatch(JSON.stringify(list), containsSecret)
  assert.equal(list.accounts[0].id, account)
  assert.equal((await post('report', active, { account: '7', ...dates })).status, 403)
  assert.equal((await post('report', active, { account, ...dates, end: '2025-03-01' })).status, 400)
  const report = await (await post('report', active, { account, ...dates })).json()
  assert.doesNotMatch(JSON.stringify(report), containsSecret)
  assert.equal(calls, 3)
  const combined = addReport([sampleReport], report)
  assert.equal(combined.length, 1)
  const view = accountView(combined)
  assert.equal(view.rows[0].revenue, null)
  assert.equal(view.summary.total.spend, 20)
  assert.equal(view.sheet[0]['Google conversion value'], 200)
  assert.equal(importCampaigns(Papa.unparse(view.sheet)).rows[0].revenue, '')
  assert.equal(accountView(combined, true).rows[0].revenue, 200)
  const disconnected = await post('disconnect', active)
  assert.match(disconnected.headers.get('set-cookie'), /Max-Age=0/)
  assert.equal((await post('accounts', active)).status, 401)
  assert.equal((await post('report', active, { account, ...dates })).status, 401)
})

test('denial and exchange failure never forward provider details or leave a usable state', async (t) => {
  const { get, initiate } = await client(t, async () =>
    Response.json({ error: { message: 'example-secret' } }, { status: 400 }),
  )
  for (const result of ['denied', 'failed']) {
    const { pending, callback } = await initiate()
    const r = await get(callback + (result === 'denied' ? '&error=access_denied' : ''), pending)
    assert.equal(r.headers.get('location'), '/tools/accounts/?channel=google&connection=' + result)
    assert.match((await get(callback, pending)).headers.get('location'), /invalid/)
  }
})

test('report merges preserve currency and period boundaries and replace previous pulls', () => {
  const a = { ...sampleReport, provider: 'meta', account: '1' }
  const b = { ...a, account: '2' }
  const c = { ...b, rows: b.rows.slice(1) }
  assert.deepEqual(addReport([a, b], c), [a, c])
  for (const data of [{ currency: 'CAD' }, { end: '2025-11-29' }, { start: '2025-11-03' }])
    assert.throws(() => addReport([a], { ...b, ...data }), /currency/)
  assert.throws(() => addReport([a], { ...b, rows: [] }), /No campaign results/)
  assert.deepEqual(range(7, new Date('2024-03-01T00:00:00Z')), {
    start: '2024-02-23',
    end: '2024-02-29',
  })
})

test('filtered totals and CSVs match the campaigns shown and preserve tiny conversion credits', () => {
  const rows = [
    { ...sampleReport.rows[0], spend: 51, conversions: 2.5e-7 },
    { ...sampleReport.rows[1], spend: 0 },
    { ...sampleReport.rows[2], spend: 125 },
  ]
  const reports = [{ ...sampleReport, rows }]
  const selected = accountView(reports, false, { query: 'search', spent: true })
  assert.equal(selected.summary.total.spend, 51)
  assert.equal(selected.summary.total.conversions, 2.5e-7)
  assert.equal(selected.sheet.length, 1)
  assert.equal(importCampaigns(Papa.unparse(selected.sheet)).rows[0].conversions, '0.00000025')
  assert.deepEqual(
    accountView(reports, false, { order: 'spend' }).sheet.map((row) => row.Spend),
    [125, 51, 0],
  )
  assert.equal(accountView(reports, false, { query: 'missing' }).summary, null)
})
