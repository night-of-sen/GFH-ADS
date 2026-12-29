import React, { useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, Plus, Upload, X } from 'lucide-react'
import { currencies } from './metrics.js'
import { takeReport } from './reportBridge.js'
import { useQuery } from './useCampaigns.js'
import {
  defaultOptions,
  example,
  exportRecommendations,
  fromPerformanceCsv,
  maxChannels,
  maxChannelName,
  maxReportBytes,
  objectives,
  optimizeBudget,
} from './optimize.js'

const amountFormat = (currency) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    currencyDisplay: 'code',
  })
const numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })

function Field({ label, value, change, placeholder, mode = 'decimal', disabled, hint }) {
  return (
    <label className="opt-field">
      <span>{label}</span>
      <input
        value={value ?? ''}
        onChange={(event) => change(event.target.value)}
        inputMode={mode === 'text' ? undefined : mode}
        maxLength={mode === 'text' ? maxChannelName : 80}
        placeholder={placeholder}
        disabled={disabled}
      />
      {hint && <small>{hint}</small>}
    </label>
  )
}

function Channel({ entry, index, target, objective, update, remove }) {
  const assumptionKey = objective === 'roas' ? 'revenue' : objective
  const disabled = entry.mode === 'exclude'
  const set = (key) => (value) => update({ [key]: value })
  return (
    <fieldset className="opt-channel">
      <legend>{entry.name.trim() || `Channel ${index + 1}`}</legend>
      <div className="opt-channel-tools">
        <label className="opt-field">
          <span>Allocation rule</span>
          <select
            value={entry.mode ?? 'adjust'}
            onChange={(event) => set('mode')(event.target.value)}
          >
            <option value="adjust">Optimize</option>
            <option value="lock">Lock current spend</option>
            <option value="exclude">Exclude from plan</option>
          </select>
        </label>
        <button
          type="button"
          className="outline opt-remove"
          onClick={remove}
          aria-label={`Remove channel ${index + 1}`}
        >
          <X size={15} aria-hidden="true" />
          <span>Remove</span>
        </button>
      </div>
      <div className="opt-channel-fields">
        <Field
          label="Channel name"
          mode="text"
          value={entry.name}
          change={set('name')}
          placeholder="e.g. Google Ads"
        />
        <Field
          label="Current allocation"
          value={entry.current}
          change={set('current')}
          placeholder="0"
        />
        <Field
          label="Minimum spend"
          value={entry.min}
          change={set('min')}
          placeholder="0"
          disabled={disabled}
        />
        <Field
          label="Maximum spend"
          value={entry.max}
          change={set('max')}
          placeholder="No additional cap"
          disabled={disabled}
        />
        <Field
          label="Observed spend"
          value={entry.spend}
          change={set('spend')}
          placeholder="Report total"
        />
        <Field
          label={`Recorded ${target.result.toLowerCase()}`}
          value={entry[target.field]}
          change={set(target.field)}
          placeholder="Unknown"
          mode={['clicks', 'impressions'].includes(target.field) ? 'numeric' : 'decimal'}
        />
        {target.field === 'revenue' && (
          <Field
            label="Recorded conversions"
            value={entry.conversions}
            change={set('conversions')}
            placeholder="For evidence weight"
          />
        )}
        <Field
          label={`Assumed ${target.assumption.toLowerCase()}`}
          value={entry.assumptions?.[assumptionKey]}
          change={(value) =>
            update({ assumptions: { ...entry.assumptions, [assumptionKey]: value } })
          }
          placeholder="Optional override"
        />
      </div>
    </fieldset>
  )
}

function download(result) {
  const url = URL.createObjectURL(
    new Blob([exportRecommendations(result)], { type: 'text/csv;charset=utf-8' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = 'budget-recommendations.csv'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function Plan({ result }) {
  const head = useRef(null)
  useEffect(() => {
    head.current?.focus()
  }, [])
  const { proposed, current, currency, scale, budget, remaining, objective, floor } = result
  const target = objectives[objective]
  const dollars = amountFormat(currency)
  const money = (units) => dollars.format(units / scale)
  const unit = (value) =>
    value == null
      ? 'Unavailable'
      : target.field === 'revenue'
        ? dollars.format(value)
        : numberFormat.format(value)
  const modeledChange =
    current.unknown === 0 &&
    proposed.unknown === 0 &&
    current.central != null &&
    proposed.central != null
      ? proposed.central - current.central
      : null
  const percent = (units) => (budget ? Math.max(0, Math.min(100, (100 * units) / budget)) : 0)
  const signed = (units) => (units > 0 ? '+' + money(units) : money(units))
  return (
    <section className="panel opt-plan" aria-labelledby="opt-result">
      <div className="opt-between">
        <div>
          <h2 id="opt-result" ref={head} tabIndex={-1}>
            Budget recommendation
          </h2>
          <p className="opt-note">Scenario for {target.label.toLowerCase()}.</p>
        </div>
        <button type="button" className="outline" onClick={() => download(result)}>
          <ArrowDownToLine size={17} aria-hidden="true" /> Download recommendations CSV
        </button>
      </div>
      <dl className="opt-totals">
        <div>
          <dt>Budget available</dt>
          <dd>{money(budget)}</dd>
        </div>
        <div>
          <dt>Current allocation</dt>
          <dd>{money(current.units)}</dd>
        </div>
        <div>
          <dt>Recommended spend</dt>
          <dd>{money(proposed.units)}</dd>
        </div>
        <div>
          <dt>Unallocated budget</dt>
          <dd>{money(remaining)}</dd>
        </div>
      </dl>
      {remaining > 0 && (
        <p className="opt-callout">
          Remaining funds stay unallocated when spending caps, missing evidence or the selected
          return floor limit additional spend.
        </p>
      )}
      <div className="opt-compared">
        {[
          ['Current plan', current],
          ['Recommended plan', proposed],
        ].map(([heading, measure]) => (
          <article key={heading} className="opt-estimates">
            <h3>{heading}</h3>
            <dl>
              <div>
                <dt>Modeled {target.result.toLowerCase()}</dt>
                <dd>{unit(measure.central)}</dd>
              </div>
              {measure.cautious !== measure.central && (
                <div>
                  <dt>Cautious scenario</dt>
                  <dd>{unit(measure.cautious)}</dd>
                </div>
              )}
              <div>
                <dt>Spend covered by the model</dt>
                <dd>{money(measure.modeled)}</dd>
              </div>
              {measure.unknown > 0 && (
                <div>
                  <dt>Spend without a forecast</dt>
                  <dd>{money(measure.unknown)}</dd>
                </div>
              )}
              {target.field === 'revenue' && (
                <div>
                  <dt>Modeled ROAS</dt>
                  <dd>
                    {measure.efficiency == null
                      ? 'Unavailable'
                      : numberFormat.format(measure.efficiency) + '×'}
                  </dd>
                </div>
              )}
            </dl>
          </article>
        ))}
      </div>
      {objective === 'roas' && (
        <p className="opt-note">
          Additional spend must clear the {numberFormat.format(floor)}× marginal ROAS floor. Minimum
          and locked allocations can make the portfolio’s blended return lower.
        </p>
      )}
      {current.unknown > 0 || proposed.unknown > 0 ? (
        <p className="opt-note">
          Outcome estimates cover modeled channels only. Compare the modeled spend shown with each
          plan before interpreting the projected difference.
        </p>
      ) : (
        <p className="opt-note">
          Both scenarios apply the same response curve to each channel. Estimates depend on the
          report and assumptions you enter.
        </p>
      )}
      {modeledChange != null && (
        <p className="opt-change">
          Change in modeled {target.result.toLowerCase()}{' '}
          <strong>
            {modeledChange > 0 ? '+' : ''}
            {unit(modeledChange)}
          </strong>
        </p>
      )}
      <div className="opt-allocation">
        <h3>Channel allocations</h3>
        <ul>
          {result.recommendations.map((row) => (
            <li key={row.name}>
              <div className="opt-between">
                <strong>{row.name}</strong>
                <span className={row.units > row.current ? 'opt-increase' : 'opt-note'}>
                  {signed(row.units - row.current)}
                </span>
              </div>
              <div className="opt-bar" aria-hidden="true">
                <span style={{ width: percent(row.units) + '%' }} />
              </div>
              <p>
                {money(row.current)} current · {money(row.units)} recommended
              </p>
              <small>
                {row.decision}
                {row.model &&
                  ` · ${row.model.basis} · ${Math.round(row.model.weight * 100)}% ranking weight`}
                {row.proposedExpected != null &&
                  ` · ${unit(row.proposedExpected)} modeled ${target.result.toLowerCase()}`}
              </small>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export default function BudgetOptimizer() {
  const source = useQuery().get('source')
  const consumed = useRef(false)
  const nextId = useRef(1)
  const importVersion = useRef(0)
  const [channels, setChannels] = useState([{ id: 0, name: '' }])
  const [settings, setSettings] = useState(defaultOptions)
  const [fixedCurrency, setFixedCurrency] = useState(null)
  const [reportLabel, setReportLabel] = useState('')
  const [importError, setImportError] = useState('')
  const [text, setText] = useState('')
  const [byRow, setByRow] = useState(false)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  const target = objectives[settings.objective]
  const clean = () => {
    setError('')
    setResult(null)
  }
  function cancelImport() {
    importVersion.current += 1
    setReading(false)
    setImportError('')
  }
  function populate(rows, options, label, currency = null) {
    clean()
    setChannels(rows.map((row) => ({ ...row, id: nextId.current++ })))
    setSettings(options)
    setReportLabel(label)
    setFixedCurrency(currency)
  }
  function importText(csv, label, currency, split = byRow) {
    const imported = fromPerformanceCsv(csv, settings.currency, currency, split)
    const named = String(label || 'Performance report').slice(0, 120)
    populate(
      imported.channels,
      {
        ...settings,
        currency: imported.currency,
        budget: imported.budget,
        exploration: '0',
      },
      `${named} · ${imported.channels.length} channel(s) · ${imported.currency}. ${imported.notes.join(' ')} Current allocations use rounded observed spend.`,
      imported.currency,
    )
    setText('')
    setImportError('')
  }

  useEffect(() => {
    if (source !== 'report' || consumed.current) return
    consumed.current = true
    try {
      const report = takeReport()
      if (!report)
        throw new Error('This report is no longer available. Paste or upload a performance CSV.')
      importText(report.csv, report.label, report.currency, report.byRow)
    } catch (failure) {
      setImportError(failure.message)
    }
  }, [source])

  async function fromFile(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const version = ++importVersion.current
    setImportError('')
    setReading(true)
    try {
      if (file.size > maxReportBytes) throw new Error('Use a performance CSV up to 2 MB.')
      const bytes = new Uint8Array(await file.arrayBuffer())
      if (version !== importVersion.current) return
      const encoding =
        bytes[0] === 255 && bytes[1] === 254
          ? 'utf-16le'
          : bytes[0] === 254 && bytes[1] === 255
            ? 'utf-16be'
            : 'utf-8'
      importText(new TextDecoder(encoding, { fatal: true }).decode(bytes), file.name)
    } catch (failure) {
      if (version === importVersion.current) setImportError(failure.message)
    } finally {
      if (version === importVersion.current) setReading(false)
    }
  }
  function change(key) {
    return (value) => {
      clean()
      setSettings((prior) => ({ ...prior, [key]: value }))
    }
  }
  function updateChannel(id, changes) {
    clean()
    setChannels((rows) => rows.map((row) => (row.id === id ? { ...row, ...changes } : row)))
  }
  function submit(event) {
    event.preventDefault()
    clean()
    try {
      setResult(optimizeBudget(channels, settings))
    } catch (failure) {
      setError(failure.message)
    }
  }

  return (
    <div className="opt-tool">
      <section className="panel opt-import" aria-labelledby="opt-data">
        <div className="opt-between">
          <div>
            <h2 id="opt-data">Enter a plan or use a report</h2>
            <p className="opt-note">
              Use one currency, date range and conversion definition across channels. Edits and
              calculations stay in this browser.
            </p>
            <a className="external" href="/guides/budget-allocation/">
              How to interpret a recommendation
            </a>
          </div>
          <div className="actions">
            <button
              className="outline"
              type="button"
              onClick={() => {
                cancelImport()
                setText('')
                populate(
                  example.channels,
                  example.options,
                  'Example scenario · simulated performance',
                )
              }}
            >
              Load example
            </button>
            <button
              className="outline"
              type="button"
              onClick={() => {
                cancelImport()
                setText('')
                setByRow(false)
                populate([{ name: '' }], defaultOptions, '')
              }}
            >
              Reset optimizer
            </button>
          </div>
        </div>
        <details className="opt-importer">
          <summary>Import performance CSV</summary>
          <p className="opt-note">
            Include Spend, Channel and the outcomes you want to model. The import replaces the
            channel table and uses observed spend as the starting budget. Choose the currency below
            first if the CSV uses no currency code.
          </p>
          <a className="external" href="/tools/accounts/">
            Import from an ad account
          </a>
          <label className="opt-check">
            <input
              type="checkbox"
              checked={byRow}
              disabled={reading}
              onChange={(e) => setByRow(e.target.checked)}
            />
            Allocate separately to each CSV row (up to 32). Use one complete period per campaign.
          </label>
          <label className="outline opt-upload">
            <Upload size={15} aria-hidden="true" /> Upload performance CSV
            <input
              type="file"
              accept=".csv,.tsv,text/csv,text/tab-separated-values"
              onChange={fromFile}
            />
          </label>
          <label className="opt-field">
            <span>Paste performance CSV</span>
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Channel,Spend,Clicks,Conversions,Revenue,Currency"
              spellCheck={false}
            />
          </label>
          <button
            className="outline"
            type="button"
            disabled={reading || !text.trim()}
            onClick={() => {
              try {
                importText(text, 'Pasted report')
              } catch (failure) {
                setImportError(failure.message)
              }
            }}
          >
            Use pasted CSV
          </button>
        </details>
        {reading && <p role="status">Reading performance CSV…</p>}
        {importError && <p role="alert">{importError}</p>}
        {reportLabel && (
          <p className="opt-note opt-imported" role="status">
            {reportLabel}
          </p>
        )}
      </section>
      <form className="panel opt-settings" onSubmit={submit}>
        <h2>Set the allocation goal</h2>
        <div className="opt-settings-grid">
          <Field
            label="Total budget"
            value={settings.budget}
            change={change('budget')}
            placeholder="e.g. 12000"
          />
          <label className="opt-field">
            <span>Currency</span>
            <select
              value={settings.currency}
              disabled={!!fixedCurrency}
              onChange={(event) => change('currency')(event.target.value)}
            >
              {currencies.map((code) => (
                <option value={code} key={code}>
                  {code}
                </option>
              ))}
            </select>
            {fixedCurrency && <small>Reset to start in another currency.</small>}
          </label>
          <label className="opt-field">
            <span>Objective</span>
            <select
              value={settings.objective}
              onChange={(event) => change('objective')(event.target.value)}
            >
              {Object.entries(objectives).map(([key, goal]) => (
                <option value={key} key={key}>
                  {goal.label}
                </option>
              ))}
            </select>
          </label>
          <Field
            label="Maximum spend shift (%)"
            mode="numeric"
            value={settings.shift}
            change={change('shift')}
          />
          {settings.objective === 'roas' && (
            <Field
              label="Marginal ROAS floor"
              value={settings.roasFloor}
              change={change('roasFloor')}
              placeholder="2"
            />
          )}
        </div>
        <details className="opt-assumptions">
          <summary>Response curve and evidence settings</summary>
          <div className="opt-settings-grid">
            <Field
              label="Diminishing returns (%)"
              value={settings.taper}
              change={change('taper')}
            />
            <Field
              label="New-channel test cap"
              value={settings.exploration}
              change={change('exploration')}
            />
          </div>
          <label className="opt-check">
            <input
              type="checkbox"
              checked={settings.conservative}
              onChange={(event) => change('conservative')(event.target.checked)}
            />
            Downweight thin evidence and assumptions
          </label>
          <p className="opt-note">
            Spend up to the observed spend uses the measured rate. The next band up to twice that
            spend gets the selected reduction, and spend beyond it receives the reduction again. An
            assumption uses observed spend, current allocation, or the test cap as its reference, in
            that order.
          </p>
          <p className="opt-note">
            When downweighting is on, assumptions receive a 60% ranking weight. An observed rate
            starts at 50% and earns a full weight at {target.sample.toLocaleString('en-US')}{' '}
            recorded {target.field === 'revenue' ? 'conversions' : target.result.toLowerCase()}.
            Cautious totals multiply modeled outcomes by those weights. They are scenario estimates.
          </p>
        </details>
        <div className="opt-between opt-channel-heading">
          <div>
            <h3>Channels and constraints</h3>
            <p className="opt-note">
              Missing or zero outcome data holds a channel at its current allocation. Enter a clear
              assumption to model a test.
            </p>
          </div>
          <button
            className="outline"
            type="button"
            disabled={channels.length >= maxChannels}
            onClick={() => {
              clean()
              const id = nextId.current++
              setChannels((rows) => [...rows, { id, name: '' }])
            }}
          >
            <Plus size={16} aria-hidden="true" /> Add channel
          </button>
        </div>
        <div className="opt-channels">
          {channels.map((entry, index) => (
            <Channel
              key={entry.id}
              entry={entry}
              index={index}
              target={target}
              objective={settings.objective}
              update={(changes) => updateChannel(entry.id, changes)}
              remove={() => {
                clean()
                setChannels((rows) => rows.filter((row) => row.id !== entry.id))
              }}
            />
          ))}
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="actions opt-submit">
          <button type="submit" className="primary" disabled={reading}>
            Optimize budget
          </button>
        </div>
      </form>
      {result && <Plan result={result} />}
    </div>
  )
}
