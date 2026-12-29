import React, { useRef, useState } from 'react'
import { ArrowRight, Check, ChevronDown, RotateCcw, Search, X } from 'lucide-react'
import { External } from './ui'
import { Csv } from './ToolFields'
import { currencies, decimals } from './metrics'
import { marketName, rateLabel, ratePath } from './rates'
import ReviewNotes from './ReviewNotes.jsx'
import { sourcePath } from './rateStatus.js'
import { sortedUnique } from './catalog.js'
import { useQuery } from './useCampaigns'
import {
  offers,
  searchOffers,
  initialOffers,
  exampleScenario,
  earnings,
  comparisonRows,
  trackingTerm,
} from './affiliateCompare.js'

function description(row) {
  return [marketName(row.market), row.industry, row.format].join(' · ')
}

function OfferPicker({ side, row, other, choose }) {
  const [query, search] = useState('')
  const [metric, filter] = useState('')
  const [limit, show] = useState(8)
  const [market, setMarket] = useState('')
  const [industry, setIndustry] = useState('')
  const [terms, setTerms] = useState('')
  const matches = searchOffers(query, metric, { market, industry, terms })
  const industries = sortedUnique(
    offers.filter((r) => !market || r.market === market).map((r) => r.industry),
  )
  return (
    <div className="aff-picker wk-inputs">
      <label>
        Search offer {side}
        <input
          autoFocus
          type="search"
          value={query}
          placeholder="Program, industry or market"
          maxLength={100}
          onChange={(e) => {
            search(e.target.value)
            show(8)
          }}
        />
      </label>
      <div className="aff-filters">
        <select
          aria-label={'Market for offer ' + side}
          value={market}
          onChange={(e) => {
            setMarket(e.target.value)
            setIndustry('')
            show(8)
          }}
        >
          <option value="">All markets</option>
          {sortedUnique(offers.map((r) => r.market)).map((code) => (
            <option key={code} value={code}>
              {marketName(code)}
            </option>
          ))}
        </select>
        <select
          aria-label={'Industry for offer ' + side}
          value={industry}
          onChange={(e) => {
            setIndustry(e.target.value)
            show(8)
          }}
        >
          <option value="">All industries</option>
          {industries.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
        <select
          value={metric}
          aria-label={'Rate type for offer ' + side}
          onChange={(e) => {
            filter(e.target.value)
            show(8)
          }}
        >
          <option value="">All rate types</option>
          <option value="Commission">Percentage commissions</option>
          <option value="Payout">Per-event payouts</option>
        </select>
        <select
          aria-label={'Published terms for offer ' + side}
          value={terms}
          onChange={(e) => {
            setTerms(e.target.value)
            show(8)
          }}
        >
          <option value="">Any terms</option>
          <option value="tracking">Tracking window listed</option>
          <option value="minimum">Minimum payout listed</option>
          <option value="schedule">Payment terms listed</option>
          <option value="all">All three listed</option>
        </select>
      </div>
      <p role="status" className="wk-note">
        {matches.length
          ? 'Matching rates · ' + matches.length
          : 'No matches. Try another program or clear the filter.'}
      </p>
      <div className="aff-options">
        {matches.slice(0, limit).map((item) => (
          <button
            key={item.key}
            aria-pressed={item === row}
            disabled={item === other}
            onClick={() => choose(item)}
          >
            <strong>
              {item.channel} {item === row && <Check size={15} />}
            </strong>
            <span>{item === other ? 'Already selected' : rateLabel(item)}</span>
            <small>{description(item)}</small>
          </button>
        ))}
        {matches.length > limit && (
          <button className="text-button" onClick={() => show(limit + 10)}>
            Show more
          </button>
        )}
      </div>
    </div>
  )
}

function amount(result, values, extraPrecision = false) {
  if (!values) return '—'
  const dp = decimals(result.currency)
  const number = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: dp,
    maximumFractionDigits: extraPrecision ? Math.max(4, dp) : dp,
  })
  const minimum = 10 ** -number.resolvedOptions().maximumFractionDigits
  const parts = [
    ...new Set(
      values.map((v) => (v > 0 && v < minimum ? '<' + number.format(minimum) : number.format(v))),
    ),
  ]
  return result.qualifier + result.currency + ' ' + parts.join('–')
}

function Offer({ side, row, other, choose, result }) {
  const [open, toggle] = useState(false)
  const button = useRef(null)
  const close = () => {
    toggle(false)
    button.current.focus()
  }
  return (
    <section
      className="panel aff-offer"
      aria-label={'Offer ' + side}
      onKeyDown={(e) => {
        if (open && e.key === 'Escape') close()
      }}
    >
      <div className="wk-row">
        <span className="aff-kicker">Offer {side}</span>
        <button className="outline" ref={button} aria-expanded={open} onClick={() => toggle(!open)}>
          {open ? <X size={15} /> : <Search size={15} />}
          {open ? 'Close search' : 'Change offer ' + side}
        </button>
      </div>
      {open && (
        <OfferPicker
          side={side}
          row={row}
          other={other}
          choose={(choice) => {
            choose(choice)
            close()
          }}
        />
      )}
      <div className="aff-title">
        <h2>{row.channel}</h2>
        <p className="wk-note">{description(row)}</p>
      </div>
      <div className="aff-results" aria-live="polite" aria-atomic="true">
        <div className="wk-row">
          <strong>{rateLabel(row)}</strong>
          <span>{row.metric === 'Commission' ? 'of qualifying sales' : 'per approved event'}</span>
        </div>
        {result.error ? (
          <p role="alert">{result.error}</p>
        ) : (
          <dl>
            <div>
              <dt>Gross earnings</dt>
              <dd>{amount(result, result.gross)}</dd>
            </div>
            <div>
              <dt>Per event</dt>
              <dd>{amount(result, result.perEvent, true)}</dd>
            </div>
            <div>
              <dt>Per click</dt>
              <dd>{amount(result, result.epc, true)}</dd>
            </div>
          </dl>
        )}
      </div>
      <div className="aff-terms">
        <h3>{row.stat}</h3>
        {result.basis && result.basis !== rateLabel(row) && <p>{result.basis}</p>}
        {result.notes?.map((note) => (
          <p className="wk-note" key={note}>
            {note}
          </p>
        ))}
        <p>Tracking window · {trackingTerm(row) || 'Unspecified in this rate'}</p>
        {row.payoutMinimum && <p>Minimum payout · {row.payoutMinimum}</p>}
        {row.payoutSchedule && <p>Payment terms · {row.payoutSchedule}</p>}
        {result.thresholdNote && (
          <p role="status" className="aff-warning">
            {result.thresholdNote}
          </p>
        )}
        <p>{row.detail || 'Payment and eligibility terms are unavailable in this record.'}</p>
      </div>
      <div className="aff-source">
        <p className="wk-note">
          {row.publisher} · {row.period}
        </p>
        <ReviewNotes row={row} />
        <div className="actions">
          {row.feed && (
            <a className="external" href={sourcePath(row.key)}>
              Price history
            </a>
          )}
          <External href={row.url}>Source</External>
          {row.ceilingConflict && <External href={row.ceilingConflict.network.url}>Network terms</External>}
          {row.table && <External href={row.table}>Data reference</External>}
          <a className="external" href={ratePath({ category: 'Affiliates' }, row.key)}>
            Rate details <ArrowRight size={15} />
          </a>
        </div>
        <details>
          <summary>
            Source notes and credit <ChevronDown size={14} />
          </summary>
          <p className="wk-note">{row.notes}</p>
          <p className="wk-note">
            {row.creditUrl ? <External href={row.creditUrl}>{row.credit}</External> : row.credit}{' '}
            {row.license?.startsWith('https:') ? (
              <External href={row.license}>License</External>
            ) : (
              row.license
            )}
          </p>
          {row.licenseText && <p className="wk-note">{row.licenseText}</p>}
        </details>
      </div>
    </section>
  )
}

function Compare({ query }) {
  const initial = initialOffers(query.get('rate'))
  const other = offers.find((r) => r.key === query.get('other') && r !== initial.a)
  const [pair, setPair] = useState([initial.a, other || initial.b])
  const [missing, showWarning] = useState(initial.missing || (query.has('other') && !other))
  function choose(index, choice) {
    const next = pair.map((item, j) => (index === j ? choice : item))
    setPair(next)
    showWarning(false)
    const url =
      '/tools/commissions/?' + new URLSearchParams({ rate: next[0].key, other: next[1].key })
    history.replaceState(null, '', location.hash.startsWith('#/') ? '#' + url : url)
  }
  const [scenario, set] = useState(() => exampleScenario(initial.a))
  const [sample, setSample] = useState(true)
  const rows = comparisonRows(pair, scenario)
  const results = pair.map((row) => earnings(row, scenario))
  const hasShare = pair.some((row) => row.metric === 'Commission')
  const mixed = rows.length > 0 && results[0].currency !== results[1].currency
  const field = (key) => ({
    value: scenario[key],
    onChange: (event) => {
      set({ ...scenario, [key]: event.target.value })
      setSample(false)
    },
  })
  return (
    <div className="aff-compare">
      {missing && <p role="alert">The linked rate is unavailable. Choose a current offer below.</p>}
      <section className="panel wk-inputs aff-scenario">
        <div className="wk-row">
          <h2>{sample ? 'Example scenario' : 'Your scenario'}</h2>
          <div className="actions">
            <button
              className="text-button"
              onClick={() => {
                set(exampleScenario(pair[0]))
                setSample(true)
              }}
            >
              <RotateCcw size={15} /> Reset example
            </button>
            <Csv filename="affiliate-earnings.csv" rows={rows} />
          </div>
        </div>
        <div className="aff-controls">
          <label>
            Approved events
            <input type="number" min="0" max="100000000" step="1" {...field('events')} />
          </label>
          <label>
            Eligible sale per event
            <input
              type="number"
              min="0"
              max="100000000"
              step="any"
              disabled={!hasShare}
              {...field('sale')}
            />
          </label>
          <label>
            Sales currency
            <select disabled={!hasShare} {...field('currency')}>
              {currencies.map((code) => (
                <option key={code}>{code}</option>
              ))}
            </select>
          </label>
          <label>
            Referral clicks
            <input
              type="number"
              min="1"
              max="100000000"
              step="1"
              placeholder="Optional"
              {...field('clicks')}
            />
          </label>
        </div>
        <p className="wk-note">
          Use the same number of approved events for each offer in one period. Only percentage
          commissions use the sale value. Each payout keeps its listed currency.
        </p>
        {mixed && (
          <p role="status" className="aff-warning">
            Different currencies · Compare the terms separately. These amounts use no exchange rate.
          </p>
        )}
      </section>
      <div className="aff-pair">
        {pair.map((row, i) => (
          <Offer
            key={i}
            side={i === 0 ? 'A' : 'B'}
            row={row}
            other={pair[1 - i]}
            choose={(choice) => choose(i, choice)}
            result={results[i]}
          />
        ))}
      </div>
      <section className="panel wk-pane">
        <h2>How to read the comparison</h2>
        <p className="wk-note">
          Choose from {offers.length} published rates. Each program defines a qualifying event. A
          paying account, a new user and a demo can require very different traffic. Confirm the
          buyer’s market and the permitted traffic sources before promoting an offer.
        </p>
        <p className="wk-note">
          Gross earnings can differ from the amount available for withdrawal. Gross earnings equal
          approved events multiplied by the per-event payout or the eligible sale times the
          commission rate. Earnings per click divide that gross amount by referral clicks. Leave
          clicks blank if unknown. No recurring months, bonuses or future tiers are assumed.
        </p>
        <p className="wk-note">
          Only caps shown alongside an estimate are applied. Check other limits, refunds, fees,
          payout thresholds and payment dates in the source. Unspecified terms remain unknown.
        </p>
      </section>
    </div>
  )
}

export default function AffiliateCompare() {
  const query = useQuery()
  return <Compare key={query.toString()} query={query} />
}
