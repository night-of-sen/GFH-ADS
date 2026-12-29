import React, { useState } from 'react'
import { ArrowRight, ChevronDown, ChevronUp } from 'lucide-react'
import { catalog, categoriesOf, country, isPublisher, marketsOf } from './catalog'
import { matchingChannels, objectives, shortlist } from './match.js'
import { channelHref, Mark, Save } from './ui'

const available = catalog.filter((item) => !isPublisher(item))
const markets = marketsOf(available)

function selectionCriteria(objective) {
  if (!objective.commissions) {
    return 'We select channel types for this objective and adjust for individual products.'
  }
  if (objective.commissions.length === 0) {
    return 'We include affiliate networks and brand programs for content creators.'
  }
  const models = new Intl.ListFormat('en', { type: 'disjunction' }).format(objective.commissions)
  return 'We include affiliate profiles that list ' + models + ' as a payment model.'
}

function Comparison({ items, market, goal, saved, toggle, plan }) {
  const [choices, setChoices] = useState(() => shortlist(items, goal))
  const [expanded, setExpanded] = useState(false)
  const alternatives = items
    .filter((item) => !choices.includes(item))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'))
  // Align the same comparison fields across columns on desktop.
  const rows = 4 + (alternatives.length ? 1 : 0) + (expanded ? 2 : 0)

  function replace(index, id) {
    const next = alternatives.find((item) => item.id === id)
    setChoices(choices.map((item, i) => (i === index ? next : item)))
  }

  return (
    <>
      <div className="match-heading">
        <h2>Compare channels</h2>
        <button
          type="button"
          className="text-button"
          aria-expanded={expanded}
          aria-controls="match-grid"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Hide' : 'Show'} setup &amp; rules
          {expanded ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
        </button>
      </div>
      <div id="match-grid" className="match-grid" style={{ '--match-rows': rows }}>
        {choices.map((item, index) => (
          <article key={index} className="panel match-option">
            <div className="match-title">
              <Mark item={item} />
              <h3>
                <a href={channelHref(item)}>{item.name}</a>
              </h3>
              <Save item={item} saved={saved.includes(item.id)} toggle={toggle} />
            </div>
            {alternatives.length > 0 && (
              <select
                aria-label={'Replace ' + item.name}
                value=""
                onChange={(event) => replace(index, event.target.value)}
              >
                <option value="" disabled>
                  Swap channel
                </option>
                {alternatives.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
              </select>
            )}
            <div className="match-description">
              <span className="tag">{item.category}</span>
              <p>{item.description}</p>
            </div>
            <div>
              <h4>{objectives[goal].commissions ? 'Commission model' : 'Pricing model'}</h4>
              <p>{item.pricing}</p>
            </div>
            {expanded && (
              <>
                <div>
                  <h4>Account setup</h4>
                  <p>{item.account}</p>
                </div>
                <div>
                  <h4>Rules &amp; eligibility</h4>
                  <p>{item.rules}</p>
                </div>
              </>
            )}
            <div className="actions">
              <button
                type="button"
                className="primary"
                aria-label={'Plan a campaign with ' + item.name}
                onClick={() => plan(item, { country: market, goal })}
              >
                Plan campaign
              </button>
              <a
                className="outline"
                href={channelHref(item)}
                aria-label={'View ' + item.name + ' profile'}
              >
                View profile
              </a>
            </div>
          </article>
        ))}
      </div>
    </>
  )
}

export default function Match({ plan, saved, toggle }) {
  const [market, setMarket] = useState('US')
  const [goal, setGoal] = useState('Sales')
  const [category, setCategory] = useState('')
  const matches = matchingChannels(available, market, goal)
  const options = category ? matches.filter((item) => item.category === category) : matches
  const categories = categoriesOf(matches)
  const objective = objectives[goal]

  return (
    <section className="match">
      <div className="panel match-criteria">
        <h2>Campaign criteria</h2>
        <div className="match-fields">
          <label>
            Target market
            <select
              value={market}
              onChange={(event) => {
                setMarket(event.target.value)
                setCategory('')
              }}
            >
              {markets.map((code) => (
                <option key={code} value={code}>
                  {country(code)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Objective
            <select
              value={goal}
              onChange={(event) => {
                setGoal(event.target.value)
                setCategory('')
              }}
            >
              {Object.keys(objectives).map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          <label>
            Channel type
            <select
              value={category}
              disabled={categories.length < 2}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="">All matching types</option>
              {categories.map((type) => (
                <option key={type}>{type}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="match-summary">
          <p role="status">
            <strong>
              {options.length} {options.length === 1 ? 'match' : 'matches'} in {country(market)}.
            </strong>{' '}
            {options.length > 0 && objective.measure}
          </p>
          <details>
            <summary>How we match</summary>
            <p>
              We use the example markets in each profile. {selectionCriteria(objective)} Initial
              picks favor different channel types and profiles listing only this market. These are
              editorial suggestions. Confirm local eligibility with the provider.
            </p>
          </details>
        </div>
      </div>
      {options.length > 0 ? (
        <Comparison
          key={[market, goal, category].join('/')}
          items={options}
          market={market}
          goal={goal}
          saved={saved}
          toggle={toggle}
          plan={plan}
        />
      ) : (
        <div className="panel match-empty">
          <h2>No matching profiles yet</h2>
          <p>Try another objective or explore the other channels listed for this market.</p>
          <a className="outline" href={'/?market=' + market}>
            Explore {country(market)} <ArrowRight size={16} />
          </a>
        </div>
      )}
      {!objective.commissions && options.length > 0 && (
        <a className="external match-forecast" href="/tools/forecast/">
          Estimate your campaign budget <ArrowRight size={16} />
        </a>
      )}
    </section>
  )
}
