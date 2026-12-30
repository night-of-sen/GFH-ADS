import React, { useRef, useState } from 'react'
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Calculator,
  Database,
} from 'lucide-react'
import { Csv } from './ToolFields'
import { External, channelHref } from './ui'
import { byId } from './catalog.js'
import { benchmarkPath } from './auditBenchmark.js'
import { trendFor, trendPath } from './trends.js'
import { feedNames, sourcePath, verificationLabel } from './rateStatus.js'
import ReviewNotes from './ReviewNotes.jsx'
import { useQuery } from './useCampaigns'
import { coverageSummary, lowVolume, referenceOnly, referenceOnlyCpc } from './volume.js'
import { countryTimeline, watchedMarkets } from './cpcWatch.js'
import {
  blank,
  coverage,
  facetOptions,
  filterRates,
  marketName,
  marketPeers,
  marketCount,
  channelCount,
  quote,
  rateFilters,
  rateLabel,
  ratePath,
  rateRows,
  rates,
  singleMarket,
  types,
  trackingTerm,
  units,
  updates,
} from './rates.js'

const labels = {
  priceType: 'Price type',
  region: 'Region',
  market: 'Country or market',
  industry: 'Industry',
  channel: 'Channel or program',
  metric: 'Pricing unit',
  format: 'Placement or format',
}
const any = {
  priceType: 'All price types',
  region: 'All regions',
  market: 'All markets',
  industry: 'Any industry',
  channel: 'All channels',
  metric: 'All units',
  format: 'All formats',
}
const pageSize = 10
const sample = coverageSummary(coverage)
const limitedCpc = [...coverage.values()].filter(referenceOnlyCpc).length
const pastCpc = [...coverage.values()].filter(c => c.prior.length).length
const counts = new Map(types.map((k) => [k, rates.filter((r) => r.category === k).length]))
const localCount = (list) => new Set(list.map((r) => r.market).filter(singleMarket)).size
const number = (n) => n.toLocaleString('en-US')
const tag = (kind) =>
  kind === 'Native' ? 'Native ads' : kind === 'Niche' ? 'Niche channels' : kind

function Filters({ filters, change }) {
  return (
    <section className="panel wk-inputs rate-controls" aria-label="Rate filters">
      <div className="rate-types" role="group" aria-label="Price category">
        {['', ...types].map((kind) => (
          <button
            key={kind}
            aria-pressed={kind === filters.category}
            onClick={() => change({ ...filters, category: kind })}
          >
            {kind ? tag(kind) : 'All rates'} <span>{number(counts.get(kind) ?? rates.length)}</span>
          </button>
        ))}
      </div>
      <div className="rate-grid">
        {Object.entries(labels).map(([key, label]) => (
          <label key={key}>
            {label}
            <select
              value={filters[key]}
              onChange={(event) => change({ ...filters, [key]: event.target.value })}
            >
              <option value="">{any[key]}</option>
              {facetOptions(filters, key).map((v) => (
                <option key={v} value={v}>
                  {key === 'market' ? marketName(v) : v}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label className="rate-search">
          Search rates
          <input
            type="search"
            value={filters.q}
            maxLength={180}
            onChange={(e) => change({ ...filters, q: e.target.value })}
            placeholder="Try Japan, gaming, web hosting or Meta"
          />
        </label>
      </div>
      <div className="wk-row">
        <label className="wk-check">
          <input type="checkbox" checked={filters.hideLowVolume === '1'}
            onChange={e => change({ ...filters, hideLowVolume: e.target.checked ? '1' : '' })} />
          Hide ADSUX markets with fewer than 30 listed clicks
        </label>
        {sample.total > 0 && <a className="text-button" href="/tools/rates/low-volume.csv" download>
          Small-sample markets · {sample.total} (CSV)
        </a>}
        <a className="text-button" href="/tools/rates/cpc-watch.csv" download>
          CPC evidence by month · {watchedMarkets.length} markets (CSV)
        </a>
      </div>
      {sample.total > 0 && filters.channel === 'ADSUX' && (
        <p className="wk-note">
          Of {sample.total} small-sample markets, {sample.cpc} have a separate CPC. In {limitedCpc} of those markets,
          only early or provisional observations are available. {sample.onlyCpm} have only CPM and {sample.missing} have neither.
          {pastCpc > 0 && ' In ' + pastCpc + ' markets with limited data, an earlier month has at least 20 advertisers.'}
        </p>
      )}
      <div className="wk-row">
        <p className="wk-note">
          Choose “Observed ad costs” for campaign data. Country filters exclude regional and global totals.
        </p>
        <button className="text-button" onClick={() => change(blank)}>
          <RotateCcw size={15} /> Reset filters
        </button>
      </div>
    </section>
  )
}

function PriceCalculator({ row }) {
  const share = row.metric === 'Commission'
  const earning = row.category === 'Affiliates'
  const publisher = row.category === 'Publisher earnings'
  const historical = row.stat === 'Historical rate' || row.feed?.startsWith('tiktok-') || row.archived
  const [qty, edit] = useState(
    share || publisher || row.metric === 'CPM'
      ? '1000'
      : earning || ['Post', 'Week', 'Month', 'Package'].includes(row.metric)
        ? '1'
        : '100',
  )
  const estimate = quote(row, qty)
  const [comparison, compare] = useState('')
  const peers = marketPeers(row)
  const other = peers.find((r) => r.market === comparison)
  const caption = row.monthlyTiers
    ? 'Total eligible sales this month (EUR)'
    : row.commissionCap
    ? (row.commissionCap.unit === 'purchase' ? 'One purchase (USD)' : 'One customer’s monthly payment (USD)')
    : share
    ? 'Eligible sales value'
    : row.metric === 'Payout'
      ? 'Qualifying events'
      : 'Number of ' + units[row.metric][1]
  return (
    <div className="rate-math wk-inputs">
      <h3>
        <Calculator size={17} />{' '}
        {publisher ? 'Publisher revenue estimate' : earning ? 'Commission estimate' : historical ? 'Historical cost example' : 'Cost estimate'}
      </h3>
      <label>
        {caption}
        <input
          type="number"
          min={share ? 0 : 1}
          max="1000000000000"
          step={share ? 'any' : 1}
          value={qty}
          onChange={(e) => edit(e.target.value)}
        />
      </label>
      <div className="rate-answer" role="status">
        {estimate
          ? rateLabel(estimate)
          : row.commissionCap || row.monthlyTiers
          ? 'Enter a positive amount with up to two decimal places.'
          : 'Enter a positive ' + (share ? 'amount' : 'whole number') + ' up to one trillion.'}
      </div>
      <p className="wk-note">
        {row.monthlyTiers
          ? 'One rate applies to the full monthly total. Earnings are account credit.'
          : row.commissionCap
          ? 'This estimate applies the published USD cap to one qualifying event.'
          : row.ceilingConflict
          ? 'Uses the brand ceiling per customer. The separate network offer is excluded.'
          : share
          ? 'For one period in the currency of eligible sales, before caps and tier adjustments. Compare earnings to check event limits.'
          : publisher
            ? 'Only confirmed views count toward this publisher payout.'
          : earning
            ? 'One payout per approved event, subject to program rules.'
            : historical
              ? 'This calculation uses an archived rate and excludes minimum bookings. Confirm current terms before budgeting.'
              : /minimum bid/i.test(row.stat)
                ? 'Illustration at the bid floor. Actual clearing prices and delivery vary.'
                : 'Estimate at the selected rate before taxes, discounts and campaign minimums.'}
      </p>
      {peers.length > 0 && (
        <>
          <label>
            Compare with another market
            <select value={comparison} onChange={(event) => compare(event.target.value)}>
              <option value="">Choose a market</option>
              {peers.map((r) => (
                <option key={r.key} value={r.market}>
                  {marketName(r.market)}
                </option>
              ))}
            </select>
          </label>
          {other && (
            <div role="status">
              <p>
                {marketName(other.market)} · {rateLabel(other)} {other.metric}
              </p>
              {estimate && <div className="rate-answer">{rateLabel(quote(other, qty))}</div>}
              <p className="wk-note">
                Same quantity, study, period and pricing basis as {marketName(row.market)}.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function MonthlyCpc({ row }) {
  const months = countryTimeline(rates,row.market,row.checked)
  if (!months.length) return null
  return (
    <div className="cpc-history">
      <h3>Monthly CPC · AdKit</h3>
      <p className="wk-note">USD medians by advertiser. Select a cell to see the country report.</p>
      <table aria-label={'Monthly CPC in ' + marketName(row.market)}>
        <thead><tr><th>Month</th><th>Google</th><th>Meta</th></tr></thead>
        <tbody>
          {months.map(m => (
            <tr key={m.period}>
              <th scope="row">{new Date(m.period+'-01').toLocaleString('en-US',
                {month:'short',year:'numeric',timeZone:'UTC'})}{m.partial && <small>Partial</small>}</th>
              {['google','meta'].map(platform => {
                const r = m[platform]
                return <td key={platform}>{!r ? '—' : (
                  <a href={r.url} target="_blank" rel="noopener noreferrer"
                    aria-label={r.channel + ' · ' + r.period + ' · ' + (r.metric === 'CPC' ? rateLabel(r) + ' CPC' : 'No verified CPC')}>
                    {r.metric === 'CPC' ? <>{'$'+r.value.toFixed(2)}<small>{r.accountSample} advertisers</small></> : 'No CPC'}
                    {r.provisional && <small>through {new Date(r.reportedThrough).toLocaleString('en-US',
                      {month:'short',day:'numeric',timeZone:'UTC'})}</small>}
                  </a>
                )}</td>
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="wk-note">“No CPC” means the report has no verified click price. A dash means no verified table.
        Partial months and samples below 20 advertisers are for reference only.</p>
    </div>
  )
}

function NetworkContext({ row, choose }) {
  const alternatives = coverage.get(row.market)
  return (
    <section className="network-context" aria-label="Other network prices">
      <p className="wk-warning">
        Below 30 listed clicks. We exclude this rate from estimates and country comparisons.
        The inventory and price windows may differ.
      </p>
      <h3>Other placements in {marketName(row.market)}</h3>
      {!alternatives.CPC.length && !alternatives.platforms.some(r => r.metric === 'CPC') &&
        <p>No separate CPC in the latest reports for this market.</p>}
      <MonthlyCpc row={row} />
      {alternatives.historical.map(r => (
        <button key={r.key} onClick={() => choose(r)}>
          <span>Archived · {r.channel} · {rateLabel(r)} CPC <ArrowRight size={14} /></span>
          <small>{r.period} · {r.accountSample} advertisers · Reference only</small>
        </button>
      ))}
      {alternatives.platforms.length > 0 && (
        <div>
          <p className="wk-note">Advertiser medians · AdKit</p>
          {alternatives.platforms.map(r => (
            <button key={r.key} onClick={() => choose(r)}>
              <span>{r.channel} · {rateLabel(r)} {r.metric} <ArrowRight size={14} /></span>
              <small>{r.period} · {r.accountSample} advertisers{referenceOnly(r) && ' · Reference only'}</small>
            </button>
          ))}
        </div>
      )}
      {['CPC', 'CPM'].map(unit => alternatives[unit].length > 0 && (
        <div key={unit}>
          <p className="wk-note">{units[unit][0]} · DAO.AD</p>
          {alternatives[unit].map(r => (
            <button key={r.key} onClick={() => choose(r)}>
              <span>{r.format} · {rateLabel(r)} {unit} <ArrowRight size={14} /></span>
              <small>{number(r.sample.impressions)} estimated daily impressions · {r.reportAt.slice(0, 10)} UTC</small>
            </button>
          ))}
        </div>
      ))}
      {alternatives.prior.length > 0 && (
        <div>
          <p className="wk-note">Earlier complete months · 20+ advertisers</p>
          <p className="wk-note">Latest qualifying month per platform in the past six full months. These prices are historical references.</p>
          {alternatives.prior.map(r => (
            <button key={r.key} onClick={() => choose(r)}>
              <span>{r.channel} · {rateLabel(r)} CPC <ArrowRight size={14} /></span>
              <small>{r.period} · {r.accountSample} advertisers · Reference only</small>
            </button>
          ))}
        </div>
      )}
      {alternatives.withdrawn.map(r => (
        <button key={r.key} onClick={() => choose(r)}>
          <span>Archived · DAO.AD {r.format} · {rateLabel(r)} CPC <ArrowRight size={14} /></span>
          <small>{r.reportAt.slice(0,10)} UTC · No longer listed · Reference only</small>
        </button>
      ))}
      {alternatives.campaigns.map(r => (
        <button key={r.key} onClick={() => choose(r)}>
          <span>Archived · Facebook survey · {rateLabel(r)} CPC <ArrowRight size={14} /></span>
          <small>{r.period} · {number(r.sample.clicks)} link clicks · Single campaign, reference only</small>
        </button>
      ))}
      {(alternatives.CPC.length + alternatives.CPM.length > 0) && (
        <p className="wk-note">
          DAO.AD reports 24-hour prices and estimates daily impressions. It does not disclose click counts.
          We never pool these figures with ADSUX or convert CPM to CPC.
        </p>
      )}
    </section>
  )
}

function Detail({ row, choose }) {
  const profile = byId.get(row.platform)
  const trend = row.benchmark && trendFor(row)
  const origin = coverage.get(row.market)
  const alternate = origin && [...origin.CPC, ...origin.CPM, ...origin.platforms,
    ...origin.historical, ...origin.prior, ...origin.withdrawn, ...origin.campaigns].includes(row)
  return (
    <>
      {alternate && (
        <button className="text-button" onClick={() => choose(origin.row)}>
          <ChevronLeft size={15} /> ADSUX and other prices in {marketName(row.market)}
        </button>
      )}
      <div className="wk-row">
        <span className="rate-kicker">{tag(row.category)}{row.category === 'Paid ads' || row.category === 'App acquisition' || row.category === 'Niche' || row.category === 'Native' ? ' · ' + row.priceType : ''}</span>
        <span className="wk-note">{row.period}</span>
      </div>
      <div>
        <h2>{row.channel}</h2>
        <p className="wk-note">
          {marketName(row.market)} · {row.industry} · {row.format}
        </p>
      </div>
      <div className="rate-big">
        <strong>{rateLabel(row)}</strong>
        <div>
          {units[row.metric][0]} · {row.stat}
        </div>
      </div>
      {row.detail && !lowVolume(row) && <p>{row.detail}</p>}
      {lowVolume(row) && <p>{number(row.clicks)} {row.clicks === 1 ? 'click' : 'clicks'} listed by ADSUX.</p>}
      {row.category === 'Affiliates' && trackingTerm(row) && (
        <p className="wk-note">Tracking window · {trackingTerm(row)}</p>
      )}
      {row.payoutMinimum && <p className="wk-note">Minimum payout · {row.payoutMinimum}</p>}
      {row.payoutSchedule && <p className="wk-note">Payment terms · {row.payoutSchedule}</p>}
      {!singleMarket(row.market) && row.market === 'Unspecified' && (
        <p className="wk-note">
          The source gives no country breakdown. Confirm eligibility in your market.
        </p>
      )}
      <ReviewNotes row={row} />
      {lowVolume(row) ? <NetworkContext row={row} choose={choose} />
        : !referenceOnly(row) && <PriceCalculator key={row.key} row={row} />}
      {row.category === 'Affiliates' && (
        <a className="outline" href={'/tools/commissions/?rate=' + encodeURIComponent(row.key)}>
          Compare earnings <ArrowRight size={15} />
        </a>
      )}
      {row.feed && (
        <a className="outline" href={sourcePath(row.key)}>
          View price history <ArrowRight size={15} />
        </a>
      )}
      {trend && (
        <a className="outline" href={trendPath(trend)}>
          See cost trend <ArrowRight size={15} />
        </a>
      )}
      <div className="rate-source">
        <h3>{row.publisher}</h3>
        <p className="wk-note">{row.notes}</p>
        <div className="actions">
          <External href={row.url}>Source</External>
          {row.confirmedTable && !row.archived && <External href={row.confirmedTable}>Matching inventory table</External>}
          {row.ceilingConflict && <External href={row.ceilingConflict.network.url}>Network terms</External>}
          {row.alternateSource && <External href={row.alternateSource}>Publisher JSON</External>}
          {row.table && row.table !== row.url && <External href={row.table}>Data reference</External>}
          {row.corroboration && <External href={row.corroboration}>Matching transcription · {row.corroboratedOn}</External>}
          {row.extra && <External href={row.extra}>Additional table</External>}
        </div>
        <p className="wk-note">{verificationLabel(row)}</p>
        {row.countryChecked && <p className="wk-note">Country table verified {row.countryChecked}</p>}
        {!row.pending && (row.tableDigest || row.sourceSha256) && (
          <p className="wk-note">{row.tableDigest ? 'Table' : 'Report'} SHA-256{' '}
            <code title={row.tableDigest || row.sourceSha256}>{(row.tableDigest || row.sourceSha256).slice(0,12)}</code>
          </p>
        )}
        <p className="wk-note">Feed checked {row.checked} · {row.revision?.length === 64 ? 'SHA-256' : 'Git'}{' '}
          <code title={row.revision}>{row.revision?.slice(0, 12)}</code>
        </p>
        {row.credit && (
          <p className="wk-note">
            {row.creditUrl ? <External href={row.creditUrl}>{row.credit}</External> : row.credit}{' '}
            {row.license?.startsWith('https:') ? (
              <External href={row.license}>License</External>
            ) : (
              row.license
            )}
          </p>
        )}
        {row.licenseText && (
          <details>
            <summary>License notice</summary>
            <p className="wk-note">{row.licenseText}</p>
          </details>
        )}
      </div>
      {row.benchmark && (
        <a className="outline" href={benchmarkPath(row.id, row.industry)}>
          Full industry report <ArrowRight size={15} />
        </a>
      )}
      {profile && (
        <a className="outline" href={channelHref(profile)}>
          View {profile.name} <ArrowRight size={15} />
        </a>
      )}
    </>
  )
}

function Method() {
  return (
    <details className="panel rate-info">
      <summary>
        <Database size={16} /> Data coverage and updates
      </summary>
      <p>
        {number(rates.length)} individual prices across {channelCount} channel and program names.{' '}
        {marketCount} countries or territories have at least one local price. Coverage differs by
        category. Check whether the country refers to delivery, the advertiser’s location, a
        store’s market or a qualifying referral. ADSUX prices below 30 listed clicks are for
        reference only. Overlapping inventory windows are never added together.
      </p>
      <div className="wk-scroll" tabIndex={0} role="region" aria-label="Coverage by price category">
        <table>
          <thead>
            <tr>
              <th>Category</th>
              <th>Prices</th>
              <th>Countries &amp; territories</th>
              <th>Extracted prices</th>
              <th>Evidence checks only</th>
            </tr>
          </thead>
          <tbody>
            {types.map((kind) => {
              const list = rates.filter((r) => r.category === kind)
              return (
                <tr key={kind}>
                  <th scope="row">{tag(kind)}</th>
                  <td>{list.length}</td>
                  <td>{localCount(list)}</td>
                  <td>{list.filter((r) => r.verification !== 'evidence').length}</td>
                  <td>{list.filter((r) => r.verification === 'evidence').length}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p>
        Each record retains its original currency and period. A feed check date tells you when we
        retrieved the source. Campaign dates may be much earlier. Industry and country data come
        from separate samples unless the source provides both together. For complex commissions,
        an evidence check compares the source file with a reviewed copy. Changes require review.
        Publisher earnings measure what a site owner may receive per 1,000 confirmed views.
      </p>
      <div className="rate-checks">
        {Object.entries(updates).map(([id, check]) => (
          <article key={id}>
            <External href={check.url || 'https://github.com/' + check.repo + '/tree/' + check.revision}>
              {feedNames[id]}
            </External>
            <p>
              {check.rows} rates · checked {check.checked}
              {check.references && <> · {Object.keys(check.references.matched).length} matched secondary tables on {check.references.checked || check.lastFailure}</>}
            </p>
            {check.references?.tables?.map(t => (
              <p key={t.url}><External href={t.url}>{new URL(t.url).hostname} · {t.matches} matches</External></p>
            ))}
            <ReviewNotes row={check} />
          </article>
        ))}
      </div>
      <p>
        A reminder appears after 14 days without a feed check or 90 days since an explicitly dated
        affiliate terms check. Historical reports keep their original reporting periods. CPI measures attributed
        installs, CPD measures downloads, and CPT measures ad taps. Minimum bids and fixed
        sponsorships have different cost structures. Commission ceilings depend on the program’s
        approval and payout rules.
      </p>
      <a className="external" href="/tools/benchmarks/">
        See industry trends and compare your campaign <ArrowRight size={15} />
      </a>
    </details>
  )
}

function Explorer({ query }) {
  const [filters, set] = useState(() => rateFilters(query))
  const [selected, select] = useState(() => query.get('rate'))
  const top = useRef(null)
  const card = useRef(null)
  const matches = filterRates(rates, filters)
  const index = selected ? matches.findIndex((r) => r.key === selected) : 0
  const page = Math.floor(Math.max(0, index) / pageSize)
  const rows = matches.slice(page * pageSize, (page + 1) * pageSize)
  const countries = localCount(matches)
  const row = matches[index] || rows[0]
  function change(next, key = null) {
    set(next)
    select(key)
    const path = ratePath(next, key)
    if (location.pathname.startsWith('/tools/rates/')) history.replaceState(null, '', path)
    else if (location.hash.startsWith('#/')) history.replaceState(null, '', '#' + path)
  }
  function move(n) {
    change(filters, matches[n * pageSize].key)
    top.current.scrollIntoView({ block: 'start' })
  }
  function show(r, next = filters) {
    change(next, r.key)
    if (next !== filters || matchMedia('(max-width: 900px)').matches)
      requestAnimationFrame(() => {
        card.current.focus({ preventScroll: true })
        card.current.scrollIntoView({ block: 'start' })
      })
  }
  return (
    <div className="rate-page">
      <Filters filters={filters} change={change} />
      {index === -1 && (
        <p className="wk-warning" role="alert">
          The linked rate is unavailable with these filters.
          {row && ' Showing the first match instead.'}
        </p>
      )}
      <div ref={top} className="rate-list-top wk-row">
        <h2 aria-live="polite">
          {number(matches.length)} {matches.length === 1 ? 'rate' : 'rates'}{' '}
          {countries > 0 && (
            <span>
              · {countries === 1 ? '1 local market' : countries + ' countries & territories'}
            </span>
          )}
        </h2>
        <Csv filename="globalfacthub-rates.csv" rows={rateRows(matches)}>
          Export results
        </Csv>
      </div>
      {row ? (
        <div className="rate-layout">
          <section className="panel rate-table" aria-label="Matching prices">
            <table>
              <thead>
                <tr>
                  <th>Channel & placement</th>
                  <th>Market & industry</th>
                  <th>Rate</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.key}
                    className={r === row ? 'rate-active' : ''}
                    onClick={() => show(r)}
                  >
                    <th scope="row">
                      <button
                        aria-label={
                          'View ' +
                          r.channel +
                          ' · ' +
                          marketName(r.market) +
                          ' · ' +
                          r.industry +
                          ' · ' +
                          r.format +
                          ' · ' +
                          r.metric +
                          ' · ' +
                          r.period
                        }
                        aria-pressed={r === row}
                        onClick={(e) => {
                          e.stopPropagation()
                          show(r)
                        }}
                      >
                        {r.channel}
                      </button>
                      <small>
                        {r.format} · {r.period}
                      </small>
                    </th>
                    <td>
                      {marketName(r.market)}
                      <small>{r.industry}</small>
                    </td>
                    <td>
                      <strong>{rateLabel(r)}</strong>
                      <small>
                        {r.metric} · {r.stat}
                      </small>
                      {lowVolume(r) && <small className="sample-flag">
                        {r.clicks} {r.clicks === 1 ? 'click' : 'clicks'} · Reference only
                      </small>}
                      {(r.early || r.provisional || (r.archived && referenceOnly(r))) && <small className="sample-flag">
                        {r.archived ? 'Archived' : r.early ? 'Under 20 advertisers' : 'Provisional'} · Reference only
                      </small>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="wk-row rate-pager">
              <button className="outline" disabled={!page} onClick={() => move(page - 1)}>
                <ChevronLeft size={15} /> Previous
              </button>
              <span className="wk-note">
                {page + 1} / {Math.ceil(matches.length / pageSize)}
              </span>
              <button
                className="outline"
                disabled={(page + 1) * pageSize >= matches.length}
                onClick={() => move(page + 1)}
              >
                Next <ChevronRight size={15} />
              </button>
            </div>
          </section>
          <aside
            className="panel wk-pane rate-detail"
            tabIndex={-1}
            ref={card}
            aria-label="Selected rate"
          >
            <Detail row={row} choose={r => show(r, { ...blank, market: r.market, channel: r.channel })} />
            <button className="text-button rate-back" onClick={() => top.current.scrollIntoView()}>
              Back to results
            </button>
          </aside>
        </div>
      ) : (
        <section className="panel wk-pane">
          <h2>No published price matches those filters</h2>
          <p>
            Try a wider market or a different industry. We leave coverage gaps visible and never
            fill them with another country’s prices.
          </p>
          <div className="actions">
            {filters.category && types.includes(filters.category) && (
              <button
                className="primary"
                onClick={() => change({ ...blank, category: filters.category })}
              >
                Show all {tag(filters.category).toLowerCase()}
              </button>
            )}
            <button className="outline" onClick={() => change(blank)}>
              Show all rates
            </button>
          </div>
        </section>
      )}
      <Method />
    </div>
  )
}
export default function RateExplorer() {
  const query = useQuery()
  return <Explorer query={query} key={query.toString()} />
}
