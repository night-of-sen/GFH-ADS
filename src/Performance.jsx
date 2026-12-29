import React, { useEffect, useRef, useState } from 'react'
import { Plus, Upload, X } from 'lucide-react'
import { auditCampaigns, auditExportRows, fields, importCampaigns, maxRows } from './performance.js'
import { Csv } from './ToolFields'
import { currencies, decimals } from './metrics'
import { sendReport, takeReport } from './reportBridge.js'
import { useQuery } from './useCampaigns'
import { byId } from './catalog'
import AuditBenchmark from './AuditBenchmark.jsx'
import { selection } from './benchmarks.js'

const example = [
  {
    campaign: 'Search · Brand',
    channel: 'Google Ads',
    spend: '300',
    impressions: '16000',
    clicks: '640',
    conversions: '25',
    revenue: '1750',
  },
  {
    campaign: 'Search · Generic',
    channel: 'Google Ads',
    spend: '450',
    impressions: '30000',
    clicks: '570',
    conversions: '12',
    revenue: '720',
  },
  {
    campaign: 'Spring video',
    channel: 'Meta Ads',
    spend: '400',
    impressions: '51000',
    clicks: '660',
    conversions: '21',
    revenue: '1365',
  },
  {
    campaign: 'New audience',
    channel: 'TikTok Ads',
    spend: '110',
    impressions: '22000',
    clicks: '180',
    conversions: '0',
    revenue: '0',
  },
]
const initial = {
  currency: 'USD',
  cpa: '',
  roas: '',
  margin: '',
  budget: '',
  days: '',
  elapsed: '',
}
const exampleSettings = {
  currency: 'USD',
  cpa: '24',
  roas: '3',
  margin: '40',
  budget: '3000',
  days: '30',
  elapsed: '10',
}
const settingsLabels = {
  cpa: 'Target CPA',
  roas: 'Target ROAS (×)',
  margin: 'Margin before ads (%)',
  budget: 'Total budget',
  days: 'Flight days',
  elapsed: 'Days elapsed',
}
const pageSize = 8
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const display = (n, suffix = '') => (n == null ? '—' : number.format(n) + suffix)

function Metric({ title, value }) {
  return (
    <div>
      <dt>{title}</dt>
      <dd>{value}</dd>
    </div>
  )
}

function Results({ audit, sample }) {
  const { total, channels, rows, pace, targets } = audit
  const [transferError, setTransferError] = useState('')
  const [view, setView] = useState('channel')
  const [limit, setLimit] = useState(20)
  const visible = view === 'channel' ? channels : rows
  const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: targets.currency })
  const cash = (value) => (value == null ? '—' : money.format(value))
  return (
    <>
      <div className="perf-line">
        <h2>
          {sample ? 'Example audit' : 'Audit results'} · {targets.currency}
        </h2>
        <Csv
          filename={sample ? 'example-performance-audit.csv' : 'performance-audit.csv'}
          rows={auditExportRows(audit)}
        >
          Export CSV
        </Csv>
      </div>
      <button
        type="button"
        className="outline"
        onClick={() => {
          try {
            if (view === 'row' && rows.length > 32)
              throw Error('Switch to channel grouping or import up to 32 rows.')
            sendReport(
              'optimize',
              rows,
              targets.currency,
              (sample ? 'Example audit' : 'Performance audit') +
                (view === 'row' ? ' · By row' : ''),
              view === 'row',
            )
          } catch (error) {
            setTransferError(error.message)
          }
        }}
      >
        Optimize this budget
      </button>
      <p className="perf-note">
        Uses the current grouping. Choose “By row” below to allocate by campaign.
      </p>
      {transferError && <p role="alert">{transferError}</p>}
      <dl className="perf-kpis">
        <Metric title="Total spend" value={cash(total.spend)} />
        <Metric title="Conversions" value={display(total.conversions)} />
        <Metric title="Revenue" value={cash(total.revenue)} />
        <Metric title="Blended CPA" value={cash(total.cpa)} />
        <Metric title="Blended ROAS" value={display(total.roas, '×')} />
      </dl>
      {targets.margin != null && (
        <p className="perf-note">
          At a {display(targets.margin, '%')} margin, break-even ROAS is{' '}
          <strong>{display(100 / targets.margin, '×')}</strong>.{' '}
          {total.contribution == null ? (
            'Complete the revenue column to estimate contribution.'
          ) : (
            <>
              Contribution after media spend is <strong>{cash(total.contribution)}</strong> before
              overhead.
            </>
          )}
        </p>
      )}
      {pace && (
        <div className="perf-pace">
          <h3>
            Budget pace · day {pace.elapsed} of {pace.days}
          </h3>
          <progress
            value={Math.min(total.spend, pace.budget)}
            max={pace.budget}
            aria-label="Budget used"
          />
          <p>
            Spent {cash(total.spend)} of {cash(pace.budget)} (
            {display((total.spend / pace.budget) * 100, '%')}). An even pace would be{' '}
            {cash(pace.expected)}.
          </p>
          <p>
            {pace.daily == null ? (
              'The flight has ended.'
            ) : (
              <>
                At the current pace, final spend would be <strong>{cash(pace.projected)}</strong>
                .{' '}
              </>
            )}
            {pace.remaining < 0 ? (
              <>
                {' '}
                Budget exceeded by <strong>{cash(-pace.remaining)}</strong>. Check delivery limits
                and pending charges.
              </>
            ) : pace.daily == null ? (
              <> {cash(pace.remaining)} unspent.</>
            ) : (
              <>
                {' '}
                Plan around <strong>{cash(pace.daily)} per day</strong> for the remaining{' '}
                {pace.days - pace.elapsed} {pace.days - pace.elapsed === 1 ? 'day' : 'days'} and cap
                total additional spend at {cash(pace.remaining)}.
              </>
            )}
          </p>
        </div>
      )}
      {total.checks.length > 0 && (
        <ul className="perf-checks">
          {total.checks.map((check) => (
            <li key={check}>{check}</li>
          ))}
        </ul>
      )}
      <div className="perf-line">
        <h3>Performance by {view}</h3>
        <select
          aria-label="Group results"
          value={view}
          onChange={(event) => {
            setTransferError('')
            setView(event.target.value)
            setLimit(20)
          }}
        >
          <option value="channel">By channel</option>
          <option value="row">By row</option>
        </select>
      </div>
      <div className="perf-scroll" tabIndex={0}>
        <table>
          <thead>
            <tr>
              {[
                'Channel',
                'Spend',
                'Revenue',
                'Conversions',
                'CPA',
                'ROAS',
                'CTR',
                'CPC',
                'CPM',
                'CVR',
                'Checks',
              ].map((label) => (
                <th key={label} scope="col">
                  {label === 'Channel' && view === 'row' ? 'Campaign' : label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...visible.slice(0, limit), total].map((row, i) => (
              <tr key={i}>
                <th scope="row">
                  {row === total ? (
                    'Total'
                  ) : view === 'channel' ? (
                    row.channel
                  ) : (
                    <>
                      {row.campaign}
                      <small>{row.channel}</small>
                    </>
                  )}
                </th>
                <td>{cash(row.spend)}</td>
                <td>{cash(row.revenue)}</td>
                <td>{display(row.conversions)}</td>
                <td>{cash(row.cpa)}</td>
                <td>{display(row.roas, '×')}</td>
                <td>{display(row.ctr, '%')}</td>
                <td>{cash(row.cpc)}</td>
                <td>{cash(row.cpm)}</td>
                <td>{display(row.cvr, '%')}</td>
                <td>{row.checks.join(' ') || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {visible.length > limit && (
        <button className="text-button" onClick={() => setLimit(limit + 20)}>
          Show more ({visible.length - limit} remaining)
        </button>
      )}
      <p className="muted">
        Totals use all {rows.length} rows. Rates use combined counts. A dash means unavailable or
        undefined. Platforms may credit the same order. Compare attribution windows and reconcile
        sales before moving budget.
      </p>
      <a href="/tools/reconcile/" className="external">
        Compare store orders with channel claims
      </a>
      <details>
        <summary>How metrics are calculated</summary>
        <p>
          CPA = spend ÷ conversions. ROAS = revenue ÷ spend. CTR = clicks ÷ impressions. CPC = spend
          ÷ clicks. CPM = spend per thousand impressions. CVR = conversions ÷ clicks. Contribution =
          revenue × margin − spend. The pace forecast assumes steady daily spend.
        </p>
      </details>
    </>
  )
}

export default function Performance({ campaigns }) {
  const query = useQuery()
  const draft = campaigns.list.find((row) => row.id === query.get('draft') && row.fields.budget)
  return (
    <>
      {campaigns.ready && query.has('draft') && !draft && (
        <p role="alert">
          The saved budget was not found on this device. Enter your budget manually.
        </p>
      )}
      <AuditForm
        incoming={query.get('source') === 'report' && !draft}
        key={draft?.id || 'manual'}
        draft={draft}
        benchmark={selection(query)}
      />
    </>
  )
}

function AuditForm({ draft, benchmark, incoming }) {
  const fieldsFromPlan = draft?.fields
  const [rows, setRows] = useState(() =>
    draft ? [{ campaign: fieldsFromPlan.name, channel: byId.get(draft.channel).name }] : [{}],
  )
  const [settings, setSettings] = useState(() =>
    draft
      ? {
          ...initial,
          budget: (fieldsFromPlan.budget * fieldsFromPlan.days).toFixed(
            decimals(fieldsFromPlan.currency),
          ),
          days: fieldsFromPlan.days,
          currency: fieldsFromPlan.currency,
        }
      : initial,
  )
  const [fixedCurrency, lock] = useState(draft ? fieldsFromPlan.currency : null)
  const [usingBrief, attach] = useState(!!draft)
  const [page, setPage] = useState(0)
  const [error, setError] = useState('')
  const [sample, setSample] = useState(false)
  const [audit, setAudit] = useState(null)
  const [notes, setNotes] = useState('')
  const [reading, setReading] = useState(false)
  const file = useRef(null)
  const results = useRef(null)
  useEffect(() => {
    if (!incoming) return
    const report = takeReport()
    if (!report) {
      setError('The transfer expired or was already opened. Reopen the report to send it again.')
      return
    }
    try {
      const imported = importCampaigns(report.csv)
      const options = { ...initial, currency: report.currency }
      const result = auditCampaigns(imported.rows, options)
      setRows(imported.rows)
      setSettings(options)
      lock(report.currency)
      setSample(report.label.startsWith('Example'))
      setNotes(report.label + ' · ' + imported.notes.join(' '))
      setAudit(result)
    } catch (e) {
      setError(e.message)
    }
  }, [incoming])
  const start = page * pageSize
  const lastPage = Math.ceil(rows.length / pageSize) - 1

  function edit(updated) {
    setRows(updated.length ? updated : [{}])
    setPage(Math.max(0, Math.min(page, Math.ceil(updated.length / pageSize) - 1)))
    setError('')
    setAudit(null)
  }
  function replace(next, options, demo, message = '') {
    edit(next)
    setPage(0)
    setSettings(options)
    setSample(demo)
    setNotes(message)
    if (demo || !message) {
      attach(false)
      lock(null)
    }
    if (demo) setAudit(auditCampaigns(next, options))
  }
  async function importFile(event) {
    const input = event.target
    const selected = input.files[0]
    if (!selected) return
    input.value = ''
    setReading(true)
    try {
      if (selected.size > 2_000_000) throw new Error('Choose a CSV up to 2 MB.')
      const bytes = new Uint8Array(await selected.arrayBuffer())
      const encoding = bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le' : 'utf-8'
      const imported = importCampaigns(new TextDecoder(encoding).decode(bytes))
      const options = sample ? initial : settings
      if (
        imported.currency &&
        options.currency !== imported.currency &&
        (usingBrief || options.budget || options.cpa)
      ) {
        throw new Error(
          'The imported currency differs from your budget or cost target. Clear the current inputs or use a matching report.',
        )
      }
      lock(imported.currency || (usingBrief ? fieldsFromPlan.currency : null))
      replace(
        imported.rows,
        { ...options, currency: imported.currency || options.currency },
        false,
        selected.name + ' · ' + imported.notes.join(' '),
      )
    } catch (e) {
      setError(e.message)
    } finally {
      setReading(false)
    }
  }

  function run(event) {
    event.preventDefault()
    try {
      setAudit(auditCampaigns(rows, settings))
      setError('')
      requestAnimationFrame(() => results.current?.focus())
    } catch (e) {
      setAudit(null)
      setError(e.message)
      const row = /^Row (\d+)/.exec(e.message)
      if (row) setPage(Math.floor((Number(row[1]) - 1) / pageSize))
    }
  }

  return (
    <div className="perf">
      <form onSubmit={run} className="panel">
        <fieldset disabled={reading}>
          <div className="perf-line">
            <h2>Campaign data</h2>
            <div className="actions">
              <button
                type="button"
                className="text-button"
                onClick={() => replace(example, exampleSettings, true)}
              >
                Load example
              </button>
              <button type="button" className="outline" onClick={() => file.current.click()}>
                <Upload size={16} />
                {reading ? 'Reading…' : 'Import CSV'}
              </button>
              <input
                ref={file}
                type="file"
                accept=".csv,.tsv,text/csv"
                hidden
                onChange={importFile}
              />
            </div>
          </div>
          {benchmark.row && (
            <p>
              After the audit, compare your USD results with{' '}
              <strong>
                {benchmark.study.label} · {benchmark.row.industry}
              </strong>
              .
            </p>
          )}
          <p>
            Use one currency and reporting period. Spend is required. Leave unknown metrics blank
            and enter 0 for a measured zero.
          </p>
          <a className="external" href="/tools/accounts/">
            Import from an ad account
          </a>
          <details>
            <summary>CSV format and limits</summary>
            <p>
              Import replaces all rows. Use UTF-8 or UTF-16LE CSV or TSV up to 2 MB and {maxRows}{' '}
              rows. English Google Ads and Meta headings such as Campaign name, Cost, Amount spent
              (USD), Impr., Link clicks, Results and Conv. value are recognized. When a Meta report
              includes both Link clicks and Clicks (all), the audit uses Link clicks. Use decimal
              points and quote numbers containing commas.
            </p>
            <code>Campaign,Channel,Spend,Impressions,Clicks,Conversions,Revenue</code>
            <p>
              Exclude overlapping totals and use one conversion definition. Use a three-letter
              currency code for ambiguous symbols such as $ or ¥ in headings. Currency labels do not
              convert amounts. Files stay in this browser.
            </p>
          </details>
          {usingBrief && (
            <p className="perf-note">
              Started from {fieldsFromPlan.name} · {fieldsFromPlan.currency}. Enter spend to date
              and days elapsed. Only include results for this plan. Editing these inputs leaves the
              saved brief unchanged.
            </p>
          )}
          {sample && (
            <p className="perf-note" role="status">
              Example data · Clear before entering your own campaigns.
            </p>
          )}
          {notes && (
            <p className="perf-note" role="status">
              {notes}
            </p>
          )}
          <div className="perf-editor">
            {rows.slice(start, start + pageSize).map((row, index) => {
              const position = start + index
              return (
                <div className="perf-row" key={position}>
                  {Object.entries(fields).map(([key, label]) => (
                    <label key={key}>
                      <span>
                        {label}
                        {key === 'spend' ? ' *' : ''}
                      </span>
                      <input
                        value={row[key] ?? ''}
                        aria-label={label + ' row ' + (position + 1)}
                        placeholder={
                          key === 'channel'
                            ? 'Optional'
                            : key === 'campaign'
                              ? 'Row ' + (position + 1)
                              : '—'
                        }
                        inputMode={key === 'campaign' || key === 'channel' ? 'text' : 'decimal'}
                        onChange={(event) => {
                          const next = [...rows]
                          next[position] = { ...row, [key]: event.target.value }
                          edit(next)
                        }}
                      />
                    </label>
                  ))}
                  <button
                    className="icon"
                    aria-label={'Remove row ' + (position + 1)}
                    type="button"
                    onClick={() => edit(rows.filter((_, i) => i !== position))}
                  >
                    <X size={17} />
                  </button>
                </div>
              )
            })}
          </div>
          <div className="perf-line">
            <button
              type="button"
              className="text-button"
              disabled={rows.length >= maxRows}
              onClick={() => {
                edit([...rows, {}])
                setPage(Math.floor(rows.length / pageSize))
              }}
            >
              <Plus size={16} /> Add row
            </button>
            {lastPage > 0 && (
              <div className="actions">
                <button
                  className="outline"
                  type="button"
                  disabled={!page}
                  onClick={() => setPage(page - 1)}
                >
                  Previous
                </button>
                {start + 1}–{Math.min(rows.length, start + pageSize)} of {rows.length}
                <button
                  className="outline"
                  type="button"
                  disabled={page === lastPage}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </div>
          <h3>Targets &amp; budget</h3>
          <p>
            Set optional targets for the entire report. For pacing, enter a total budget, planned
            flight length and completed days.
          </p>
          <div className="perf-goals">
            <label>
              Currency
              <select
                disabled={!!fixedCurrency}
                value={settings.currency}
                onChange={(event) => {
                  edit(rows)
                  setSettings({ ...settings, currency: event.target.value })
                }}
              >
                {currencies.map((code) => (
                  <option key={code}>{code}</option>
                ))}
              </select>
            </label>
            {Object.entries(settingsLabels).map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  inputMode="decimal"
                  placeholder="—"
                  value={settings[key]}
                  onChange={(event) => {
                    edit(rows)
                    setSettings({ ...settings, [key]: event.target.value })
                  }}
                />
              </label>
            ))}
          </div>
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <button className="primary">Run audit</button>
            <button
              type="button"
              className="text-button"
              onClick={() => replace([{}], initial, false)}
            >
              Clear
            </button>
            <Csv
              filename="campaign-template.csv"
              rows={[
                Object.fromEntries([...Object.values(fields), 'Currency'].map((k) => [k, ''])),
              ]}
            >
              Download template
            </Csv>
          </div>
        </fieldset>
      </form>
      {audit && (
        <section className="panel" ref={results} aria-label="Audit results" tabIndex={-1}>
          <Results audit={audit} sample={sample} />
          <AuditBenchmark audit={audit} sample={sample} benchmark={benchmark} />
        </section>
      )}
    </div>
  )
}
