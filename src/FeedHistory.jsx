import React, { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import archive from '../rates/history.json'
import { normalize } from './catalog.js'
import { marketName, rateLabel, ratePath, units } from './rateDisplay.js'
import { feedNames, sourcePath, verificationLabel } from './rateStatus.js'
import { license } from './benchmarks.js'
import { External } from './ui'
import { Csv } from './ToolFields'
import ReviewNotes from './ReviewNotes'

const entries = Object.entries(archive.series)
  .map(([key, series]) => {
    const { market, industry, channel, format, metric, points } = series
    const label = [channel, marketName(market), industry, format, metric, series.currency]
      .filter(Boolean)
      .join(' · ')
    return {
      ...series,
      key,
      label,
      words: normalize(label + ' ' + market),
      removed: points.at(-1).kind === 'removed',
    }
  })
  .sort((a, b) => a.label.localeCompare(b.label, 'en'))
const names = {
  listed: 'First observation',
  changed: 'Price or basis changed',
  removed: 'Removed from source',
  relisted: 'Listed again',
}

function EventLog({ item }) {
  const { points, feed, id, removed } = item
  const last = points.at(-1)
  const { publisher, url, credit, licenseText } = archive.datasets[id]
  const creditUrl =
    archive.datasets[id].creditUrl ||
    (feed === 'affiliate-feed' ? 'https://adtoolbench.com/' : null)
  const terms =
    archive.datasets[id].license === 'CC BY 4.0' ? license : archive.datasets[id].license
  const { checked, lastFailure } = archive.feeds[feed]
  const rows = points.map((p) => ({
    rate_id: item.key,
    channel: item.channel,
    market: marketName(item.market),
    industry: item.industry,
    format: item.format,
    metric: item.metric,
    unit: item.currency || 'percent',
    checked: p.checked,
    period: p.period || '',
    event: p.kind,
    value: p.value ?? '',
    high: p.high ?? '',
    statistic: p.stat || '',
    publisher,
    source: p.reportUrl || p.source,
    revision: p.revision,
    credit: credit || '',
    credit_url: creditUrl || '',
    license: terms || '',
    license_notice: licenseText || '',
  }))
  return (
    <section className="panel wk-pane feed-record" aria-label="Price history">
      <div className="wk-row">
        <span className="rate-kicker">{feedNames[feed]}</span>
        <Csv rows={rows} filename="price-history.csv">
          Export history
        </Csv>
      </div>
      <div aria-live="polite">
        <h2>
          {item.channel} · {marketName(item.market)}
        </h2>
        <p className="wk-note">
          {item.industry} · {item.format} · {item.period}
        </p>
        <div className="trend-value">
          <strong>{removed ? 'No current price' : rateLabel({ ...item, ...last })}</strong>
          <span>{units[item.metric][0]}</span>
        </div>
        <p className="wk-note">
          Last feed check {checked} · First recorded {points[0].checked}
        </p>
        <p className="wk-note">{verificationLabel({ verification: archive.feeds[feed].url ? 'publisher' : 'extracted', ...archive.datasets[id] })}</p>
        <ReviewNotes row={{ ...item, checked, lastFailure, ...archive.datasets[id], ...(feed === 'affiliate-feed' && { category: 'Affiliates' }) }} />
      </div>
      {item.inventory && (
        <details>
          <summary>Listed clicks · {item.inventory.at(-1).clicks.toLocaleString('en-US')} at last observation</summary>
          <p className="wk-note">
            Changes in listed inventory are tracked separately from CPC. Windows may overlap.
            The network does not confirm the click count behind the winning bids.
          </p>
          <ol>
            {[...item.inventory].reverse().map(v => (
              <li key={v.revision}>{v.checked} · {v.clicks.toLocaleString('en-US')} clicks
                {v.clicks < 30 && ' · Reference only'} · <code>{v.revision.slice(0, 12)}</code></li>
            ))}
          </ol>
        </details>
      )}
      {points.length === 1 && (
        <p>
          One recorded price so far. A new entry appears when the price, range, pricing basis or
          listing status changes.
        </p>
      )}
      <div className="wk-scroll" role="region" tabIndex={0} aria-label="Recorded changes">
        <table>
          <thead>
            <tr>
              <th>Recorded</th>
              <th>Event</th>
              <th>Price</th>
              <th>Basis</th>
              <th>Evidence</th>
            </tr>
          </thead>
          <tbody>
            {[...points].reverse().map((p) => (
              <tr key={p.revision}>
                <th scope="row">{p.checked}</th>
                <td>{names[p.kind]}</td>
                <td>{p.kind === 'removed' ? '—' : rateLabel({ ...item, ...p })}</td>
                <td>{p.stat || '—'}</td>
                <td>
                  <External href={p.reportUrl || p.source}>Source</External>{' '}
                  <code title={p.revision}>{p.revision.slice(0, 10)}</code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="wk-row">
        <External href={url}>{publisher}</External>
        {!removed && (
          <a className="external" href={ratePath({}, item.key)}>
            View rate and terms <ArrowRight size={15} />
          </a>
        )}
      </div>
      {credit && (
        <p className="wk-note">
          {creditUrl ? <External href={creditUrl}>{credit}</External> : credit}{' '}
          {terms?.startsWith('https:') ? <External href={terms}>License</External> : terms}
        </p>
      )}
      {licenseText && (
        <details>
          <summary>License notice</summary>
          <p className="wk-note">{licenseText}</p>
        </details>
      )}
    </section>
  )
}

export default function FeedHistory({ query, replaceUrl }) {
  const [selected, setSelected] = useState(query.get('rate'))
  const [feed, filter] = useState('')
  const [search, edit] = useState('')
  const [changed, changes] = useState(false)
  const words = normalize(search).split(' ').filter(Boolean)
  const options = entries.filter(
    (r) =>
      (!feed || r.feed === feed) &&
      (!changed || r.points.length > 1) &&
      words.every((word) =>
        word.length === 2 ? r.words.split(' ').includes(word) : r.words.includes(word),
      ),
  )
  const item = selected ? options.find((r) => r.key === selected) : options[0]
  function select(value) {
    setSelected(value)
    replaceUrl(value ? sourcePath(value) : '/tools/trends/?view=updates')
  }
  function reset() {
    filter('')
    edit('')
    changes(false)
    select(null)
  }
  return (
    <>
      <section className="panel wk-pane wk-inputs">
        <h2>Price history by source</h2>
        <p className="wk-note">
          Track updates to published prices. A check records what the source listed on that date. A
          correction to an older report does not represent a new campaign.
        </p>
        <div className="trend-source-filters">
          <label>
            Data feed
            <select
              value={feed}
              onChange={(e) => {
                filter(e.target.value)
                select(null)
              }}
            >
              <option value="">All sources</option>
              {Object.entries(feedNames).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Search tracked prices
            <input
              type="search"
              value={search}
              onChange={(e) => {
                edit(e.target.value)
                select(null)
              }}
              maxLength={180}
              placeholder="Try Apple Ads, Canada or CPM"
            />
          </label>
        </div>
        <label>
          Tracked price ({options.length})
          <select
            disabled={!options.length}
            value={item?.key || ''}
            onChange={(e) => select(e.target.value)}
          >
            {!item && <option value="">Select an available offer</option>}
            {options.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
                {r.removed ? ' · Removed' : ''}
              </option>
            ))}
          </select>
        </label>
        <div className="wk-row">
          <label className="wk-check">
            <input
              type="checkbox"
              checked={changed}
              onChange={(e) => {
                changes(e.target.checked)
                select(null)
              }}
            />
            Only offers with changes
          </label>
          <button className="text-button" onClick={reset}>
            Clear filters
          </button>
        </div>
      </section>
      {item ? (
        <EventLog item={item} />
      ) : (
        <section className="panel wk-pane">
          {selected ? (
            <p role="alert">We could not find the requested price history. Choose another offer.</p>
          ) : (
            <p role="status">
              {changed
                ? 'No changes recorded for these filters yet.'
                : 'No tracked price matches these filters.'}
            </p>
          )}
          <button className="outline" onClick={reset}>
            Show all tracked prices
          </button>
        </section>
      )}
    </>
  )
}
