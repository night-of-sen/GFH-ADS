import React, { useRef, useState } from 'react'
import { ArrowRight, ArrowDown, ArrowUp, ArrowUpDown, ChartColumn, Calculator } from 'lucide-react'
import { External, Mark } from './ui'
import BenchmarkCredit from './BenchmarkCredit'
import { byId } from './catalog'
import { trendFor, trendPath } from './trends.js'
import { useQuery } from './useCampaigns'
import { Csv } from './ToolFields'
import { benchmarkPath } from './auditBenchmark.js'
import {
  studies,
  networks,
  metrics,
  columns,
  metricTitle,
  costs,
  displayMetric,
  usd,
  difference,
  priorEdition,
  selection,
  estimate,
  sortedRows,
  benchmarkRows,
  searchIndustries,
} from './benchmarks.js'

const volume = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 })
const allRows = benchmarkRows()
const linkTo = (tool, study, row) =>
  benchmarkPath(study.id, row.industry).replace('/tools/benchmarks/', '/tools/' + tool + '/')

function Estimator({ study, row, channel }) {
  const keys = costs(row)
  const [requested, setRequested] = useState('')
  const key = keys.includes(requested) ? requested : keys[0]
  const [mode, setMode] = useState('budget')
  const [inputs, setInputs] = useState({ budget: '1000', target: '100' })
  const byTarget = mode === 'target'
  const amount = estimate(row, key, inputs[mode], byTarget)
  const unit = metrics[key].unit
  return (
    <section className="panel wk-pane wk-inputs bench-estimate">
      <h2>
        <Calculator size={20} /> Budget calculator
      </h2>
      <div className="bench-math">
        <label>
          Calculate
          <select value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="budget">Results for a budget</option>
            <option value="target">Budget for a target</option>
          </select>
        </label>
        <label>
          Reference cost
          <select value={key} onChange={(e) => setRequested(e.target.value)}>
            {keys.map((k) => (
              <option key={k} value={k}>
                {metricTitle(k)} · {displayMetric(k, row[k])}
              </option>
            ))}
          </select>
        </label>
        <label>
          {byTarget ? 'Target ' + unit : 'Budget (USD)'}
          <input
            type="number"
            step={byTarget ? 1 : 'any'}
            min={byTarget ? 1 : 0}
            max="1000000000000"
            value={inputs[mode]}
            onChange={(e) => setInputs({ ...inputs, [mode]: e.target.value })}
          />
        </label>
        <div className="bench-result" role="status">
          {amount == null ? (
            <span>Enter a positive {byTarget ? 'whole number' : 'budget'} up to one trillion.</span>
          ) : (
            <>
              <span>{byTarget ? 'Estimated spend' : 'Estimated ' + unit}</span>
              <strong>
                {byTarget
                  ? amount < 0.01
                    ? '< $0.01'
                    : usd.format(amount)
                  : amount < 0.1
                    ? '< 0.1'
                    : volume.format(amount)}
              </strong>
            </>
          )}
        </div>
      </div>
      <p className="wk-note">
        Uses only the selected cost. {key === 'cpm' ? 'CPM covers 1,000 impressions. ' : ''}Actual
        auction prices and delivery vary.
      </p>
      <div className="actions">
        {row.cpc != null && (
          <a className="primary" href={linkTo('forecast', study, row) + '&channel=' + channel}>
            Use CPC in forecast <ArrowRight size={16} />
          </a>
        )}
        <a className="outline" href={linkTo('performance', study, row)}>
          Compare my results
        </a>
      </div>
    </section>
  )
}

function Summary({ study, row }) {
  const earlier = priorEdition(study, row.industry)
  const trend = trendFor({ series: study.series, industry: row.industry })
  const keys = columns(study)
  return (
    <section className="panel wk-pane bench-metrics">
      <div className="wk-row">
        <h2>{row.industry}</h2>
        <span className="wk-note">{study.stat} · USD</span>
      </div>
      <dl className="bench-figures" aria-live="polite">
        {keys.map((key) => {
          const delta = difference(key, row[key], earlier?.row[key])
          return (
            <div key={key}>
              <dt>
                <strong>{metricTitle(key)}</strong> <span>· </span>
                {metrics[key].name}
              </dt>
              <dd>{displayMetric(key, row[key])}</dd>
              {delta && (
                <dd className="bench-delta">
                  {delta} vs {earlier.year}
                </dd>
              )}
            </div>
          )
        })}
      </dl>
      {trend && (
        <a className="external" href={trendPath(trend)}>
          See cost trend and budget impact <ArrowRight size={15} />
        </a>
      )}
      <p className="wk-note">
        {study.notes}
        {earlier ? ' Rate changes use percentage points (pp).' : ''}
      </p>
    </section>
  )
}

function IndustrySearch({ select }) {
  const [term, setTerm] = useState('')
  const results = searchIndustries(term)
  const credits = new Map()
  for (const { study } of results) if (study.credit) credits.set(study.credit[0], study)
  const panel = useRef(null)
  return (
    <details className="panel bench-lookup" ref={panel}>
      <summary>Find an industry across all {studies.length} datasets</summary>
      <div className="wk-inputs">
        <label>
          Industry keyword
          <input
            type="search"
            value={term}
            placeholder="Try beauty, legal or electronics"
            onChange={(e) => setTerm(e.target.value)}
          />
        </label>
        <p className="wk-note" role="status">
          {term.trim()
            ? results.length
              ? results.length +
                ' matching records. Select a result to see the sample and calculate a budget.'
              : 'No matching industry. Try a shorter keyword.'
            : 'Look up costs across reports. Category names, objectives, markets and samples may differ.'}
        </p>
        {!!results.length && (
          <div className="bench-matches">
            {results.map(({ study, row }) => (
              <button
                key={study.id + row.industry}
                className="wk-row"
                onClick={() => {
                  panel.current.open = false
                  select(study, row)
                }}
              >
                <span>
                  <strong>{row.industry}</strong> · {study.label}
                  <small>
                    {study.market} · {study.period} · {study.stat} · {study.publisher}
                  </small>
                </span>
                <strong>
                  {costs(row)
                    .map((k) => metricTitle(k) + ' ' + displayMetric(k, row[k]))
                    .join(' · ')}{' '}
                  <ArrowRight size={15} />
                </strong>
              </button>
            ))}
          </div>
        )}
        {[...credits.values()].map((study) => (
          <BenchmarkCredit key={study.id} study={study} />
        ))}
      </div>
    </details>
  )
}

function IndustryTable({ study, row, select }) {
  const [sort, setSort] = useState('industry')
  const [ascending, setAscending] = useState(true)
  const keys = columns(study)
  const max = Object.fromEntries(
    keys.map((key) => [key, Math.max(...study.rows.map((r) => r[key] || 0))]),
  )
  const rows = sortedRows(study.rows, sort, ascending)
  const direction = ascending ? 'ascending' : 'descending'
  return (
    <section className="panel wk-pane">
      <div className="wk-row">
        <h2>
          <ChartColumn size={21} /> Compare industries
        </h2>
        <div className="actions">
          <Csv filename={study.id + '.csv'} rows={benchmarkRows([study])}>
            Report CSV
          </Csv>
          <Csv filename="gfh-ad-benchmarks.csv" rows={allRows}>
            All data CSV
          </Csv>
        </div>
      </div>
      <p className="wk-note">
        {study.label} · Select a column to sort or an industry to update the calculator. Bars
        compare values within each column. A dash means the figure is unavailable.
      </p>
      <div
        className="wk-scroll bench-table"
        tabIndex="0"
        role="region"
        aria-label="Scrollable industry metrics"
      >
        <table aria-label={study.label + ' by industry'}>
          <thead>
            <tr>
              {['industry', ...keys].map((key) => {
                const Icon = sort !== key ? ArrowUpDown : ascending ? ArrowUp : ArrowDown
                return (
                  <th scope="col" key={key} aria-sort={sort === key ? direction : undefined}>
                    <button
                      title={metrics[key]?.name}
                      onClick={() => {
                        setSort(key)
                        setAscending(sort !== key || !ascending)
                      }}
                    >
                      {key === 'industry' ? 'Industry' : metricTitle(key)} <Icon size={14} />
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.industry} className={r === row ? 'bench-selected' : ''}>
                <th scope="row">
                  <button onClick={() => select(r)} aria-current={r === row ? true : undefined}>
                    {r.industry}
                  </button>
                </th>
                {keys.map((key) => (
                  <td key={key}>
                    {r[key] != null && <span style={{ width: (r[key] / max[key]) * 100 + '%' }} />}
                    {displayMetric(key, r[key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function Sources({ study }) {
  return (
    <section className="panel wk-pane bench-sources">
      <h2>Sources and definitions</h2>
      <p>
        {study.publisher} · {study.label} · {study.market} · {study.period} · {study.sample}
      </p>
      <div className="actions">
        <External href={study.url}>Publisher report</External>
        {study.snapshot && <External href={study.snapshot}>Archived report</External>}
        <External href={study.table}>Public data table</External>
        {study.check && <External href={study.check}>Additional table</External>}
        {study.method && <External href={study.method}>Sample notes</External>}
      </div>
      <p className="wk-note">
        Figures come from public compilations.{' '}
        {study.snapshot
          ? 'We checked the industry values against an archived publisher report. '
          : ''}
        Each metric is reported separately. Dividing CPC by conversion rate may give a different
        result from the published cost per lead. A lead can be an enquiry, and a purchase requires a
        sale.
      </p>
      <BenchmarkCredit study={study} />
      <details>
        <summary>How to read the metrics</summary>
        <p>
          CPC measures spend per click. CPM measures spend per 1,000 impressions. CPL is spend per
          lead. The ecommerce reports use CPA for spend per acquisition, measured here as a
          purchase.
        </p>
        <p>
          CTR is the percentage of impressions that receive a click. CVR measures the share of
          eligible interactions or visits that convert. Check the underlying definition before
          comparing platforms.
        </p>
        <p>
          ROAS is attributed sales divided by ad spend. ACoS expresses ad spend as a percentage of
          attributed sales. Neither metric accounts for your profit margin.
        </p>
        <p>
          Overall results use each publisher’s sample. Avoid averaging category values or adding
          totals from different editions. Compare only campaigns with similar locations, audiences,
          objectives and attribution windows.
        </p>
      </details>
      <p className="wk-note">
        Missing a market or industry?{' '}
        <a className="external" href="/tools/performance/">
          Calculate costs from your own CSV <ArrowRight size={15} />
        </a>
      </p>
    </section>
  )
}

function Explorer({ query }) {
  const initial = selection(query)
  const [study, setStudy] = useState(initial.study || studies[0])
  const [row, setRow] = useState(initial.row || study.rows[0])
  const [invalid, setInvalid] = useState(
    (query.has('study') && !initial.study) || (query.has('industry') && !initial.row),
  )
  const filters = useRef(null)
  const channel = study.platforms.includes(query.get('channel'))
    ? query.get('channel')
    : study.platforms[0]
  function update(next, choice) {
    const selected = choice || next.rows.find((r) => r.industry === row.industry) || next.rows[0]
    setInvalid(false)
    setStudy(next)
    setRow(selected)
    const url =
      benchmarkPath(next.id, selected.industry) +
      (query.has('channel') && next.platforms.includes(query.get('channel'))
        ? '&channel=' + query.get('channel')
        : '')
    if (location.pathname.startsWith('/tools/benchmarks/')) history.replaceState(null, '', url)
    else if (location.hash.startsWith('#/')) history.replaceState(null, '', '#' + url)
  }
  function jumpTo(next, choice) {
    update(next, choice)
    filters.current.focus({ preventScroll: true })
    filters.current.scrollIntoView({ block: 'start' })
  }
  return (
    <div className="bench-page">
      <a className="external" href="/tools/rates/">
        Browse country rates, app installs and affiliate commissions <ArrowRight size={15} />
      </a>
      {invalid && (
        <p role="alert">
          That selection is unavailable. The default values shown below may differ from your
          request.
        </p>
      )}
      <section
        className="panel wk-pane wk-inputs bench-pickers"
        aria-label="Benchmark filters"
        ref={filters}
        tabIndex={-1}
      >
        <div className="bench-filters">
          <label>
            Channel
            <select
              value={study.network}
              onChange={(e) => update(studies.find((s) => s.network === e.target.value))}
            >
              {networks.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <label>
            Report
            <select
              value={study.id}
              onChange={(e) => update(studies.find((s) => s.id === e.target.value))}
            >
              {studies
                .filter((s) => s.network === study.network)
                .map((s) => (
                  <option value={s.id} key={s.id}>
                    {s.label}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Industry
            <select
              value={row.industry}
              onChange={(e) =>
                update(
                  study,
                  study.rows.find((r) => r.industry === e.target.value),
                )
              }
            >
              {study.rows.map((r) => (
                <option key={r.industry}>{r.industry}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="wk-row">
          <div className="bench-meta">
            {study.platforms.map((id) => (
              <Mark item={byId.get(id)} key={id} />
            ))}
            <strong>{study.market}</strong> · {study.period} · {study.sample}
          </div>
          <External href={study.snapshot || study.table}>{study.publisher}</External>
        </div>
      </section>
      <div className="bench-top">
        <Summary study={study} row={row} />
        <Estimator study={study} row={row} channel={channel} />
      </div>
      <IndustrySearch select={jumpTo} />
      <IndustryTable key={study.id} study={study} row={row} select={(r) => jumpTo(study, r)} />
      <Sources study={study} />
    </div>
  )
}

export default function BenchmarkExplorer() {
  const query = useQuery()
  return <Explorer query={query} key={query.toString()} />
}
