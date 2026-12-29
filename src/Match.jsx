import React, { useState } from 'react'
import { ArrowRight, ChevronDown, ChevronUp } from 'lucide-react'
import { catalog, categoriesOf, country, isPublisher, marketsOf } from './catalog'
import {
  audiences,
  canAllocateDaily,
  fit,
  matchingChannels,
  objectives,
  products,
  recommend,
  testMix,
} from './match.js'
import { currencies, decimals } from './metrics.js'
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

function Comparison({ items, market, goal, saved, toggle, plan, product, audience, budget }) {
  const [choices, setChoices] = useState(() => recommend(items, goal, product, audience))
  const [expanded, setExpanded] = useState(false)
  const personal = !!(product || audience)
  const matched = choices.filter((item) => !personal || fit(item, product, audience).reasons.length)
  const allocating = Boolean(budget?.total)
  const eligible = allocating ? matched.filter(canAllocateDaily) : matched
  const mix = budget && testMix(budget, eligible.length)
  const allocated = mix?.slots ? eligible.slice(0, mix.slots) : []
  const cash = (value) =>
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: budget.currency,
      currencyDisplay: 'code',
    }).format(value)
  const alternatives = items
    .filter((item) => !choices.includes(item))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'))
  // Align the same comparison fields across columns on desktop.
  const rows = 4 + (alternatives.length ? 1 : 0) + (expanded ? 2 : 0) + (mix?.slots ? 1 : 0)

  function replace(index, id) {
    const next = alternatives.find((item) => item.id === id)
    setChoices(choices.map((item, i) => (i === index ? next : item)))
  }

  function start(item) {
    const notes = [
      products[product]?.label,
      audiences[audience]?.label,
      !objectives[goal].commissions && products[product]?.test,
      (personal || allocated.includes(item)) && objectives[goal].measure,
    ].filter(Boolean)
    plan(item, {
      country: market,
      goal,
      ...(notes.length ? { notes: notes.join(' · ') } : {}),
      ...(allocating ? { currency: budget.currency } : {}),
      ...(allocated.includes(item) ? { days: mix.days, budget: mix.budget } : {}),
    })
  }

  return (
    <>
      {(personal || allocating) && (
        <aside className="match-guidance">
          <h2>Suggested test</h2>
          {!eligible.length && matched.length ? (
            <p role="status">
              Request placement prices from the selected channels first. The budget calculator skips
              offers with only sponsorship, listing or custom fees.
            </p>
          ) : personal && !eligible.length ? (
            <p role="status">
              No specific product or audience fit in this comparison. Check the broader options
              below or change your criteria. No budget is assigned.
            </p>
          ) : (
            <>
              <p>
                <strong>Start with {eligible[0].name}.</strong>{' '}
                {objectives[goal].commissions
                  ? 'Check program terms and traffic permissions before sharing a referral link.'
                  : products[product]?.test || eligible[0].steps[0]}
              </p>
              {mix?.error && <p role="alert">{mix.error} No budget is assigned.</p>}
              {mix?.slots && (
                <p role="status">
                  {mix.slots === 1 ? 'One channel' : mix.slots + ' channels'} at {cash(+mix.budget)}{' '}
                  per day
                  {mix.slots > 1 ? ' each' : ''} for {mix.days} {mix.days === '1' ? 'day' : 'days'}.{' '}
                  {mix.reserve > 0 && cash(mix.reserve) + ' left unassigned after rounding. '}
                  Verify minimums and spending limits in each account.
                </p>
              )}
            </>
          )}
        </aside>
      )}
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
              {personal && (
                <p className="match-reason">
                  {fit(item, product, audience).reasons.join(' · ') || 'Market and objective only'}
                </p>
              )}
              <p>{item.description}</p>
            </div>
            <div>
              <h4>{objectives[goal].commissions ? 'Commission model' : 'Pricing model'}</h4>
              <p>{item.pricing}</p>
            </div>
            {mix?.slots && (
              <div className="match-share">
                <h4>{allocated.includes(item) ? 'Suggested test budget' : 'No budget assigned'}</h4>
                {allocated.includes(item) && (
                  <p>
                    {cash(mix.amount)} total · {cash(+mix.budget)} daily
                  </p>
                )}
                {!canAllocateDaily(item) && (
                  <p>Request a placement quote before allocating daily spend.</p>
                )}
                {!allocated.includes(item) && eligible.includes(item) && (
                  <button
                    className="text-button"
                    type="button"
                    aria-label={'Test ' + item.name + ' first'}
                    onClick={() => setChoices([item, ...choices.filter((i) => i !== item)])}
                  >
                    Test first
                  </button>
                )}
              </div>
            )}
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
                onClick={() => start(item)}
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
  const [product, setProduct] = useState('')
  const [audience, setAudience] = useState('')
  const [budget, setBudget] = useState({ currency: 'USD', total: '', days: '7', target: '' })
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
          <label>
            Product or service
            <select value={product} onChange={(event) => setProduct(event.target.value)}>
              <option value="">Any product</option>
              {Object.entries(products).map(([value, rule]) => (
                <option key={value} value={value}>
                  {rule.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Audience
            <select value={audience} onChange={(event) => setAudience(event.target.value)}>
              <option value="">Any audience</option>
              {Object.entries(audiences).map(([value, rule]) => (
                <option key={value} value={value}>
                  {rule.label}
                </option>
              ))}
            </select>
          </label>
          {!objective.commissions && (
            <label>
              Total test budget (optional)
              <input
                type="number"
                inputMode="decimal"
                value={budget.total}
                placeholder={'Amount in ' + budget.currency}
                min={10 ** -decimals(budget.currency)}
                step={10 ** -decimals(budget.currency)}
                onChange={(event) => setBudget({ ...budget, total: event.target.value })}
              />
            </label>
          )}
          {!objective.commissions && budget.total && (
            <>
              <label>
                Budget currency
                <select
                  value={budget.currency}
                  onChange={(event) => setBudget({ ...budget, currency: event.target.value })}
                >
                  {currencies.map((code) => (
                    <option key={code}>{code}</option>
                  ))}
                </select>
              </label>
              <label>
                Test length (days)
                <input
                  type="number"
                  min="1"
                  max="365"
                  step="1"
                  value={budget.days}
                  onChange={(event) => setBudget({ ...budget, days: event.target.value })}
                />
              </label>
              <label>
                Your minimum per test (optional)
                <input
                  type="number"
                  inputMode="decimal"
                  value={budget.target}
                  min={10 ** -decimals(budget.currency)}
                  step={10 ** -decimals(budget.currency)}
                  placeholder="Leave blank to focus on one"
                  onChange={(event) => setBudget({ ...budget, target: event.target.value })}
                />
              </label>
            </>
          )}
        </div>
        <div className="match-summary">
          {!objective.commissions && budget.total && (
            <p className="match-budget-note">
              Start with one channel or set your own minimum spend per channel for the entire test.
              We divide the total evenly across up to three picks that meet your minimum after daily
              rounding. Offers with only fixed fees or custom quotes are excluded. Changing currency
              keeps the amounts unchanged.
            </p>
          )}
          <p role="status">
            <strong>
              {options.length} {options.length === 1 ? 'match' : 'matches'} in {country(market)}.
            </strong>{' '}
            {options.length > 0 && objective.measure}
          </p>
          <details>
            <summary>How we match</summary>
            <p>
              We use the example markets in each profile. {selectionCriteria(objective)} We put
              matches for both preferences ahead of one, then favor specific profiles over broader
              channel types. Ties favor varied channel types and single-market profiles. These are
              editorial suggestions. Confirm local eligibility with the provider.
              {!objective.commissions &&
                ' Budget determines how many picks to test in the displayed order. If you choose preferences, a pick needs at least one match to receive a budget. No live prices or exchange rates are used.'}
            </p>
          </details>
        </div>
      </div>
      {options.length > 0 ? (
        <Comparison
          key={[market, goal, category, product, audience].join('/')}
          items={options}
          market={market}
          goal={goal}
          saved={saved}
          toggle={toggle}
          plan={plan}
          product={product}
          audience={audience}
          budget={objective.commissions ? null : budget}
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
      {objective.commissions && (
        <a className="external match-forecast" href="/tools/commissions/">
          Compare affiliate earnings <ArrowRight size={16} />
        </a>
      )}
      {!objective.commissions && options.length > 0 && (
        <a className="external match-forecast" href="/tools/forecast/">
          Estimate your campaign budget <ArrowRight size={16} />
        </a>
      )}
    </section>
  )
}
