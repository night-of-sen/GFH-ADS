import React, { useRef, useEffect, useState } from 'react'
import { ArrowUpRight, Check, Copy, Download, X } from 'lucide-react'
import { catalog, country, byId, isAffiliate, isPublisher } from './catalog'
import { createPlan, exportCSV } from './campaign'
import { currencies, decimals } from './metrics'
import { inspectLink } from './links'
import { Mark } from './ui'

export default function Planner({ initial, defaults = {}, draftId, save, close }) {
  const dialog = useRef(null)
  const [item, setItem] = useState(initial)
  const [brief, setBrief] = useState(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [currency, setCurrency] = useState(defaults.currency || 'USD')
  const [market, setMarket] = useState(defaults.country || initial.codes[0])
  const [fields, setFields] = useState(null)
  const [savedId, setSavedId] = useState(draftId)
  const original = useRef(draftId ? { channel: initial.id, fields: defaults } : null)
  const [justSaved, setJustSaved] = useState(false)
  const step = 10 ** -decimals(currency)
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
      setFields(fields)
      setJustSaved(false)
      setError('')
      dialog.current.scrollTop = 0
    } catch (error) {
      setError(
        error instanceof RangeError
          ? error.message
          : 'Enter a valid HTTP or HTTPS landing page URL without login details.',
      )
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
            <input
              required
              name="name"
              defaultValue={defaults.name}
              placeholder="Summer launch"
              maxLength="100"
            />
          </label>
          <div className="pair">
            <label>
              Market
              <select
                name="country"
                required
                value={item.codes.includes(market) ? market : ''}
                onChange={(e) => setMarket(e.target.value)}
              >
                {!item.codes.includes(market) && (
                  <option value="">Choose a supported market</option>
                )}
                {item.codes.map((code) => (
                  <option key={code} value={code}>
                    {country(code)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Objective
              <select name="goal" key={String(affiliate)} defaultValue={defaults.goal}>
                {goals.map((goal) => (
                  <option key={goal}>{goal}</option>
                ))}
              </select>
            </label>
          </div>
          {!affiliate && (
            <label>
              Account currency
              <select
                name="currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              >
                {currencies.map((code) => (
                  <option key={code}>{code}</option>
                ))}
              </select>
            </label>
          )}
          {!affiliate && (
            <div className="pair">
              <label>
                Daily budget ({currency})
                <input
                  name="budget"
                  defaultValue={defaults.budget}
                  type="number"
                  min={step}
                  max="100000000"
                  step={step}
                  required
                  placeholder="50"
                />
              </label>
              <label>
                Duration (days)
                <input
                  name="days"
                  type="number"
                  min="1"
                  max="365"
                  required
                  defaultValue={defaults.days || 7}
                />
              </label>
            </div>
          )}
          <label>
            Landing page
            <input
              name="destination"
              defaultValue={defaults.destination}
              type="url"
              required
              placeholder="https://example.com/product"
              maxLength="2048"
            />
          </label>
          <small>
            {affiliate
              ? 'Use an approved tracking link from your program. Existing parameters are preserved.'
              : 'The brief replaces UTM source, medium and campaign tags. Keep signed URLs and private tokens out of this form.'}
          </small>
          <label>
            Creative notes (optional)
            <textarea
              name="notes"
              defaultValue={defaults.notes}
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
            {!affiliate && inspectLink(brief['Landing page']).map((w) => <p key={w}>{w}</p>)}
            <p>
              Save this link, budget and notes on this device to reopen the brief and track launch
              checks. Leave out personal data. Editing saved details resets the checks.
            </p>
            {justSaved ? (
              <a
                className="outline wide"
                href={'/tools/checklist/?draft=' + savedId}
                onClick={close}
              >
                Open launch checklist
              </a>
            ) : (
              <button
                className="outline wide"
                onClick={() => {
                  const key = save(savedId, item.id, fields, original.current)
                  if (key) {
                    original.current = { channel: item.id, fields }
                    setSavedId(key)
                    setJustSaved(true)
                    setMessage('Saved on this device.')
                  } else if (key === false) {
                    original.current = null
                    setSavedId(null)
                    setMessage(
                      'This brief changed or was deleted in another tab. Your edits are still here. Save again to create a separate brief.',
                    )
                  } else setMessage('Unable to save on this device. Download a CSV instead.')
                }}
              >
                {savedId ? 'Update saved brief' : 'Save brief on this device'}
              </button>
            )}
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
