import React, { useState } from 'react'
import { byId, catalog, isAffiliate, isPublisher } from './catalog'
import { useQuery } from './useCampaigns'
import { forecast, compareRates, currencies, decimals } from './metrics'
import { buildLinks } from './links'
import { Csv, ChannelSelect } from './ToolFields'
import { forecastReference, usd } from './benchmarks.js'
import { benchmarkPath } from './auditBenchmark.js'

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const n = (v) => (v == null ? '—' : number.format(v))
const scenarios = ['Lower conversion', 'Your estimate', 'Higher conversion']
const settings = {
  sales: {
    label: 'Store sales',
    goal: 'Sales',
    value: 'Net sales per order',
    action: 'Orders',
    success: '',
    rate: '2.5',
    price: '100',
  },
  leads: {
    label: 'Lead generation',
    goal: 'Lead generation',
    value: 'Net sales per customer',
    action: 'Leads',
    success: 'Lead-to-customer rate (%)',
    rate: '5',
    price: '600',
  },
  affiliate: {
    label: 'Affiliate earnings',
    goal: 'Affiliate sales',
    value: 'Commission per approved sale',
    action: 'Referred sales',
    success: 'Commission approval rate (%)',
    rate: '3',
    price: '50',
  },
}
const example = (mode) => ({
  mode,
  currency: 'USD',
  budget: '50',
  days: '14',
  cpc: '1.20',
  rate: settings[mode].rate,
  value: settings[mode].price,
  margin: '50',
  success: mode === 'leads' ? '15' : '80',
})

function Numbers({ labels, fields, set }) {
  return (
    <div className="wk-numbers">
      {Object.entries(labels).map(([key, label]) => (
        <label key={key}>
          {label}
          <input
            type="number"
            min="0"
            step={['days', 'a', 'x', 'b', 'y'].includes(key) ? '1' : 'any'}
            value={fields[key]}
            onChange={(e) => set({ ...fields, [key]: e.target.value })}
          />
        </label>
      ))}
    </div>
  )
}

export function Forecast({ plan }) {
  const query = useQuery()
  const item = byId.get(query.get('channel'))
  const current = item && !isPublisher(item) ? item : catalog[0]
  const reference = forecastReference(query, item?.id)
  return (
    <Model
      plan={plan}
      initial={current}
      key={current.id + query.toString()}
      reference={reference}
    />
  )
}

function Model({ initial, plan, reference }) {
  const [item, choose] = useState(initial)
  const [fields, set] = useState(() => {
    if (reference)
      return {
        ...example(reference.study.goal === 'leads' ? 'leads' : 'sales'),
        cpc: String(reference.row.cpc),
      }
    return example(isAffiliate(initial) ? 'affiliate' : 'sales')
  })
  const { currency, mode, budget, days } = fields
  const earned = mode === 'affiliate'
  const current = settings[mode]
  function switchMode(mode) {
    const affiliate = mode === 'affiliate'
    if (affiliate !== isAffiliate(item)) choose(byId.get(affiliate ? 'awin' : 'google'))
    set({ ...example(mode), currency, budget, days, cpc: fields.cpc })
  }
  const result = forecast(fields)
  const digits = decimals(currency)
  const cash = (v) =>
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      currencyDisplay: 'code',
      maximumFractionDigits: Math.abs(v) < 1 && v !== 0 ? 6 : Math.max(2, digits),
      minimumFractionDigits: digits,
    }).format(v)
  const base = result?.scenarios[1]
  const modelLabels = {
    budget: 'Daily budget',
    days: 'Duration (days)',
    cpc: 'Cost per click',
    rate: 'Click conversion rate (%)',
    value: current.value,
    ...(current.success ? { success: current.success } : {}),
    ...(!earned ? { margin: 'Margin before ads (%)' } : {}),
  }
  return (
    <div className="wk-twin">
      <section className="panel wk-pane wk-inputs">
        <h2>Budget assumptions</h2>
        {reference ? (
          <p className="wk-note">
            Starting CPC from{' '}
            <a
              className="external"
              href={
                benchmarkPath(reference.study.id, reference.row.industry) + '&channel=' + initial.id
              }
            >
              {reference.study.label} · {reference.row.industry}
            </a>{' '}
            was {usd.format(reference.row.cpc)} USD. All other numbers started as examples. Replace
            them with your own estimates. Currency changes clear CPC.
          </p>
        ) : (
          <p className="wk-note">
            Start with the example numbers and replace them with your estimates. No live bid or
            exchange rates are used.{' '}
            <a className="external" href="/tools/benchmarks/">
              Find costs by industry
            </a>
          </p>
        )}
        <label>
          Business model
          <select value={mode} onChange={(e) => switchMode(e.target.value)}>
            {Object.entries(settings).map(([key, v]) => (
              <option value={key} key={key}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Currency
          <select
            value={currency}
            onChange={(e) =>
              set({ ...fields, currency: e.target.value, cpc: reference ? '' : fields.cpc })
            }
          >
            {currencies.map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
        </label>
        <Numbers labels={modelLabels} fields={fields} set={set} />
        <p className="wk-note">
          {earned
            ? 'Only model paid traffic if the program allows it. Deduct reversals in your approval rate.'
            : 'Use net sales after returns, excluding taxes. Margin is the share left after variable costs and before advertising.'}
        </p>
      </section>
      <div>
        {result ? (
          <section className="panel wk-pane">
            <h2>Break-even targets</h2>
            <dl className="wk-summary">
              <div>
                <dt>Planned spend</dt>
                <dd>{cash(result.spend)}</dd>
              </div>
              <div>
                <dt>Maximum CPC</dt>
                <dd>{cash(result.breakEvenCPC)}</dd>
              </div>
              <div>
                <dt>
                  Maximum cost per {mode === 'leads' ? 'lead' : earned ? 'referral' : 'order'}
                </dt>
                <dd>{cash(result.breakEvenCPA)}</dd>
              </div>
              <div>
                <dt>Break-even ROAS</dt>
                <dd>{n(result.breakEvenROAS)}×</dd>
              </div>
            </dl>
            <p role="status">
              {result.breakEvenRate == null || result.breakEvenRate > 100 ? (
                'At this click cost, even converting every click cannot cover ad spend.'
              ) : (
                <>
                  At {cash(+fields.cpc)} per click, you need a conversion rate of{' '}
                  <strong>{n(result.breakEvenRate)}%</strong> to cover spend.
                </>
              )}{' '}
              The base estimate leaves <strong>{cash(base.net)}</strong> after media costs, before
              overhead.
            </p>
            <h3>What if conversion changes?</h3>
            <div className="wk-scroll" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th>Scenario</th>
                    <th>Rate</th>
                    <th>{current.action}</th>
                    <th>{earned ? 'Earnings' : 'Revenue'}</th>
                    <th>ROAS</th>
                    <th>After ads</th>
                  </tr>
                </thead>
                <tbody>
                  {result.scenarios.map((s, i) => (
                    <tr key={i}>
                      <th scope="row">{scenarios[i]}</th>
                      <td>{n(s.rate)}%</td>
                      <td>{n(s.actions)}</td>
                      <td>{cash(s.revenue)}</td>
                      <td>{n(s.roas)}×</td>
                      <td>{cash(s.net)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="wk-note">
              All three cases use {n(result.clicks)} estimated clicks. We vary your conversion rate
              by ±25% relative, capped at 100%. Fractional actions are averages. These scenarios are
              illustrative.
            </p>
            <details>
              <summary>How the estimates work</summary>
              <p>
                Clicks equal total spend divided by CPC. Actions equal clicks multiplied by the
                conversion rate.{' '}
                {earned
                  ? 'Earnings equal referred sales times approval rate times commission.'
                  : 'Revenue equals ' +
                    (mode === 'leads'
                      ? 'leads times close rate times sales per customer.'
                      : 'orders times sales per order.')}{' '}
                Maximum CPC is contribution per action times conversion rate. ROAS is{' '}
                {earned ? 'approved commission' : 'revenue'} divided by spend.
              </p>
            </details>
            <Csv
              filename="budget-forecast.csv"
              rows={result.scenarios.map((s, i) => ({
                scenario: scenarios[i],
                ...fields,
                spend: result.spend,
                break_even_cpc: result.breakEvenCPC,
                break_even_cpa: result.breakEvenCPA,
                ...s,
              }))}
            >
              Export forecast
            </Csv>
          </section>
        ) : (
          <section className="panel wk-pane">
            <h2>Review assumptions</h2>
            <p role="alert">
              Complete all fields. Use 1–365 whole days, a positive daily budget up to 100,000,000
              and positive costs, value and margin. Keep percentages between 0 and 100.
            </p>
          </section>
        )}
        <section className="panel wk-pane wk-inputs">
          <h2>Plan a test</h2>
          <ChannelSelect value={item} set={choose} include={(v) => isAffiliate(v) === earned} />
          <p className="wk-note">
            {earned
              ? 'Keep your original affiliate URL. Check program approval before buying any placement.'
              : 'Review the budget and currency in the account before launch.'}
          </p>
          <button
            className="primary"
            disabled={!result || Number(budget) !== Number((+budget).toFixed(digits))}
            onClick={() =>
              plan(item, {
                currency,
                budget,
                days,
                goal: current.goal,
                notes:
                  'Forecast based on ' +
                  cash(+fields.cpc) +
                  ' CPC and ' +
                  fields.rate +
                  '% conversion. Break-even CPC ' +
                  cash(result.breakEvenCPC) +
                  '.',
              })
            }
          >
            Create campaign brief
          </button>
          {result && Number(budget) !== Number((+budget).toFixed(digits)) && (
            <p role="alert">Use at most {digits} decimal places for the daily budget.</p>
          )}
        </section>
      </div>
    </div>
  )
}

const trackingExample = {
  mode: 'build',
  source: 'google',
  medium: 'cpc',
  campaign: 'launch',
  term: '',
  content: '',
  replace: false,
  destinations: 'https://example.com/shop?size=m#details\nhttps://example.com/offer',
}
const blankTracking = { ...trackingExample, source: '', medium: '', campaign: '', destinations: '' }
export function Tracking() {
  const [fields, edit] = useState(blankTracking)
  const [rows, output] = useState([])
  const [error, fail] = useState('')
  const [message, notify] = useState('')
  const update = (patch) => {
    edit({ ...fields, ...patch })
    output([])
    fail('')
    notify('')
  }
  function process(e) {
    e.preventDefault()
    try {
      output(buildLinks(fields))
    } catch (e) {
      fail(e.message)
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(rows.map((r) => r.href).join('\n'))
      notify('Links copied.')
    } catch {
      notify('Clipboard unavailable. Download the CSV instead.')
    }
  }
  const generate = fields.mode === 'build'
  return (
    <div className="wk-twin">
      <form className="panel wk-pane wk-inputs" onSubmit={process}>
        <div className="wk-row">
          <h2>Campaign URLs</h2>
          <button type="button" className="external" onClick={() => update(trackingExample)}>
            Load example
          </button>
        </div>
        <label>
          Mode
          <select value={fields.mode} onChange={(e) => update({ mode: e.target.value })}>
            <option value="build">Build links</option>
            <option value="inspect">Inspect only</option>
          </select>
        </label>
        <label>
          Landing pages · one URL per line
          <textarea
            required
            rows={5}
            value={fields.destinations}
            maxLength={300000}
            onChange={(e) => update({ destinations: e.target.value })}
            placeholder="https://example.com/product"
          />
        </label>
        <p className="wk-note">
          Up to 100 URLs. For signed or affiliate links choose Inspect only. Tagging can change the
          encoding or invalidate a signature.
        </p>
        {generate && (
          <>
            <div className="wk-numbers">
              {Object.entries({
                source: 'Source',
                medium: 'Medium',
                campaign: 'Campaign',
                content: 'Content (optional)',
                term: 'Term (optional)',
              }).map(([key, label]) => (
                <label key={key}>
                  {label}
                  <input
                    maxLength={250}
                    placeholder={'utm_' + key}
                    value={fields[key]}
                    onChange={(e) => update({ [key]: e.target.value })}
                  />
                </label>
              ))}
            </div>
            <label className="wk-check">
              <input
                type="checkbox"
                checked={fields.replace}
                onChange={(e) => update({ replace: e.target.checked })}
              />
              Replace existing tags for the fields filled above.
            </label>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button className="primary">{generate ? 'Build links' : 'Inspect links'}</button>
          <button type="button" className="outline" onClick={() => update(blankTracking)}>
            Clear
          </button>
        </div>
      </form>
      <section className="panel wk-pane">
        <h2>{rows.length ? 'Link review' : 'How to verify tracking'}</h2>
        {rows.length > 0 && (
          <>
            <p role="status">
              {rows.length} processed · {rows.filter((r) => r.warnings.length).length} need review
            </p>
            <div className="actions">
              <button className="outline" disabled={rows.some((r) => !r.href)} onClick={copy}>
                Copy links
              </button>
              <Csv
                filename="tracking-review.csv"
                rows={rows.map((r) => ({ Line: r.row, URL: r.href, Review: r.warnings.join(' ') }))}
              />
            </div>
            {message && <p role="status">{message}</p>}
            <div className="wk-links">
              {rows.map((r) => (
                <article key={r.row}>
                  <h3>Line {r.row}</h3>
                  <p>{r.href}</p>
                  {r.warnings.map((w) => (
                    <p key={w} className="wk-warning">
                      {w}
                    </p>
                  ))}
                </article>
              ))}
            </div>
          </>
        )}
        <p>
          UTM tags label incoming visits. Measuring a sale or lead also requires a working
          conversion event.
        </p>
        <ol>
          <li>
            Check the URL and consent flow on a real device. Confirm redirects preserve the intended
            parameters.
          </li>
          <li>
            Complete one test action. Inspect its value, currency and unique ID in your analytics
            tool.
          </li>
          <li>
            Compare the same dates, time zone and attribution window across reports. A click ID
            alone cannot establish paid traffic.
          </li>
        </ol>
        <p className="wk-note">
          Checks run locally on the URL text. No requests are made to your landing pages.
        </p>
        <a className="external" href="/tools/checklist/">
          Review launch checklist
        </a>
      </section>
    </div>
  )
}

export function Experiment() {
  const [fields, set] = useState({ a: '', x: '', b: '', y: '' })
  const result = compareRates(fields.a, fields.x, fields.b, fields.y)
  const pct = (v) => n(100 * v)
  return (
    <div className="wk-twin">
      <section className="panel wk-pane wk-inputs">
        <div className="wk-row">
          <h2>Test counts</h2>
          <button
            className="external"
            onClick={() => set({ a: '3200', x: '141', b: '3250', y: '178' })}
          >
            Load example
          </button>
        </div>
        <Numbers
          labels={{ a: 'A · visitors', x: 'A · converted', b: 'B · visitors', y: 'B · converted' }}
          fields={fields}
          set={set}
        />
        <p className="wk-note">
          Use unique randomly assigned visitors and people who converted at least once. Count each
          person in only one group. Finish the planned sample and wait for delayed conversions.
        </p>
      </section>
      <section className="panel wk-pane">
        <h2>Conversion comparison</h2>
        {!result ? (
          <p role="status">
            Enter whole counts for both groups. Each group needs visitors, and converted visitors
            cannot exceed total visitors.
          </p>
        ) : (
          <>
            <dl className="wk-summary">
              <div>
                <dt>A · control</dt>
                <dd>{pct(result.control)}%</dd>
              </div>
              <div>
                <dt>B · variant</dt>
                <dd>{pct(result.variant)}%</dd>
              </div>
              <div>
                <dt>Difference</dt>
                <dd>{pct(result.delta)} pp</dd>
              </div>
              <div>
                <dt>Relative lift</dt>
                <dd>{result.lift == null ? '—' : pct(result.lift) + '%'}</dd>
              </div>
            </dl>
            {result.p == null ? (
              <p role="status">
                Too few observations for this approximation. Each arm needs at least 10 observed and
                expected converters and non-converters.
              </p>
            ) : (
              <>
                <p role="status">
                  {result.p < 0.05
                    ? 'The observed difference meets the 5% significance threshold. Check business value before scaling.'
                    : 'The difference is inconclusive at 5%. The test does not establish equal performance.'}
                </p>
                <p>
                  Two-sided p {result.p < 0.0001 ? '< 0.0001' : '= ' + result.p.toFixed(4)}.
                  Approximate 95% interval for B minus A is {pct(result.low)} to {pct(result.high)}{' '}
                  percentage points.
                </p>
              </>
            )}
            <Csv
              filename="ab-test.csv"
              rows={[
                {
                  visitors_a: fields.a,
                  converted_a: fields.x,
                  visitors_b: fields.b,
                  converted_b: fields.y,
                  rate_a: result.control,
                  rate_b: result.variant,
                  difference_pp: result.delta * 100,
                  lift_pct: result.lift == null ? '' : result.lift * 100,
                  p_value: result.p,
                },
              ]}
            />
          </>
        )}
        <p className="wk-note">
          This uses a pooled two-proportion z-test and an unpooled normal interval at a fixed end
          date. Repeated peeking, multiple variants and nonrandom traffic can invalidate the result.
        </p>
      </section>
    </div>
  )
}
