import { createHash, createHmac } from 'node:crypto'

export class ReportError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}

const googleAuth = 'https://accounts.google.com/o/oauth2/v2/auth'
const tiktok = 'https://business-api.tiktok.com/open_api/v1.3/'
const googleScope = 'https://www.googleapis.com/auth/adwords'
const maxRows = 2000
const invalid = () =>
  new ReportError('The provider returned incomplete data. No partial results were imported.', 502)
const tooMany = () =>
  new ReportError(
    'The result is too large. Select a smaller account or shorter reporting period.',
    422,
  )
const expired = () => new ReportError('Access expired. Reconnect the account and try again.', 401)
const idPattern = /^\d{1,30}$/
function id(value) {
  if ((typeof value !== 'string' && !Number.isSafeInteger(value)) || !idPattern.test(String(value)))
    throw invalid()
  return String(value)
}
function list(value) {
  if (!Array.isArray(value)) throw invalid()
  return value
}
function text(value) {
  return typeof value === 'string'
    ? value
        .replace(/[\r\n\t]/g, ' ')
        .trim()
        .slice(0, 400)
    : ''
}

export function providerConfig(env) {
  const providers = {}
  if (env.GOOGLE_ADS_CLIENT_ID && env.GOOGLE_ADS_CLIENT_SECRET && env.GOOGLE_ADS_DEVELOPER_TOKEN) {
    const version = env.GOOGLE_ADS_VERSION || 'v26'
    if (!/^v\d+$/.test(version)) throw Error('Invalid Google Ads API version')
    providers.google = {
      client: env.GOOGLE_ADS_CLIENT_ID,
      secret: env.GOOGLE_ADS_CLIENT_SECRET,
      developer: env.GOOGLE_ADS_DEVELOPER_TOKEN,
      base: 'https://googleads.googleapis.com/' + version + '/',
    }
  }
  if (env.META_ADS_APP_ID && env.META_ADS_APP_SECRET) {
    const version = env.META_ADS_VERSION || 'v27.0'
    if (!/^v\d+\.0$/.test(version)) throw Error('Invalid Meta API version')
    providers.meta = {
      client: env.META_ADS_APP_ID,
      secret: env.META_ADS_APP_SECRET,
      base: 'https://graph.facebook.com/' + version + '/',
      version,
    }
  }
  if (env.TIKTOK_ADS_APP_ID && env.TIKTOK_ADS_APP_SECRET)
    providers.tiktok = { client: env.TIKTOK_ADS_APP_ID, secret: env.TIKTOK_ADS_APP_SECRET }
  return providers
}

export function authorizationUrl(config, { provider, redirect, state, verifier }) {
  const { client, version } = config
  const params = { redirect_uri: redirect, state }
  if (provider === 'tiktok')
    return (
      'https://business-api.tiktok.com/portal/auth?' +
      new URLSearchParams({ ...params, app_id: client })
    )
  const common = { ...params, client_id: client, response_type: 'code' }
  if (provider === 'google') {
    return (
      googleAuth +
      '?' +
      new URLSearchParams({
        ...common,
        scope: googleScope,
        access_type: 'online',
        prompt: 'select_account',
        code_challenge_method: 'S256',
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      })
    )
  }
  return (
    'https://www.facebook.com/' +
    version +
    '/dialog/oauth?' +
    new URLSearchParams({ ...common, scope: 'ads_read' })
  )
}

async function request(fetcher, url, init = {}) {
  let response, body
  try {
    response = await fetcher(url, {
      ...init,
      redirect: 'error',
      signal: AbortSignal.timeout(18000),
    })
    if (response.status === 401) throw expired()
    if (response.status === 429)
      throw new ReportError('Provider rate limit reached. Wait before trying again.', 429)
    if (response.status === 403)
      throw new ReportError(
        'The provider denied access. Check reporting permissions and app approval.',
        403,
      )
    const chunks = []
    let size = 0
    for await (const chunk of response.body) {
      size += chunk.length
      if (size > 6 * 1024 * 1024) throw tooMany()
      chunks.push(chunk)
    }
    // Preserve 64-bit identifiers from responses that serialize them as JSON numbers.
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'), (k, v, context) =>
      typeof v === 'number' && Number.isInteger(v) && !Number.isSafeInteger(v) ? context.source : v,
    )
  } catch (e) {
    if (e instanceof ReportError) throw e
    throw new ReportError('The provider did not return a readable response. Retry later.', 502)
  }
  if (!body || typeof body !== 'object') throw invalid()
  if (body.error?.code === 190 || body.error?.status === 'UNAUTHENTICATED' || body.code === 40105)
    throw expired()
  if (!response.ok || body.error || (typeof body.code === 'number' && body.code !== 0)) {
    throw new ReportError(
      'The provider declined this request. Check the account, permissions, API version and date range.',
      502,
    )
  }
  return body
}
const post = (body, headers = {}) => ({
  method: 'POST',
  headers: { ...headers, 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

export async function exchange(fetcher, config, pending, code) {
  const { provider, redirect, verifier } = pending
  const { secret, client } = config
  let result
  if (provider === 'tiktok') {
    const response = await request(
      fetcher,
      tiktok + 'oauth2/access_token/',
      post({ app_id: client, secret, auth_code: code }),
    )
    result = response.data
  } else {
    const body = new URLSearchParams({
      client_id: client,
      client_secret: secret,
      redirect_uri: redirect,
      code,
    })
    if (provider === 'google') {
      body.set('grant_type', 'authorization_code')
      body.set('code_verifier', verifier)
    }
    result = await request(
      fetcher,
      provider === 'google'
        ? 'https://oauth2.googleapis.com/token'
        : config.base + 'oauth/access_token',
      { method: 'POST', body },
    )
  }
  if (!result?.access_token || typeof result.access_token !== 'string') throw invalid()
  if (provider === 'google' && result.scope && !result.scope.split(' ').includes(googleScope))
    throw invalid()
  const lifetime = Math.min(Number(result.expires_in ?? 2700), 2700)
  if (!(lifetime > 0)) throw expired()
  return {
    provider,
    token: result.access_token,
    expires: Date.now() + lifetime * 1000,
    advertisers: provider === 'tiktok' ? list(result.advertiser_ids).map(id) : undefined,
    allowed: new Map(),
  }
}

function googleHeaders(config, conn, manager) {
  return {
    Authorization: 'Bearer ' + conn.token,
    'developer-token': config.developer,
    ...(manager ? { 'login-customer-id': manager } : {}),
  }
}
async function searchGoogle(fetcher, config, conn, customer, manager, query) {
  const data = await request(
    fetcher,
    config.base + 'customers/' + id(customer) + '/googleAds:search',
    post({ query: query + ' LIMIT ' + (maxRows + 1) }, googleHeaders(config, conn, manager)),
  )
  if (data.nextPageToken) throw tooMany()
  return list(data.results ?? [])
}
async function metaPages(fetcher, config, conn, path, params) {
  const rows = []
  const proof = createHmac('sha256', config.secret).update(conn.token).digest('hex')
  const query = new URLSearchParams({ ...params, limit: '250', appsecret_proof: proof })
  const seen = new Set()
  for (let i = 0; i < 20; i++) {
    const body = await request(fetcher, config.base + path + '?' + query, {
      headers: { Authorization: 'Bearer ' + conn.token },
    })
    rows.push(...list(body.data))
    if (rows.length > maxRows) throw tooMany()
    if (!body.paging?.next) return rows
    // Never follow provider-supplied URLs with a bearer token.
    const after = body.paging.cursors?.after
    if (!after || seen.has(after)) throw invalid()
    seen.add(after)
    query.set('after', after)
  }
  throw tooMany()
}
async function tikGet(fetcher, conn, path, params) {
  const response = await request(fetcher, tiktok + path + '?' + new URLSearchParams(params), {
    headers: { 'Access-Token': conn.token },
  })
  if (response.code !== 0 || !response.data) throw invalid()
  return response.data
}

function account(key, name, currency, zone, manager = '') {
  return { id: id(key), name: text(name), currency: text(currency), zone: text(zone), manager }
}
export async function accounts(fetcher, config, conn, manager = '') {
  if (typeof manager !== 'string' || (manager && !idPattern.test(manager)))
    throw new ReportError('Invalid manager account.')
  if (manager && (conn.provider !== 'google' || !conn.allowed.has('/' + manager)))
    throw new ReportError('Choose a listed Google manager first.')
  let items = []
  if (conn.provider === 'google') {
    if (manager) {
      const rows = await searchGoogle(
        fetcher,
        config,
        conn,
        manager,
        manager,
        "SELECT customer_client.id, customer_client.descriptive_name, customer_client.currency_code, customer_client.time_zone FROM customer_client WHERE customer_client.manager = FALSE AND customer_client.status = 'ENABLED'",
      )
      items = rows.map(({ customerClient: c }) =>
        account(c?.id, c?.descriptiveName, c?.currencyCode, c?.timeZone, manager),
      )
    } else {
      const body = await request(fetcher, config.base + 'customers:listAccessibleCustomers', {
        headers: googleHeaders(config, conn),
      })
      items = list(body.resourceNames ?? []).map((n) =>
        account(typeof n === 'string' ? /^customers\/(\d+)$/.exec(n)?.[1] : null),
      )
    }
  } else if (conn.provider === 'meta') {
    const rows = await metaPages(fetcher, config, conn, 'me/adaccounts', {
      fields: 'account_id,name,currency,timezone_name',
    })
    items = rows.map((a) => account(a.account_id, a.name, a.currency, a.timezone_name))
  } else {
    if (conn.advertisers.length > 500) throw tooMany()
    const permitted = new Set(conn.advertisers)
    for (let i = 0; i < conn.advertisers.length; i += 50) {
      const data = await tikGet(fetcher, conn, 'advertiser/info/', {
        advertiser_ids: JSON.stringify(conn.advertisers.slice(i, i + 50)),
        fields: JSON.stringify(['advertiser_id', 'name', 'currency', 'timezone']),
      })
      for (const a of list(data.list)) {
        if (!permitted.has(id(a.advertiser_id))) throw invalid()
        items.push(account(a.advertiser_id, a.name, a.currency, a.timezone))
      }
    }
  }
  if (items.length > maxRows) throw tooMany()
  const allowed = manager
    ? new Map([...conn.allowed].filter(([key]) => key.startsWith('/')))
    : new Map()
  for (const item of items) allowed.set(manager + '/' + item.id, item)
  conn.allowed = allowed
  return items
}

export function checkPeriod(start, end, today = new Date().toISOString().slice(0, 10)) {
  const valid = (s) =>
    typeof s === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s
  if (
    !valid(start) ||
    !valid(end) ||
    end < start ||
    end > today ||
    Date.parse(end) - Date.parse(start) > 30 * 86400000
  )
    throw new ReportError('Choose 1–31 calendar days through today (UTC).')
}

function numeric(x, { whole = false, required = false, signed = false } = {}) {
  if (x == null || x === '' || x === '-') {
    if (required) throw invalid()
    return null
  }
  if (
    !['number', 'string'].includes(typeof x) ||
    !/^(?:-?\d+)(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(String(x))
  )
    throw invalid()
  const n = Number(x)
  if (
    !Number.isFinite(n) ||
    Math.abs(n) > 1e12 ||
    (!signed && n < 0) ||
    (whole && !Number.isInteger(n))
  )
    throw invalid()
  return n
}
function campaign(channel, key, name, spend, impressions, clicks, conversions, revenue) {
  const campaignId = id(key)
  return {
    campaign: '[' + campaignId + '] ' + (text(name) || 'Campaign'),
    channel,
    spend: numeric(spend, { required: true }),
    impressions: numeric(impressions, { whole: true }),
    clicks: numeric(clicks, { whole: true }),
    conversions: numeric(conversions),
    revenue: numeric(revenue, { signed: true }),
  }
}

function metaCampaign(r) {
  const purchases = list(r.actions ?? [])
  const values = list(r.action_values ?? [])
  const type = ['omni_purchase', 'purchase'].find((k) => purchases.some((a) => a.action_type === k))
  const value = (items) => (type ? items.find((a) => a.action_type === type)?.value : null)
  return campaign(
    'Meta Ads',
    r.campaign_id,
    r.campaign_name,
    r.spend,
    r.impressions,
    r.inline_link_clicks,
    value(purchases),
    value(values),
  )
}
async function tikCampaigns(fetcher, conn, accountId, start, end) {
  const rows = []
  let pages, count
  for (let page = 1; page <= 10; page++) {
    const data = await tikGet(fetcher, conn, 'report/integrated/get/', {
      advertiser_id: accountId,
      report_type: 'BASIC',
      data_level: 'AUCTION_CAMPAIGN',
      dimensions: '["campaign_id"]',
      metrics: '["campaign_name","spend","impressions","clicks","conversion"]',
      start_date: start,
      end_date: end,
      page,
      page_size: '500',
    })
    for (const r of list(data.list)) {
      const m = r.metrics
      rows.push(
        campaign(
          'TikTok Ads',
          r.dimensions?.campaign_id,
          m?.campaign_name,
          m?.spend,
          m?.impressions,
          m?.clicks,
          m?.conversion,
          null,
        ),
      )
    }
    if (rows.length > maxRows) throw tooMany()
    const total = Number(data.page_info?.total_page)
    const expected =
      data.page_info?.total_number == null ? null : Number(data.page_info.total_number)
    if (page === 1) {
      pages = total
      count = expected
    } else if (total !== pages || expected !== count) throw invalid()
    if (total === 0 && rows.length) throw invalid()
    if (expected !== null && (!Number.isSafeInteger(expected) || expected < 0)) throw invalid()
    if (!Number.isInteger(total) || total < 0 || Number(data.page_info.page) !== page)
      throw invalid()
    if (page >= total) {
      if (
        data.page_info.total_number != null &&
        Number(data.page_info.total_number) !== rows.length
      )
        throw invalid()
      return rows
    }
  }
  throw tooMany()
}

export async function report(
  fetcher,
  config,
  conn,
  { account: accountId, manager = '', start, end },
) {
  checkPeriod(start, end)
  if (
    typeof accountId !== 'string' ||
    !idPattern.test(accountId) ||
    typeof manager !== 'string' ||
    (manager && !idPattern.test(manager))
  )
    throw new ReportError('Invalid account selection.')
  const selected = conn.allowed.get(manager + '/' + accountId)
  if (!selected)
    throw new ReportError('Refresh the account list and select an authorized account.', 403)
  let { currency, zone } = selected
  let rows
  if (conn.provider === 'google') {
    const results = await searchGoogle(
      fetcher,
      config,
      conn,
      accountId,
      manager,
      "SELECT customer.currency_code, customer.time_zone, campaign.id, campaign.name, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.conversions_value FROM campaign WHERE segments.date BETWEEN '" +
        start +
        "' AND '" +
        end +
        "'",
    )
    rows = results.map(({ customer, campaign: c, metrics: m }) => {
      if (!customer?.currencyCode || (currency && currency !== customer.currencyCode))
        throw invalid()
      currency = customer.currencyCode
      zone = text(customer.timeZone)
      if (
        (typeof m?.costMicros !== 'string' && !Number.isSafeInteger(m?.costMicros)) ||
        !/^\d+$/.test(String(m.costMicros)) ||
        !Number.isSafeInteger(Number(m.costMicros))
      )
        throw invalid()
      return campaign(
        'Google Ads',
        c?.id,
        c?.name,
        Number(m.costMicros) / 1e6,
        m.impressions,
        m.clicks,
        m.conversions,
        m.conversionsValue,
      )
    })
  } else if (conn.provider === 'meta') {
    const data = await metaPages(fetcher, config, conn, 'act_' + accountId + '/insights', {
      level: 'campaign',
      time_range: JSON.stringify({ since: start, until: end }),
      fields:
        'campaign_id,campaign_name,account_currency,spend,impressions,inline_link_clicks,actions,action_values',
    })
    if (data.some((r) => r.account_currency && r.account_currency !== currency)) throw invalid()
    rows = data.map(metaCampaign)
  } else rows = await tikCampaigns(fetcher, conn, accountId, start, end)
  if (rows.length > maxRows) throw tooMany()
  if (rows.length && !/^[A-Z]{3}$/.test(currency)) throw invalid()
  if (new Set(rows.map((r) => r.campaign.split(']')[0])).size !== rows.length) throw invalid()
  return { provider: conn.provider, account: accountId, start, end, currency, zone, rows }
}
