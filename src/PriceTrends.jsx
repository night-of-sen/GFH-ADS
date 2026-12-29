import React, { lazy, Suspense, useRef, useState } from 'react'
import { ArrowRight, Calculator, CalendarRange, History } from 'lucide-react'
import { useQuery } from './useCampaigns'
import { Csv } from './ToolFields'
import { External } from './ui'
import { benchmarkPath } from './auditBenchmark.js'
import { metrics, usd, comparableSeries } from './benchmarks.js'
import BenchmarkCredit from './BenchmarkCredit'
import { trends, trendPath, trendRequest, trendSummary, editionRows } from './trends.js'

const FeedHistory = lazy(() =>
  import('./FeedHistory.jsx').catch(() => ({
    default: () => (
      <p role="alert">
        The price history could not load. Check your connection and{' '}
        <a className="external" href={location.href}>
          reload this page
        </a>
        .
      </p>
    ),
  })),
)

function replaceUrl(path) {
  if (location.hash.startsWith('#/')) history.replaceState(null, '', '#' + path)
  else history.replaceState(null, '', path)
}

function Chart({ trend, summary }) {
  const max = Math.max(...trend.points.map((p) => p.value))
  const { current, prior, delta } = summary
  return (
    <section className="panel wk-pane trend-chart" aria-label="Historical pricing">
      <div className="wk-row">
        <span className="rate-kicker">
          {current.study.market} · {current.study.stat} {trend.metric.toUpperCase()}
        </span>
        <Csv filename={trend.series + '-' + trend.metric + '.csv'} rows={editionRows(trend)}>
          Export trend
        </Csv>
      </div>
      <div aria-live="polite">
        <h2>{trend.industry}</h2>
        <div className="trend-value">
          <strong>{usd.format(current.value)}</strong>
          <span>
            {delta} vs {prior.study.year}
          </span>
        </div>
        <p className="wk-note">
          {trend.label} · {current.study.year} edition
        </p>
      </div>
      <figure aria-label="Prices by report edition">
        {trend.points.map(({ study, value }) => (
          <div className="trend-bar" key={study.id}>
            <strong>{study.year}</strong>
            <div aria-hidden="true">
              <span style={{ width: (value * 100) / max + '%' }} />
            </div>
            <b>{usd.format(value)}</b>
          </div>
        ))}
        <figcaption className="wk-note">
          Bars start at zero. Years refer to report editions.
        </figcaption>
      </figure>
      <p className="wk-note">
        {trend.series === 'search'
          ? 'The search reports combine Google and Microsoft Ads. Results reflect different advertiser samples each year.'
          : 'The Meta reports overlap from April to June 2025. Their changes are comparisons between editions, not independent calendar years.'}
      </p>
    </section>
  )
}

function Impact({ summary, quantity, edit }) {
  const { amount, previous, impact, unit, current, prior } = summary
  return (
    <section className="panel wk-inputs wk-pane trend-impact">
      <h2>
        <Calculator size={19} /> Budget impact
      </h2>
      <label>
        Target {unit}
        <input
          type="number"
          step="1"
          min="1"
          max="1000000000000"
          value={quantity}
          onChange={(e) => edit(e.target.value)}
        />
      </label>
      <div role="status">
        {amount === null ? (
          <p>Enter 1 to 1 trillion whole {unit}.</p>
        ) : (
          <>
            <dl>
              {[
                [prior, previous],
                [current, amount],
              ].map(([point, value]) => (
                <div key={point.study.id}>
                  <dt>{point.study.year} estimate</dt>
                  <dd>{usd.format(value)}</dd>
                </div>
              ))}
            </dl>
            <div className="trend-difference">
              {impact === 0
                ? 'No budget change'
                : usd.format(Math.abs(impact) / 100) + (impact > 0 ? ' more' : ' less')}
            </div>
            <p>
              For the same {Number(quantity).toLocaleString('en-US')} {unit} at the two published
              rates.
            </p>
          </>
        )}
      </div>
      <p>
        Use this as a planning scenario. Actual costs depend on your audience, bids and conversion
        tracking.
      </p>
    </section>
  )
}

function IndustryList({ options, trend, from, choose }) {
  const [order, setOrder] = useState('industry')
  const rows = options
    .map((option) => ({ option, ...trendSummary(option, from, 1) }))
    .sort((a, b) =>
      order === 'industry'
        ? a.option.industry.localeCompare(b.option.industry, 'en')
        : order === 'highest'
          ? b.change - a.change
          : a.change - b.change,
    )
  return (
    <section className="panel wk-pane trend-list">
      <div className="wk-row">
        <h2>{trend.metric.toUpperCase()} by industry</h2>
        <div className="wk-inputs">
          <select
            aria-label="Sort industries"
            value={order}
            onChange={(e) => setOrder(e.target.value)}
          >
            <option value="industry">Industry A–Z</option>
            <option value="highest">Largest increase first</option>
            <option value="lowest">Largest decline first</option>
          </select>
        </div>
      </div>
      <p className="wk-note">
        Select an industry to see its budget impact. Only industries with prices in every edition
        are shown.
      </p>
      <div className="wk-scroll" tabIndex={0} role="region" aria-label="Industry changes">
        <table>
          <thead>
            <tr>
              <th>Industry</th>
              <th>{from}</th>
              <th>{trend.points.at(-1).study.year}</th>
              <th>Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ option, prior, current, delta }) => (
              <tr key={option.industry} className={option === trend ? 'trend-active' : ''}>
                <th scope="row">
                  <button
                    type="button"
                    aria-pressed={option === trend}
                    onClick={() => choose(option)}
                  >
                    {option.industry}
                  </button>
                </th>
                <td>{usd.format(prior.value)}</td>
                <td>{usd.format(current.value)}</td>
                <td>{delta}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function Editions({ query }) {
  const [{ trend, from, invalid }, set] = useState(() => trendRequest(query))
  const [quantity, edit] = useState(trend.metric === 'cpc' ? '1000' : '100')
  const top = useRef(null)
  const available = trends.filter((t) => t.series === trend.series)
  const options = available.filter((t) => t.metric === trend.metric)
  const summary = trendSummary(trend, from, quantity)
  function change(next, year = from) {
    const baseline = next.points.slice(0, -1).some((p) => p.study.year === year)
      ? year
      : next.points.at(-2).study.year
    if (next.metric !== trend.metric) edit(next.metric === 'cpc' ? '1000' : '100')
    set({ trend: next, from: baseline, invalid: false })
    replaceUrl(trendPath(next, baseline))
  }
  function switchSeries(series, metric) {
    const choices = trends.filter((t) => t.series === series)
    const units = choices.filter((t) => t.metric === metric)
    const list = units.length ? units : choices
    change(list.find((t) => t.industry === trend.industry) || list[0])
  }
  return (
    <>
      {invalid && (
        <p role="alert">
          This combination is unavailable. The filters show the fallback selection.
        </p>
      )}
      <section
        className="panel wk-inputs trend-controls"
        aria-label="Trend filters"
        ref={top}
        tabIndex={-1}
      >
        <label>
          Channel and objective
          <select value={trend.series} onChange={(e) => switchSeries(e.target.value, trend.metric)}>
            {Object.entries(comparableSeries)
              .filter(([id]) => trends.some((t) => t.series === id))
              .map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
          </select>
        </label>
        <label>
          Industry
          <select
            value={trend.industry}
            onChange={(e) => change(options.find((t) => t.industry === e.target.value))}
          >
            {options.map((t) => (
              <option key={t.industry}>{t.industry}</option>
            ))}
          </select>
        </label>
        <label>
          Pricing unit
          <select value={trend.metric} onChange={(e) => switchSeries(trend.series, e.target.value)}>
            {[...new Set(available.map((t) => t.metric))].map((m) => (
              <option value={m} key={m}>
                {metrics[m].name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Compare against
          <select value={from} onChange={(e) => change(trend, Number(e.target.value))}>
            {trend.points.slice(0, -1).map((p) => (
              <option key={p.study.id}>{p.study.year}</option>
            ))}
          </select>
        </label>
      </section>
      <div className="trend-split">
        <Chart trend={trend} summary={summary} />
        <Impact summary={summary} quantity={quantity} edit={edit} />
      </div>
      <section className="panel wk-pane trend-sources">
        <div className="wk-row">
          <h2>Report periods &amp; sources</h2>
          <a className="external" href={benchmarkPath(summary.current.study.id, trend.industry)}>
            View full benchmark <ArrowRight size={15} />
          </a>
        </div>
        <div>
          {trend.points.map(({ study: s }) => (
            <article key={s.id}>
              <strong>{s.year} edition</strong>
              <p className="wk-note">{s.period}</p>
              <External href={s.url}>{s.publisher}</External>
              <p className="wk-note">{s.sample}</p>
            </article>
          ))}
        </div>
        <BenchmarkCredit study={summary.current.study} />
      </section>
      <IndustryList
        options={options}
        trend={trend}
        from={from}
        choose={(t) => {
          change(t)
          top.current.focus({ preventScroll: true })
          top.current.scrollIntoView({ block: 'start' })
        }}
      />
    </>
  )
}

function Trends({ query }) {
  const [mode, toggle] = useState({
    updates: query.get('view') === 'updates' || query.has('rate'),
    params: query,
  })
  const { updates, params } = mode
  function view(next) {
    if (next === updates) return
    toggle({ updates: next, params: new URLSearchParams() })
    replaceUrl(next ? '/tools/trends/?view=updates' : '/tools/trends/')
  }
  return (
    <div className="bench-page trends">
      <div className="wk-row">
        <div className="rate-types" role="group" aria-label="History type">
          <button aria-pressed={!updates} onClick={() => view(false)}>
            <CalendarRange size={16} /> Industry reports
          </button>
          <button aria-pressed={updates} onClick={() => view(true)}>
            <History size={16} /> Source updates
          </button>
        </div>
        <a className="external" href="/tools/rates/">
          Browse all rates <ArrowRight size={15} />
        </a>
      </div>
      {updates ? (
        <Suspense fallback={<p role="status">Loading price history…</p>}>
          <FeedHistory query={params} replaceUrl={replaceUrl} />
        </Suspense>
      ) : (
        <Editions query={params} />
      )}
    </div>
  )
}

export default function PriceTrends() {
  const query = useQuery()
  return <Trends key={query.toString()} query={query} />
}
