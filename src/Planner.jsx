import React, { useRef, useEffect, useState } from 'react'
import { ArrowUpRight, Check, Copy, Download, X } from 'lucide-react'
import { catalog, country, byId, isAffiliate, isPublisher } from './catalog'
import { createPlan, exportCSV } from './campaign'
import { Mark } from './ui'

export default function Planner({ initial, close }) {
  const dialog = useRef(null)
  const [item, setItem] = useState(initial)
  const [brief, setBrief] = useState(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const affiliate = isAffiliate(item)
  const goals = affiliate
    ? ['Affiliate sales', 'Qualified referrals', 'Content partnership']
    : ['Website traffic', 'Sales', 'Lead generation', 'App installs', 'Awareness', 'Engagement']
  useEffect(() => {
    const modal = dialog.current
    modal.showModal()
    return () => modal.close()
  }, [])
  function submit(event) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    if (!fields.name.trim()) return setError('Enter a campaign name.')
    try {
      setBrief(createPlan(item, fields))
      setError('')
      dialog.current.scrollTop = 0
    } catch {
      setError('Enter a valid HTTP or HTTPS landing page URL without login details.')
    }
  }
  async function copy(linkOnly = false) {
    try {
      const text = linkOnly
        ? brief['Landing page']
        : Object.entries(brief)
            .map(([key, value]) => key + ': ' + value)
            .join('\n')
      await navigator.clipboard.writeText(text)
      setMessage(linkOnly ? 'Landing page link copied.' : 'Copied')
    } catch {
      setMessage('Clipboard unavailable. Use the CSV download.')
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="planner-title"
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close()
      }}
    >
      <div className="planner">
        <div className="between">
          <h2 id="planner-title">{brief ? 'Campaign brief' : 'Plan a campaign'}</h2>
          <button className="icon" onClick={close} aria-label="Close">
            <X size={21} />
          </button>
        </div>
        <p>
          {brief
            ? 'Review this plan, then set up the campaign in the official portal.'
            : 'Build a brief in this browser. You approve and pay for ads on the selected platform.'}
        </p>
        <form hidden={!!brief} onSubmit={submit}>
          <label>
            Channel
            <select value={item.id} onChange={(e) => setItem(byId.get(e.target.value))}>
              {catalog
                .filter((i) => !isPublisher(i))
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Campaign name
            <input required name="name" placeholder="Summer launch" maxLength="100" />
          </label>
          <div className="pair">
            <label>
              Market
              <select name="country" key={item.id}>
                {item.codes.map((code) => (
                  <option key={code} value={code}>
                    {country(code)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Objective
              <select name="goal" key={String(affiliate)}>
                {goals.map((goal) => (
                  <option key={goal}>{goal}</option>
                ))}
              </select>
            </label>
          </div>
          {!affiliate && (
            <div className="pair">
              <label>
                Daily budget (USD)
                <input
                  name="budget"
                  type="number"
                  min="0.01"
                  max="100000000"
                  step="0.01"
                  required
                  placeholder="50"
                />
              </label>
              <label>
                Duration (days)
                <input name="days" type="number" min="1" max="365" required defaultValue="7" />
              </label>
            </div>
          )}
          <label>
            Landing page
            <input
              name="destination"
              type="url"
              required
              placeholder="https://example.com/product"
              maxLength="2048"
            />
          </label>
          <small>
            {affiliate
              ? 'Use an approved tracking link from your program. Existing parameters are preserved.'
              : 'The brief sets UTM source, medium and campaign tags on your link.'}
          </small>
          <label>
            Creative notes (optional)
            <textarea
              name="notes"
              rows="2"
              maxLength="2000"
              placeholder="Offer, audience, copy or call to action"
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="primary wide">Generate brief</button>
        </form>
        {brief && (
          <div>
            <div className="identity">
              <Mark item={item} />
              <h3>{item.name}</h3>
            </div>
            <dl>
              {Object.entries(brief)
                .slice(1)
                .map(
                  ([key, value]) =>
                    value && (
                      <div key={key}>
                        <dt>{key}</dt>
                        <dd>{value}</dd>
                      </div>
                    ),
                )}
            </dl>
            <div className="actions">
              <button className="outline" onClick={() => copy()}>
                {message === 'Copied' ? <Check /> : <Copy />}{' '}
                {message === 'Copied' ? message : 'Copy brief'}
              </button>
              <a
                className="outline"
                download={item.id + '-campaign.csv'}
                href={'data:text/csv;charset=utf-8,' + encodeURIComponent(exportCSV(brief))}
              >
                <Download />
                Download CSV
              </a>
            </div>
            {message && message !== 'Copied' && <p role="alert">{message}</p>}
            <p>
              Transfer these settings manually and confirm tracking, billing and availability before
              launch.
            </p>
            <a
              className="primary wide"
              onClick={() => copy(true)}
              href={item.launch || item.url}
              rel="noreferrer"
              target="_blank"
            >
              Copy link & open {item.name}
              <ArrowUpRight size={16} />
            </a>
            <button
              className="text-button wide"
              onClick={() => {
                setBrief(null)
                setMessage('')
              }}
            >
              Edit plan
            </button>
          </div>
        )}
      </div>
    </dialog>
  )
}
