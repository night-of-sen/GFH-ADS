import React, { useRef, useState } from 'react'
import { byId, catalog, country, isAffiliate, isPublisher, marketsOf } from './catalog'
import { ChannelSelect, Csv } from './ToolFields'
import { External, Mark, channelHref } from './ui'
import { useQuery } from './useCampaigns'
import { ages, formats, sectors, targeting } from './policyRules.js'
import {
  blankPolicy,
  levels,
  policyInputs,
  policyRows,
  policySource,
  reviewPolicy,
} from './policyReview.js'

const markets = marketsOf(catalog)
const sample = {
  ...blankPolicy,
  channel: 'meta',
  product: 'Personal loan',
  sector: 'credit',
  age: 'adult',
  format: 'video',
  audience: 'custom',
  paid: true,
  destination: 'http://example.com/loans',
  copy: 'Are you in debt? Guaranteed approval. Apply today only!',
}

function Provider({ item }) {
  const [label, link] = policySource(item)
  return (
    <section className="panel wk-pane">
      <div className="identity">
        <Mark item={item} />
        <h2>{item.name}</h2>
      </div>
      <p>{item.rules}</p>
      <div className="actions">
        <External href={link}>{label}</External>
        <a className="external" href={channelHref(item)}>
          Account guide
        </a>
        <a className="external" href="/guides/policy-review/">
          Review process
        </a>
      </div>
      {!item.policy && (
        <p className="wk-note">
          Check current program terms and placement rules with the provider.
        </p>
      )}
    </section>
  )
}

function Report({ report }) {
  const [filter, setFilter] = useState('')
  const [checked, setChecked] = useState({})
  const { findings, checks, context } = report
  const filtered = findings.filter((f) => !filter || f.severity === filter)
  const complete = checks.filter((c) => checked[c.id]).length
  return (
    <>
      <section className="panel wk-pane">
        <div className="wk-row">
          <h2>Review findings</h2>
          <Csv filename="ad-policy-review.csv" rows={policyRows(report, checked)}>
            Export review
          </Csv>
        </div>
        <p className="wk-note">
          {context.Channel} · {context.Market} · {context.Sector} · {context.Format}
        </p>
        <div className="policy-counts" role="group" aria-label="Filter findings">
          {['', ...levels].map((level) => (
            <button
              key={level}
              type="button"
              aria-pressed={filter === level}
              onClick={() => setFilter(level)}
            >
              {level || 'All'}{' '}
              <strong>{findings.filter((f) => !level || f.severity === level).length}</strong>
            </button>
          ))}
        </div>
        <p className="wk-note" role="status">
          {findings.length
            ? 'Showing ' + filtered.length + ' of ' + findings.length + ' findings. '
            : 'No automated flags in these inputs. '}
          High means pause for review. Review means verify the issue. Check means confirm missing
          context. No result guarantees approval.
        </p>
        <p className="wk-note">
          The CSV includes all findings and manual check statuses. It omits your ad text, product
          description and destination.
        </p>
        {filtered.map((f) => (
          <article className="policy-finding" key={f.id}>
            <div className="policy-scope">
              <span className={'policy-level policy-level-' + f.severity.toLowerCase()}>
                {f.severity}
              </span>
              {f.scope}
            </div>
            <h3>{f.title}</h3>
            {f.excerpt && (
              <p>
                <mark>{f.excerpt}</mark>
              </p>
            )}
            <p>{f.why}</p>
            <p>
              <strong>Next step</strong> · {f.action}
            </p>
            <External href={f.link[1]}>{f.link[0]}</External>
          </article>
        ))}
        {!filtered.length && (
          <p>
            {filter
              ? 'No findings at this level.'
              : 'Continue with the manual checks and current provider policies.'}
          </p>
        )}
      </section>
      <section className="panel wk-pane">
        <div className="wk-row">
          <h2>Manual checks</h2>
          <span role="status">
            {complete} of {checks.length} checked
          </span>
        </div>
        <progress value={complete} max={checks.length} aria-label="Manual checks completed" />
        <p className="wk-note">
          Confirm each item yourself. Checks apply only to this version and reset when you edit the
          ad or leave the page.
        </p>
        {checks.map(({ id, scope, action }) => (
          <label className="wk-check" key={id}>
            <input
              type="checkbox"
              checked={!!checked[id]}
              onChange={(event) => setChecked({ ...checked, [id]: event.target.checked })}
            />
            <span>
              <strong>{scope}</strong> · {action}
            </span>
          </label>
        ))}
        <div className="actions">
          <Csv filename="ad-policy-review.csv" rows={policyRows(report, checked)}>
            Export with checks
          </Csv>
        </div>
      </section>
    </>
  )
}

function PolicyForm({ initial, draft }) {
  const [fields, setFields] = useState(() => policyInputs(initial, draft))
  const [origin, setOrigin] = useState(() => draft?.fields.name || '')
  const [example, setExample] = useState(false)
  const [report, setReport] = useState(null)
  const results = useRef(null)
  const item = byId.get(fields.channel)
  const affiliate = isAffiliate(item)
  const edit = (patch) => {
    setFields({ ...fields, ...patch })
    setReport(null)
  }
  const field = (key) => ({
    value: fields[key],
    onChange: (event) => edit({ [key]: event.target.value }),
  })
  function submit(event) {
    event.preventDefault()
    setReport(reviewPolicy(fields))
    requestAnimationFrame(() => {
      results.current?.focus({ preventScroll: true })
      results.current?.scrollIntoView({ block: 'start' })
    })
  }
  return (
    <div className="wk-twin policy-review">
      <form className="panel wk-pane wk-inputs" onSubmit={submit} autoComplete="off">
        <div className="wk-row">
          <h2>Ad details</h2>
          <button
            type="button"
            className="external"
            onClick={() => {
              edit(sample)
              setExample(true)
              setOrigin('')
            }}
          >
            Load example
          </button>
        </div>
        {(origin || example) && (
          <p className="wk-note" role="status">
            {example ? (
              'Example loan ad for testing. Replace every field before reviewing your campaign.'
            ) : (
              <>
                Copied from <strong>{origin}</strong>. Replace creative notes with the public
                wording and confirm the final URL. Your saved brief stays unchanged.
              </>
            )}
          </p>
        )}
        <ChannelSelect value={item} set={(channel) => edit({ channel: channel.id })} />
        <div className="policy-pair">
          <label>
            Target market
            <select {...field('market')}>
              {markets.map((code) => (
                <option key={code} value={code}>
                  {country(code)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Creative format
            <select {...field('format')}>
              {Object.entries(formats).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Product or service
          <input
            type="text"
            maxLength={180}
            spellCheck={false}
            placeholder="What are you promoting?"
            {...field('product')}
          />
        </label>
        <label>
          Product sector
          <select {...field('sector')}>
            {Object.entries(sectors).map(([code, rule]) => (
              <option key={code} value={code}>
                {rule.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Audience age
          <select {...field('age')}>
            {Object.entries(ages).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Audience targeting
          <select {...field('audience')}>
            {Object.entries(targeting).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="wk-check">
          <input
            type="checkbox"
            checked={affiliate || fields.paid}
            disabled={affiliate}
            onChange={(event) => edit({ paid: event.target.checked })}
          />
          <span>Affiliate link, sponsorship or paid endorsement</span>
        </label>
        <label>
          Ad copy
          <textarea
            rows={5}
            maxLength={8000}
            {...field('copy')}
            spellCheck={false}
            placeholder="Include headline, body, disclosures, on-screen text and spoken claims."
          />
        </label>
        <label>
          Destination URL
          <input
            type="text"
            inputMode="url"
            spellCheck={false}
            autoCapitalize="none"
            maxLength={4096}
            placeholder="https://example.com/offer"
            {...field('destination')}
          />
        </label>
        <p className="wk-note">
          Keep personal information and private tokens out of the review. This tool checks text
          locally and never opens your destination.
        </p>
        <div className="actions">
          <button className="primary" type="submit" disabled={!!report}>
            Review ad
          </button>
          <button
            className="outline"
            type="button"
            onClick={() => {
              edit(blankPolicy)
              setOrigin('')
              setExample(false)
            }}
          >
            Clear
          </button>
        </div>
      </form>
      <div
        className="policy-results"
        ref={results}
        tabIndex={-1}
        aria-label="Review results"
        role="region"
      >
        {report ? (
          <Report report={report} />
        ) : (
          <section className="panel wk-pane">
            <h2>What the review covers</h2>
            <ol>
              <li>
                <strong>Copy and offer.</strong> Screen English wording for risky claims, sensitive
                attributes and possible restricted products.
              </li>
              <li>
                <strong>Audience and destination.</strong> Check age, targeting, affiliate
                disclosures and URL structure against your selections.
              </li>
              <li>
                <strong>Creative and landing page.</strong> Get a manual checklist tailored to your
                ad format and export the findings.
              </li>
            </ol>
            <p className="wk-note">
              This is a screening aid. Phrases can match out of context, and issues can be missed.
              It cannot see images, audio, pages or account settings. Market checks cover selected
              US, Canadian, UK and EU issues only. Review current channel rules and local law before
              launch.
            </p>
          </section>
        )}
        <Provider item={item} />
        {report && (
          <p className="wk-note policy-limit">
            English phrase checks can miss issues or flag innocent wording. Market checks cover
            selected US, Canadian, UK and EU issues only. Review the actual media, account and
            destination yourself. Seek legal advice where needed. Only the provider can approve an
            ad.
          </p>
        )}
      </div>
    </div>
  )
}

export default function PolicyReview({ campaigns }) {
  const query = useQuery()
  const id = query.get('draft')
  const channel = query.get('channel')
  const draft = campaigns.list.find((row) => row.id === id)
  const invalidChannel = channel && (!byId.has(channel) || isPublisher(byId.get(channel)))
  if (id && !campaigns.ready) return <p role="status">Reading saved briefs on this device…</p>
  return (
    <>
      {id && !draft && (
        <p role="alert">
          This saved brief is unavailable on this device. Verify the details manually.
        </p>
      )}
      {!draft && invalidChannel && (
        <p role="alert">This channel is unavailable for ad review. Select a channel below.</p>
      )}
      <PolicyForm key={id || channel || 'manual'} draft={draft} initial={channel} />
    </>
  )
}
