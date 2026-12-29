import React, { useEffect, useId, useRef, useState } from 'react'
import { Download, FileUp } from 'lucide-react'
import {
  currencies,
  example,
  exportReconciliationCsv,
  MAX_CSV_BYTES,
  moneyFormatter,
  parseReconciliationCsv,
  reconcileOrders,
  reviewFlags,
} from './reconcile.js'

const inputConfig = {
  orders: {
    heading: 'Store orders',
    description: 'Use one row per order with the store’s recorded total.',
    header: 'order_id,order_value',
  },
  claims: {
    heading: 'Ad or affiliate claims',
    description: 'Use one row per order and channel with the reported conversion value.',
    header: 'order_id,channel,claimed_value',
  },
}

function CsvInput({ source, value, error, reading, onChange, onFile }) {
  const id = useId()
  const { heading, description, header } = inputConfig[source]
  return (
    <section className="reconcile-input" aria-labelledby={id + '-heading'}>
      <h3 id={id + '-heading'}>{heading}</h3>
      <p id={id + '-help'}>{description} Include a header row.</p>
      <label className="reconcile-label" htmlFor={id}>
        Paste {heading.toLowerCase()} CSV
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(event) => onChange(source, event.target.value)}
        placeholder={header}
        aria-describedby={id + '-help' + (error ? ' ' + id + '-error' : '')}
        aria-invalid={!!error}
        spellCheck={false}
        autoComplete="off"
        className="reconcile-textarea"
      />
      <div className="reconcile-file-row">
        <label className="outline reconcile-file">
          <FileUp size={16} aria-hidden="true" />
          Upload {source === 'orders' ? 'store orders' : 'channel claims'} CSV
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) onFile(source, file)
            }}
          />
        </label>
        {reading && <span role="status">Reading CSV…</span>}
      </div>
      {error && (
        <p className="reconcile-error" id={id + '-error'} role="alert">
          {error}
        </p>
      )}
    </section>
  )
}

function downloadCsv(results, currency) {
  const csv = exportReconciliationCsv(results, currency)
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'order-reconciliation.csv'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const pageSize = 25
const displayLimit = 4

function displayValues(values, format) {
  const shown = values.slice(0, displayLimit).map(format).join(' / ')
  const remaining = values.length - displayLimit
  return remaining > 0 ? shown + ` and ${remaining} more in CSV` : shown
}

function ResultRows({ rows, format }) {
  return rows.map(({ id, orderRows, orderValues, orderValue, channels, flags }) => (
    <tr key={id}>
      <th scope="row">{id}</th>
      <td>
        {orderValue !== null && <strong>{format(orderValue)}</strong>}
        {orderValues.length > 1 && <strong>{displayValues(orderValues, format)}</strong>}
        {orderRows === 0 && <span className="reconcile-muted">No store row</span>}
        {orderRows > 1 && <small>{orderRows} store rows</small>}
      </td>
      <td>
        {channels.length ? (
          <ul className="reconcile-claims">
            {channels.slice(0, displayLimit).map((claim) => (
              <li key={claim.channel}>
                <strong>{claim.channel}</strong>
                <small>
                  {displayValues(claim.values, format)}
                  {claim.rows > 1 && ` · ${claim.rows} rows`}
                </small>
              </li>
            ))}
            {channels.length > displayLimit && (
              <li className="reconcile-muted">
                {channels.length - displayLimit} more channels in CSV
              </li>
            )}
          </ul>
        ) : (
          <span className="reconcile-muted">No claims</span>
        )}
      </td>
      <td>
        {flags.length ? (
          <ul className="reconcile-findings">
            {flags.map((flag) => (
              <li key={flag}>
                <strong>{reviewFlags[flag].label}</strong>
                <small>{reviewFlags[flag].action}</small>
              </li>
            ))}
          </ul>
        ) : (
          <span className="reconcile-matched">Matched</span>
        )}
      </td>
    </tr>
  ))
}

function Results({ report, currency }) {
  const heading = useRef(null)
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const { results, counts, summary } = report
  const format = moneyFormatter(currency)
  const query = search.trim().toLowerCase()
  const filtered = results.filter(
    (row) =>
      (filter === 'all' ||
        (filter === 'review' ? row.flags.length > 0 : row.flags.includes(filter))) &&
      row.id.toLowerCase().includes(query),
  )
  const start = page * pageSize
  const visible = filtered.slice(start, start + pageSize)
  const range = `${start + 1}–${start + visible.length} of ${filtered.length}`

  useEffect(() => {
    heading.current?.focus()
  }, [report])

  return (
    <section className="panel reconcile-results" aria-labelledby="reconciliation-results">
      <div className="reconcile-result-heading">
        <h2 id="reconciliation-results" tabIndex={-1} ref={heading}>
          Reconciliation results
        </h2>
        <button
          type="button"
          className="outline"
          disabled={!results.length}
          onClick={() => downloadCsv(results, currency)}
        >
          <Download size={16} aria-hidden="true" />
          Download reconciliation CSV
        </button>
      </div>
      <dl className="reconcile-totals" aria-label="Reconciliation totals">
        <div>
          <dt>Store orders</dt>
          <dd>{summary.storeOrders}</dd>
        </div>
        <div>
          <dt>Store orders with claims</dt>
          <dd>{summary.matchedOrders}</dd>
        </div>
        <div>
          <dt>Order IDs to review</dt>
          <dd>{summary.idsToReview}</dd>
        </div>
        <div>
          <dt>Store order value</dt>
          <dd>{format(summary.storeValue)}</dd>
        </div>
      </dl>
      <p className="reconcile-muted reconcile-method">
        Store value counts each order ID once and excludes orders with conflicting store totals.{' '}
        These results compare reported records. Measure channel lift separately.
      </p>
      {summary.conflictingOrders > 0 && (
        <p className="reconcile-conflicts">
          {summary.conflictingOrders}{' '}
          {summary.conflictingOrders === 1 ? 'order has' : 'orders have'} conflicting store totals.
        </p>
      )}
      {results.length > 0 && (
        <div className="reconcile-filters">
          <label className="reconcile-label">
            Filter findings
            <select
              value={filter}
              onChange={(event) => {
                setFilter(event.target.value)
                setPage(0)
              }}
            >
              <option value="all">All order IDs ({results.length})</option>
              <option value="review">Needs review ({summary.idsToReview})</option>
              {Object.entries(reviewFlags).map(([key, flag]) => (
                <option key={key} value={key}>
                  {flag.label} ({counts[key]})
                </option>
              ))}
            </select>
          </label>
          <label className="reconcile-label">
            Find order ID
            <input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setPage(0)
              }}
              type="search"
            />
          </label>
        </div>
      )}
      {visible.length > 0 ? (
        <>
          <div
            className="reconcile-table-wrap"
            role="region"
            aria-label="Order reconciliation details"
            tabIndex={0}
          >
            <table className="reconcile-table">
              <thead>
                <tr>
                  <th scope="col">Order ID</th>
                  <th scope="col">Store record</th>
                  <th scope="col">Channel claims</th>
                  <th scope="col">Findings and next steps</th>
                </tr>
              </thead>
              <tbody>
                <ResultRows rows={visible} format={format} />
              </tbody>
            </table>
          </div>
          <div className="reconcile-pages">
            <span role="status">{range} order IDs</span>
            {filtered.length > pageSize && (
              <div className="actions">
                <button
                  type="button"
                  className="outline"
                  onClick={() => setPage(page - 1)}
                  disabled={page === 0}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="outline"
                  onClick={() => setPage(page + 1)}
                  disabled={start + pageSize >= filtered.length}
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </>
      ) : (
        <p className="reconcile-empty" role="status">
          {results.length ? 'No order IDs match this filter.' : 'Both CSVs contain headers only.'}
        </p>
      )}
    </section>
  )
}

export default function Reconcile() {
  const [inputs, setInputs] = useState({ orders: '', claims: '' })
  const [currency, setCurrency] = useState('USD')
  const [errors, setErrors] = useState({})
  const [reading, setReading] = useState({})
  const [report, setReport] = useState(null)
  const version = useRef({ orders: 0, claims: 0 })

  function editInput(source, text) {
    version.current[source] += 1
    setInputs((current) => ({ ...current, [source]: text }))
    setErrors((current) => ({ ...current, [source]: '' }))
    setReading((current) => ({ ...current, [source]: false }))
    setReport(null)
  }

  async function readFile(source, file) {
    editInput(source, '')
    const current = version.current[source]
    if (file.size > MAX_CSV_BYTES) {
      setErrors((previous) => ({ ...previous, [source]: 'Use a CSV up to 1 MiB.' }))
      return
    }
    setReading((previous) => ({ ...previous, [source]: true }))
    try {
      const text = await file.text()
      if (current === version.current[source]) editInput(source, text)
    } catch {
      if (current !== version.current[source]) return
      setReading((previous) => ({ ...previous, [source]: false }))
      setErrors((previous) => ({
        ...previous,
        [source]: 'Unable to read this file. Try pasting the CSV.',
      }))
    }
  }

  function loadExample() {
    editInput('orders', example.orders)
    editInput('claims', example.claims)
    setCurrency('USD')
  }

  function submit(event) {
    event.preventDefault()
    const nextErrors = {}
    const parsed = {}
    for (const source of Object.keys(inputConfig)) {
      try {
        parsed[source] = parseReconciliationCsv(inputs[source], source, currency)
      } catch (error) {
        nextErrors[source] = error.message
      }
    }
    setErrors(nextErrors)
    setReport(Object.keys(nextErrors).length ? null : reconcileOrders(parsed.orders, parsed.claims))
  }

  return (
    <div className="reconcile-tool">
      <section className="panel reconcile-setup" aria-labelledby="reconcile-inputs">
        <h2 id="reconcile-inputs">Compare order records</h2>
        <p className="reconcile-muted">
          Remove personal details. Use the same date range and currency. Include order IDs, amounts,
          channel names, and optional currency codes. This tool reads the CSVs in your browser.
        </p>
        <form onSubmit={submit}>
          <div className="reconcile-input-grid">
            {Object.keys(inputConfig).map((source) => (
              <CsvInput
                key={source}
                source={source}
                value={inputs[source]}
                error={errors[source]}
                reading={reading[source]}
                onChange={editInput}
                onFile={readFile}
              />
            ))}
          </div>
          <div className="reconcile-form-footer">
            <label className="reconcile-label">
              Currency
              <select
                value={currency}
                onChange={(event) => {
                  setCurrency(event.target.value)
                  setErrors({})
                  setReport(null)
                }}
              >
                {currencies.map((code) => (
                  <option value={code} key={code}>
                    {code}
                  </option>
                ))}
              </select>
            </label>
            <div className="actions">
              <button type="button" className="outline" onClick={loadExample}>
                Load example
              </button>
              <button type="submit" className="primary" disabled={reading.orders || reading.claims}>
                Reconcile orders
              </button>
            </div>
          </div>
          <details className="reconcile-format">
            <summary>CSV format and limits</summary>
            <p>
              Use comma-separated CSVs with up to 10,000 rows and 1 MiB per file. Use decimal
              amounts without currency symbols or thousands separators. An optional{' '}
              <code>currency</code> column verifies each row against your selection.
            </p>
            <p>
              Trimmed order IDs match exactly, including case and leading zeros. Channel names are
              compared without regard to case. Value checks use the selected currency’s decimal
              precision and a consistent store total. Import the downloaded order ID column as text
              to preserve leading zeros in a spreadsheet.
            </p>
          </details>
        </form>
      </section>
      {report && <Results report={report} currency={currency} />}
    </div>
  )
}
