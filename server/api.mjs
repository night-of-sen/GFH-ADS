import { randomBytes } from 'node:crypto'
import {
  providerConfig,
  authorizationUrl,
  exchange,
  accounts,
  report,
  ReportError,
} from './providers.mjs'

const random = () => randomBytes(32).toString('base64url')
const minute = 60_000

function json(res, data, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(data))
}
async function readInput(req) {
  if (req.headers['content-type'] !== 'application/json')
    throw new ReportError('Expected JSON.', 415)
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 4096) throw new ReportError('Request too large.', 413)
    chunks.push(chunk)
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString())
    if (data && typeof data === 'object' && !Array.isArray(data)) return data
  } catch {}
  throw new ReportError('Invalid request.')
}

export function createAdsAPI({ env = process.env, fetcher = fetch } = {}) {
  const configs = providerConfig(env)
  const enabled = Object.keys(configs)
  const sessions = new Map()
  if (enabled.length && !env.ADS_ORIGIN)
    throw Error('Set ADS_ORIGIN before enabling account connections.')
  const base = new URL(env.ADS_ORIGIN || 'http://localhost:3000')
  const secure = base.protocol === 'https:'
  if (
    (base.protocol !== 'http:' && !secure) ||
    (!secure && !['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) ||
    base.pathname !== '/' ||
    base.search ||
    base.hash ||
    base.username ||
    base.password
  )
    throw Error('ADS_ORIGIN must be a single HTTPS origin or local development address.')
  const cookieName = secure ? '__Host-gfh_ads' : 'gfh_ads'
  function cookie(res, id) {
    res.setHeader(
      'Set-Cookie',
      cookieName +
        '=' +
        id +
        '; Path=/; Max-Age=' +
        (id ? '2700' : '0') +
        '; HttpOnly; SameSite=Lax' +
        (secure ? '; Secure' : ''),
    )
  }
  function expire() {
    for (const [id, session] of sessions) {
      if (session.pending?.expires <= Date.now()) session.pending = null
      for (const [provider, c] of session.connected)
        if (c.expires <= Date.now()) session.connected.delete(provider)
      if (!session.pending && !session.exchanging && !session.connected.size) sessions.delete(id)
    }
  }
  const timer = setInterval(expire, minute)
  timer.unref()
  function close() {
    clearInterval(timer)
    sessions.clear()
  }
  function redirect(res, provider, result) {
    const path =
      '/tools/accounts/?' + new URLSearchParams({ channel: provider, connection: result })
    res.writeHead(303, { Location: path })
    res.end()
  }
  async function handle(req, res, url) {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    const sid = req.headers.cookie
      ?.split(';')
      .map((v) => v.trim())
      .find((v) => v.startsWith(cookieName + '='))
      ?.slice(cookieName.length + 1)
    expire()
    const session = sessions.get(sid)
    const route = url.pathname.slice('/api/ads/'.length)
    try {
      if (req.method === 'GET' && route === 'status') {
        const connected = Object.fromEntries(
          [...(session?.connected || [])].map(([id, c]) => [id, c.expires]),
        )
        return json(res, { enabled, connected })
      }
      if (req.method === 'GET' && route.startsWith('callback/')) {
        const provider = route.slice('callback/'.length)
        const pending = session?.pending
        if (
          !pending ||
          pending.provider !== provider ||
          pending.state !== url.searchParams.get('state')
        )
          return redirect(res, enabled.includes(provider) ? provider : 'google', 'invalid')
        session.pending = null
        const code = url.searchParams.get(provider === 'tiktok' ? 'auth_code' : 'code')
        if (!code || url.searchParams.has('error')) return redirect(res, provider, 'denied')
        try {
          session.exchanging = true
          const conn = await exchange(fetcher, configs[provider], pending, code)
          if (sessions.get(sid) !== session) return redirect(res, provider, 'invalid')
          sessions.delete(sid)
          session.connected.set(provider, conn)
          const next = random()
          sessions.set(next, session)
          cookie(res, next)
          return redirect(res, provider, 'connected')
        } catch {
          return redirect(res, provider, 'failed')
        } finally {
          session.exchanging = false
        }
      }
      if (req.method !== 'POST' || !['connect', 'disconnect', 'accounts', 'report'].includes(route))
        throw new ReportError('Unknown account operation.', 404)
      if (req.headers.origin !== base.origin || req.headers['x-gfh-report'] !== '1')
        throw new ReportError('Open the account tool on the configured site.', 403)
      const input = await readInput(req)
      const { provider } = input
      if (!enabled.includes(provider))
        throw new ReportError('This provider is not configured.', 400)
      const config = configs[provider]
      if (route === 'connect') {
        if (!session && sessions.size >= 500)
          throw new ReportError('Connection capacity reached. Retry later.', 503)
        const pending = {
          provider,
          state: random(),
          verifier: random(),
          expires: Date.now() + 10 * minute,
          redirect: base.origin + '/api/ads/callback/' + provider,
        }
        const next = session || { connected: new Map() }
        next.pending = pending
        const id = session ? sid : random()
        sessions.set(id, next)
        cookie(res, id)
        return json(res, { url: authorizationUrl(config, pending) })
      }
      if (route === 'disconnect') {
        session?.connected.delete(provider)
        if (session?.pending?.provider === provider) session.pending = null
        if (!session?.connected.size && !session?.pending) {
          sessions.delete(sid)
          cookie(res, '')
        }
        return json(res, { disconnected: true })
      }
      const conn = session?.connected.get(provider)
      if (!conn) throw new ReportError('Connect the account again before loading a report.', 401)
      if (conn.busy) throw new ReportError('Another report is loading. Please wait.', 409)
      if (!conn.window || conn.window + minute < Date.now()) {
        conn.window = Date.now()
        conn.requests = 0
      }
      if (++conn.requests > 30)
        throw new ReportError('Wait a minute before loading more reports.', 429)
      conn.busy = true
      try {
        const data =
          route === 'accounts'
            ? { accounts: await accounts(fetcher, config, conn, input.manager) }
            : await report(fetcher, config, conn, input)
        if (session.connected.get(provider) !== conn || conn.expires <= Date.now())
          throw new ReportError('The connection ended.', 401)
        return json(res, data)
      } catch (err) {
        if (err.status === 401 && session.connected.get(provider) === conn)
          session.connected.delete(provider)
        throw err
      } finally {
        conn.busy = false
      }
    } catch (err) {
      if (err instanceof ReportError) return json(res, { error: err.message }, err.status)
      return json(res, { error: 'Unable to load account data. Please retry.' }, 502)
    }
  }
  return { handle, close }
}
