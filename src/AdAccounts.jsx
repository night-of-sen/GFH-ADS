import React, { useEffect, useState } from 'react'
import {
  ArrowRight,
  Cable,
  CalendarDays,
  Check,
  ExternalLink,
  FileChartColumn,
  Unplug,
  X,
} from 'lucide-react'
import { Mark, External } from './ui'
import { byId } from './catalog.js'
import { Csv } from './ToolFields'
import { useQuery } from './useCampaigns.js'
import { sendReport } from './reportBridge.js'
import { accountView, addReport, providers, range, sampleReport } from './accountReports.js'

async function request(action, payload) {
  const response = await fetch('/api/ads/' + action, {
    method: payload ? 'POST' : 'GET',
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', 'X-GFH-Report': '1' },
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(90000),
  })
  const result = await response.json()
  if (!response.ok)
    throw Object.assign(
      new Error(result.error || 'The account service could not process this request.'),
      { status: response.status },
    )
  return result
}

function Report({ reports, remove, clear }) {
  const [asRevenue, accept] = useState(false)
  const [grouping, group] = useState('')
  const [filters, setFilters] = useState({})
  const [error, warn] = useState('')
  const [limit, expand] = useState(12)
  const demo = reports[0].provider === 'example'
  const { currency, start, end, rows, sheet, summary, count } = accountView(
    reports,
    asRevenue,
    filters,
  )
  function filter(next) {
    setFilters(next)
    expand(12)
    warn('')
  }
  const money = new Intl.NumberFormat('en-US', { style: 'currency', currency })
  const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 })
  const fmt = (n, cost = false) => (n == null ? '—' : (cost ? money : number).format(n))
  const campaignMode = grouping
    ? grouping === 'campaign'
    : summary?.channels.length === 1 && rows.length <= 32
  function transfer(tool) {
    try {
      const split = tool === 'optimize' && campaignMode
      if (split && rows.length > 32)
        throw Error(
          'The optimizer takes up to 32 campaigns. Narrow the results or group them by channel.',
        )
      sendReport(
        tool,
        rows,
        currency,
        (demo ? 'Example' : 'Account') +
          ' report · ' +
          start +
          ' to ' +
          end +
          (rows.length < count ? ' · Filtered' : '') +
          (split ? ' · By campaign' : ''),
        split,
      )
    } catch (e) {
      warn(e.message)
    }
  }
  return (
    <section className="panel wk-pane account-results" aria-label="Imported campaigns">
      <div className="wk-row">
        <h2>
          {demo ? 'Example report' : 'Imported campaigns'} · {currency}
        </h2>
        <button type="button" className="text-button" onClick={clear}>
          <X size={16} /> Clear results
        </button>
      </div>
      {demo ? (
        <p className="wk-note">
          Fictional figures for testing. No account is connected by this example.
        </p>
      ) : (
        <div className="account-chips">
          {reports.map((r) => (
            <button
              key={r.provider + r.account}
              className="outline"
              onClick={() => remove(r)}
              aria-label={'Remove ' + providers[r.provider].name + ' ' + r.account}
            >
              {providers[r.provider].name} · {r.account} · {r.zone || 'Time zone unavailable'}{' '}
              <X size={14} />
            </button>
          ))}
        </div>
      )}
      <p className="wk-note">
        {start} to {end} · {count} campaigns. Dates follow each account’s time zone. Missing metrics
        stay blank.
      </p>
      <div className="account-filter wk-inputs">
        <label>
          Find campaigns
          <input
            type="search"
            value={filters.query || ''}
            placeholder="Campaign, account ID or channel"
            onChange={(e) => filter({ ...filters, query: e.target.value })}
          />
        </label>
        <label>
          Sort campaigns
          <select
            value={filters.order || 'source'}
            onChange={(e) => filter({ ...filters, order: e.target.value })}
          >
            <option value="source">Import order</option>
            <option value="spend">Highest spend</option>
            <option value="conversions">Most conversions</option>
            <option value="clicks">Most clicks</option>
          </select>
        </label>
        <label className="wk-check">
          <input
            type="checkbox"
            checked={!!filters.spent}
            onChange={(e) => filter({ ...filters, spent: e.target.checked })}
          />{' '}
          With spend only
        </label>
        <button className="text-button" type="button" onClick={() => filter({})}>
          Reset filters
        </button>
      </div>
      {rows.length < count && (
        <p className="wk-note" role="status">
          {rows.length} of {count} campaigns match. Totals, exports and tools use matching campaigns
          only.
        </p>
      )}
      {summary && (
        <>
          {reports.some((r) => r.provider === 'google') && (
            <label className="wk-check">
              <input
                type="checkbox"
                checked={asRevenue}
                onChange={(e) => accept(e.target.checked)}
              />{' '}
              I verified Google conversion values are sales revenue. Include them in ROAS.
            </label>
          )}
          <dl className="account-stats">
            <div>
              <dt>Spend</dt>
              <dd>{fmt(summary.total.spend, true)}</dd>
            </div>
            <div>
              <dt>Impressions</dt>
              <dd>{fmt(summary.total.impressions)}</dd>
            </div>
            <div>
              <dt>Clicks</dt>
              <dd>{fmt(summary.total.clicks)}</dd>
            </div>
            <div>
              <dt>Campaigns</dt>
              <dd>{rows.length}</dd>
            </div>
          </dl>
          <div className="wk-scroll" tabIndex={0} role="region" aria-label="Campaign metrics">
            <table>
              <thead>
                <tr>
                  <th>Campaign</th>
                  <th>Source</th>
                  <th>Spend</th>
                  <th>Impressions</th>
                  <th>Clicks</th>
                  <th>Conversions</th>
                  <th>Revenue</th>
                  {reports.some((r) => r.provider === 'google') && <th>Google value</th>}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, limit).map((r, i) => (
                  <tr key={i}>
                    <th scope="row">{r.campaign}</th>
                    <td>
                      {r.channel}
                      {!demo && reports.length > 1 && <small> · {r.account}</small>}
                    </td>
                    <td>{fmt(r.spend, true)}</td>
                    <td>{fmt(r.impressions)}</td>
                    <td>{fmt(r.clicks)}</td>
                    <td>{fmt(r.conversions)}</td>
                    <td>{fmt(r.revenue, true)}</td>
                    {reports.some((s) => s.provider === 'google') && (
                      <td>{fmt(r.providerValue, true)}</td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > limit && (
            <button className="text-button" onClick={() => expand(limit + 20)}>
              Show more campaigns
            </button>
          )}
          <p className="wk-note">
            Compare equivalent objectives and attribution windows. Platform clicks can have
            different definitions. More than one network can claim the same conversion.{' '}
            <a className="external" href="/tools/reconcile/">
              Check orders <ArrowRight size={14} />
            </a>
          </p>
          <div className="wk-row wk-inputs">
            <label>
              Optimize by
              <select
                value={campaignMode ? 'campaign' : 'channel'}
                onChange={(e) => {
                  group(e.target.value)
                  warn('')
                }}
              >
                <option value="channel">Channel</option>
                <option value="campaign">Campaign</option>
              </select>
            </label>
            <div className="actions">
              <button className="primary" onClick={() => transfer('optimize')}>
                Optimize budget <ArrowRight size={16} />
              </button>
              <button className="outline" onClick={() => transfer('performance')}>
                Audit performance
              </button>
              <Csv
                filename={demo ? 'example-account-report.csv' : 'campaign-report.csv'}
                rows={sheet}
              >
                Export report
              </Csv>
            </div>
          </div>
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </section>
  )
}

function Pull({ provider, run, busy, add }) {
  const [accounts, set] = useState(null)
  const [account, choose] = useState('')
  const [manager, via] = useState('')
  const [dates, edit] = useState(() => range(7))
  const selected = accounts?.find((a) => a.id === account)
  function load(parent = '') {
    run(async () => {
      const result = await request('accounts', { provider, manager: parent })
      via(parent)
      set(result.accounts)
      choose(result.accounts[0]?.id || '')
    })
  }
  return (
    <>
      <div className="actions">
        <button className="outline" disabled={busy} onClick={() => load()}>
          {accounts ? 'Refresh accounts' : 'List ad accounts'}
        </button>
        {provider === 'google' && !manager && account && (
          <button className="text-button" disabled={busy} onClick={() => load(account)}>
            Browse this manager’s clients
          </button>
        )}
      </div>
      {manager && <p>Google manager · {manager}</p>}
      {accounts?.length === 0 && (
        <p role="status">
          No eligible accounts found. Check the provider permissions or choose a different manager.
        </p>
      )}
      {selected && (
        <>
          <div className="account-range">
            <label>
              Ad account
              <select disabled={busy} value={account} onChange={(e) => choose(e.target.value)}>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {[a.name, a.id, a.currency].filter(Boolean).join(' · ')}
                  </option>
                ))}
              </select>
            </label>
            {['start', 'end'].map((k) => (
              <label key={k}>
                {k === 'start' ? 'Start date' : 'End date'}
                <input
                  type="date"
                  max={new Date().toISOString().slice(0, 10)}
                  disabled={busy}
                  value={dates[k]}
                  onChange={(e) => edit({ ...dates, [k]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <div className="wk-row">
            <div className="actions">
              <CalendarDays size={17} />
              {[7, 14, 30].map((n) => (
                <button
                  key={n}
                  disabled={busy}
                  className="text-button"
                  onClick={() => edit(range(n))}
                >
                  Last {n} days
                </button>
              ))}
            </div>
            <button
              className="primary"
              disabled={busy || !dates.start || !dates.end}
              onClick={() =>
                run(async () =>
                  add(await request('report', { provider, account, manager, ...dates })),
                )
              }
            >
              Import campaigns <ArrowRight size={15} />
            </button>
          </div>
          <p className="wk-note">
            Use 1–31 days. Importing the same account again replaces its previous results.
            Additional accounts must share the same currency and dates. Up to 2,000 campaigns.
          </p>
        </>
      )}
    </>
  )
}

const feedback = {
  invalid:
    'The authorization link expired or was already used. Start a new connection in this tab.',
  denied: 'Authorization was not completed. Your account was not imported.',
  failed: 'The provider could not complete sign-in. Check the app settings and try again.',
}
function AccountTool({ query }) {
  const initial = query.get('channel')
  const [provider, select] = useState(Object.hasOwn(providers, initial) ? initial : 'google')
  const [status, update] = useState({ enabled: [], connected: {} })
  const [busy, wait] = useState(false)
  const [error, fail] = useState(
    Object.hasOwn(feedback, query.get('connection')) ? feedback[query.get('connection')] : '',
  )
  const [reports, save] = useState([])
  const [revision, revise] = useState(0)
  const [server, setServer] = useState(false)
  useEffect(() => {
    if (!document.querySelector('meta[name="gfh-accounts"]')) return
    let stop = false
    setServer(true)
    request('status')
      .then((data) => {
        if (!stop) update(data)
      })
      .catch(() => {
        if (!stop) fail('Account service unavailable. Reload the page to retry.')
      })
    return () => {
      stop = true
    }
  }, [])
  useEffect(() => {
    const until = Object.values(status.connected)
    if (!until.length) return
    const timer = setTimeout(
      () => {
        const now = Date.now()
        update((previous) => ({
          ...previous,
          connected: Object.fromEntries(
            Object.entries(previous.connected).filter(([, end]) => end > now),
          ),
        }))
        const stale = Object.keys(status.connected).filter((id) => status.connected[id] <= now)
        save((previous) => previous.filter((r) => !stale.includes(r.provider)))
      },
      Math.max(0, Math.min(...until) - Date.now()),
    )
    return () => clearTimeout(timer)
  }, [status])
  const current = providers[provider]
  const enabled = status.enabled.includes(provider)
  const connected = status.connected[provider]
  function remove(item) {
    save(reports.filter((r) => r !== item))
  }
  function drop() {
    const connected = { ...status.connected }
    delete connected[provider]
    update({ ...status, connected })
    save(reports.filter((r) => r.provider !== provider))
  }
  async function run(action) {
    if (busy) return
    fail('')
    wait(true)
    try {
      await action()
    } catch (e) {
      if (e.status === 401) drop()
      fail(
        e instanceof TypeError || e.name === 'TimeoutError'
          ? 'Unable to reach the report service. Please retry.'
          : e.message,
      )
    } finally {
      wait(false)
    }
  }
  async function connect() {
    const { url } = await request('connect', { provider })
    location.assign(url)
  }
  function add(data) {
    save(addReport(reports, data))
    revise((n) => n + 1)
  }
  return (
    <div className="account-page">
      <div className="account-platforms" role="group" aria-label="Reporting platforms">
        {Object.entries(providers).map(([id, p]) => (
          <button
            type="button"
            className="panel"
            key={id}
            aria-pressed={id === provider}
            disabled={busy}
            onClick={() => {
              select(id)
              fail('')
            }}
          >
            <Mark item={byId.get(id)} />
            <span>
              <strong>{p.name}</strong>
              <small>
                {status.connected[id]
                  ? 'Connected'
                  : status.enabled.includes(id)
                    ? 'Ready to connect'
                    : 'Setup required'}
              </small>
            </span>
            {provider === id && <Check size={19} />}
          </button>
        ))}
      </div>
      <section className="panel wk-pane wk-inputs account-control">
        <div className="wk-row">
          <h2>
            <Cable size={20} /> {current.name} reporting
          </h2>
          <External href={current.docs}>API guide</External>
        </div>
        <p>{current.metric}</p>
        <p className="wk-note">
          {current.scope} No ad creation, campaign edits or budget changes are submitted.
        </p>
        {!enabled && (
          <div className="account-info">
            <strong>{server ? 'Provider setup required' : 'Local analysis available'}</strong>
            <p>
              {server
                ? 'The site operator must enable this provider on the report server.'
                : 'Live sign-in requires the account service. This static copy can show examples and process CSV files.'}
            </p>
            <details>
              <summary>Connection requirements</summary>
              <p>
                {current.needs}. The site operator registers the callback path{' '}
                <code>{'/api/ads/callback/' + provider}</code> on the HTTPS site. Keep credentials
                on the server. Never paste them into a report.
              </p>
            </details>
          </div>
        )}
        {connected ? (
          <>
            <div className="wk-row">
              <strong>
                Connected until{' '}
                {new Date(connected).toLocaleTimeString('en-US', {
                  hour: 'numeric',
                  minute: '2-digit',
                })}{' '}
                local time
              </strong>
              <button
                className="outline"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await request('disconnect', { provider })
                    drop()
                  })
                }
              >
                <Unplug size={15} /> Disconnect
              </button>
            </div>
            <Pull key={provider} {...{ provider, run, busy, add }} />
          </>
        ) : (
          <div className="actions">
            {enabled && (
              <button className="primary" disabled={busy} onClick={() => run(connect)}>
                Connect {current.name} <ExternalLink size={15} />
              </button>
            )}
            <a className={enabled ? 'outline' : 'primary'} href="/tools/performance/">
              Import a CSV <ArrowRight size={15} />
            </a>
            {!reports.length && (
              <button type="button" className="outline" onClick={() => save([sampleReport])}>
                <FileChartColumn size={16} /> Try example report
              </button>
            )}
          </div>
        )}
        {busy && <p role="status">Contacting the account service…</p>}
        {error && <p role="alert">{error}</p>}
        {enabled && !connected && reports.length > 0 && (
          <p className="wk-warning">
            Connecting opens the provider and clears unsaved results. Export them first, or connect
            all providers before importing.
          </p>
        )}
      </section>
      {reports.length > 0 && (
        <Report
          key={revision + '-' + reports.length}
          reports={reports}
          remove={remove}
          clear={() => save([])}
        />
      )}
      <details className="panel wk-pane">
        <summary>Permissions and data handling</summary>
        <p>
          Only connect accounts you are authorized to use. Sign-in happens on the provider’s site.
          The server holds the access token in memory for up to 45 minutes and retrieves reports on
          request. Disconnect ends the local connection. To revoke app permissions, use your
          provider’s settings.
        </p>
        <p>
          Reports are not saved to a database. Sending data to another tool uses temporary storage
          in this tab. The receiving tool removes the transfer when it opens. Clear results or close
          the tab after use.
        </p>
        <a className="external" href="/guides/account-data/">
          Manage access and remove your data <ArrowRight size={14} />
        </a>
      </details>
    </div>
  )
}

export default function AdAccounts() {
  const query = useQuery()
  return <AccountTool key={query.toString()} query={query} />
}
