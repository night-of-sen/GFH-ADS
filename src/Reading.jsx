import React from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BookOpen,
  ChartNoAxesCombined,
  CircleDollarSign,
  ClipboardCheck,
  Handshake,
  Plus,
  Rocket,
  Images,
  SlidersHorizontal,
  ShieldCheck,
} from 'lucide-react'
import { Mark, Flag, Save, External, channelHref } from './ui'
import Globe from './Globe'
import { byId, isAffiliate, isPublisher, billing, country } from './catalog'
import reports from '../reports.json'
import guides from '../guides.json'
import references from './referenceIndex.json'
import { links as dailyLinks } from './dailyData'

const guideIcons = {
  'account-setup': BadgeCheck,
  'policy-review': ClipboardCheck,
  'first-campaign': Rocket,
  'affiliate-publishing': Handshake,
  pricing: CircleDollarSign,
  measurement: ChartNoAxesCombined,
  'creative-testing': Images,
  'budget-allocation': SlidersHorizontal,
  'account-data': ShieldCheck,
}
const relatedTools = {
  'creative-testing': [
    ['creatives', 'Compare competitor ads'],
    ['policy', 'Review your ad'],
    ['experiment', 'Check A/B results'],
  ],
  'policy-review': [
    ['policy', 'Screen an ad for risks'],
    ['checklist', 'Open the launch checklist'],
  ],
  'budget-allocation': [
    ['accounts', 'Import campaign results'],
    ['performance', 'Audit performance'],
    ['optimize', 'Optimize an allocation'],
  ],
  'account-data': [
    ['accounts', 'Manage account connections'],
    ['creatives', 'Manage creative references'],
  ],
  measurement: [
    ['reconcile', 'Check for duplicate orders'],
    ['experiment', 'Analyze a controlled test'],
  ],
}
export const collections = {
  guides: {
    name: 'Guides',
    entries: guides,
    heading: 'Advertising',
    subtitle: 'Practical steps for opening accounts, launching campaigns and measuring results.',
  },
  reports: {
    name: 'Reports',
    entries: reports,
    heading: 'Platform',
    subtitle: 'Compare major ad platforms by buying model, audience fit and test strategy.',
  },
}
function Back({ href, children }) {
  return (
    <a className="back" href={href}>
      <ArrowLeft size={17} />
      {children}
    </a>
  )
}
function ReportLink({ entry }) {
  return (
    <a className="row-link" href={'/reports/' + entry.id + '/'}>
      {entry.title}
      <ArrowRight size={17} />
    </a>
  )
}
function ArticleArt({ entry }) {
  const Icon = guideIcons[entry.id] || BookOpen
  return (
    <div className="artwork">
      {entry.channels ? (
        entry.channels.map((id) => <Mark key={id} item={byId.get(id)} />)
      ) : (
        <Icon size={34} />
      )}
    </div>
  )
}
export function Collection({ section }) {
  const { entries, heading, name, subtitle } = collections[section]
  return (
    <>
      <section className="hero compact reading-hero">
        <div className="wrap">
          <Globe />
          <div className="library-label">{section === 'reports' ? 'Channel comparisons' : 'Campaign planning'}</div>
          <h1>
            {heading} <em>{name}</em>
          </h1>
          <p>{subtitle}</p>
        </div>
      </section>
      <main className="wrap stories">
        {entries.map((entry) => (
          <a className="story" href={'/' + section + '/' + entry.id + '/'} key={entry.id}>
            <ArticleArt entry={entry} />
            <h2>{entry.title}</h2>
            <p>{entry.summary}</p>
            <span className="external">
              Read {section === 'reports' ? 'report' : 'guide'}
              <ArrowRight size={17} />
            </span>
          </a>
        ))}
      </main>
    </>
  )
}
function CostLinks({ channels }) {
  const shown = new Set()
  return channels.map((channel) => {
    const study = references.benchmarks[channel]
    if (!study || shown.has(study.network)) return null
    shown.add(study.network)
    return (
      <a
        key={channel}
        className="row-link"
        href={'/tools/benchmarks/?study=' + study.id + '&channel=' + channel}
      >
        {study.network} costs by industry <ArrowRight size={17} />
      </a>
    )
  })
}
export function Article({ section, entry }) {
  return (
    <main className="wrap reading">
      <Back href={'/' + section + '/'}>All {section}</Back>
      <div className="reading-heading">
        <ArticleArt entry={entry} />
        <h1>{entry.title}</h1>
        <p className="intro">{entry.summary}</p>
      </div>
      <nav className="reading-contents" aria-label="On this page">
        <details open>
          <summary>On this page</summary>
          <ol>
            {entry.sections.map(({ heading }, index) => (
              <li key={heading}>
                <a href={'#section-' + (index + 1)}>{heading}</a>
              </li>
            ))}
            {entry.channels?.length > 0 && <li><a href="#profiles">Channel profiles</a></li>}
            <li><a href="#resources">Official resources</a></li>
          </ol>
        </details>
      </nav>
      <article className="reading-copy">
        {entry.sections.map(({ heading, body }, index) => (
          <section key={heading} id={'section-' + (index + 1)}>
            <h2>{heading}</h2>
            {body.split('\n\n').map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </section>
        ))}
        {!!entry.channels?.length && (
          <section id="profiles">
            <h2>Channel profiles</h2>
            {section === 'reports' && <CostLinks channels={entry.channels} />}
            {entry.channels.map((id) => (
              <a key={id} className="row-link" href={channelHref(byId.get(id))}>
                {byId.get(id).name}
                <ArrowRight size={17} />
              </a>
            ))}
          </section>
        )}
        <section id="resources">
          <h2>Official resources</h2>
          {entry.sources.map((source) => (
            <External key={source.url} href={source.url}>
              {source.title}
            </External>
          ))}
        </section>
        <section>
          {section === 'guides' &&
            relatedTools[entry.id]?.map(([tool, label]) => (
              <a className="row-link" href={'/tools/' + tool + '/'} key={tool}>
                {label} <ArrowRight size={17} />
              </a>
            ))}
          <a className="outline" href="/tools/">
            Explore ad tools <ArrowRight size={17} />
          </a>
        </section>
      </article>
    </main>
  )
}
export function Profile({ item, toggle, saved, plan }) {
  const matches = reports.filter((entry) => entry.channels.includes(item.id))
  const daily = !isPublisher(item) && !isAffiliate(item) && dailyLinks.find(t=>t.kind==='platform' && t.name===item.name)
  const rate = references.rateLinks[item.id]
  const affiliate = isAffiliate(item)
  const publisher = isPublisher(item)
  return (
    <main className="wrap profile">
      <Back href={publisher ? '/publishers/' : affiliate ? '/affiliates/' : '/'}>
        {publisher ? 'Publishers' : affiliate ? 'Affiliates' : 'Directory'}
      </Back>
      <div className="profile-heading">
        <div className="identity">
          <Mark item={item} />
          <h1>{item.name}</h1>
        </div>
        <div className="actions">
          <Save item={item} saved={saved.includes(item.id)} toggle={toggle} full />
          {publisher ? (
            <External className="primary" href={item.url}>
              Publisher portal
            </External>
          ) : (
            <button className="primary" onClick={() => plan(item)}>
              <Plus size={18} />
              Plan campaign
            </button>
          )}
        </div>
      </div>
      <p className="intro">{item.description}</p>
      <div className="profile-content">
        <div>
          <section>
            <h2>Account setup</h2>
            <p>{item.account}</p>
            <div className="actions">
              <External href={item.url}>Official website</External>
              {item.policy && <External href={item.policy}>Policies & help</External>}
            </div>
          </section>
          <section>
            <h2>Rules & eligibility</h2>
            <p>{item.rules}</p>
          </section>
          <section>
            <h2>How to get started</h2>
            <ol>
              {item.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </section>
          <section>
            <h2>Example markets</h2>
            <p>
              These are potential audience locations. Confirm targeting and account eligibility in
              your own region.
            </p>
            <div className="market-links">
              {item.codes.map((code) => (
                <a key={code} href={'/?market=' + code}>
                  <Flag code={code} />
                  {country(code)}
                </a>
              ))}
            </div>
          </section>
        </div>
        <aside>
          <div className="panel">
            <h3>{item.category}</h3>
            <p className="muted">
              {item.codes.length} example {item.codes.length > 1 ? 'markets' : 'market'}
            </p>
            <h4>
              {publisher ? 'Revenue model' : affiliate ? 'Commission model' : 'Pricing model'}
            </h4>
            <p>{item.pricing}</p>
            {item.prices
              .filter((price) => billing[price])
              .map((price) => (
                <p className="muted" key={price}>
                  {price} · {billing[price]}
                </p>
              ))}
            <External className="primary wide" href={item.launch || item.url}>
              {item.launch ? 'Open ad platform' : affiliate ? 'Visit program' : 'Visit provider'}
            </External>
          </div>
          {(daily || matches.length > 0) && (
            <div className="panel">
              <h3>Platform reports</h3>
              {daily && <a className="row-link" href={daily.path}>
                {daily.name} campaign results and sources <ArrowRight size={17}/>
              </a>}
              {matches.map((entry) => (
                <ReportLink key={entry.id} entry={entry} />
              ))}
            </div>
          )}
          {!publisher && (
            <div className="panel">
              <h3>Campaign tools</h3>
              <CostLinks channels={[item.id]} />
              {!affiliate && (
                <a className="row-link" href={'/tools/creatives/?channel=' + item.id}>
                  Research competitor ads <ArrowRight size={17} />
                </a>
              )}
              <a className="row-link" href={'/tools/policy/?channel=' + item.id}>
                Review ad policy <ArrowRight size={17} />
              </a>
              {['google', 'meta', 'tiktok'].includes(item.id) && (
                <a className="row-link" href={'/tools/accounts/?channel=' + item.id}>
                  Import campaign results <ArrowRight size={17} />
                </a>
              )}
              {rate && (
                <a className="row-link" href={rate}>
                  {affiliate ? 'Review commission rates' : 'Find rates by market'}{' '}
                  <ArrowRight size={17} />
                </a>
              )}
              <a className="row-link" href={'/tools/forecast/?channel=' + item.id}>
                Estimate break-even costs <ArrowRight size={17} />
              </a>
              <a className="row-link" href={'/tools/checklist/?channel=' + item.id}>
                Check launch requirements <ArrowRight size={17} />
              </a>
              <a
                className="row-link"
                href={affiliate ? '/tools/reconcile/' : '/tools/performance/'}
              >
                {affiliate ? 'Reconcile orders' : 'Audit performance'} <ArrowRight size={17} />
              </a>
            </div>
          )}
          <div className="panel">
            <h3>Related guides</h3>
            {guides
              .filter((g) =>
                (publisher
                  ? ['pricing', 'measurement']
                  : affiliate
                    ? ['affiliate-publishing', 'measurement']
                    : ['account-setup', 'policy-review', 'first-campaign']
                ).includes(g.id),
              )
              .map((g) => (
                <a key={g.id} className="row-link" href={'/guides/' + g.id + '/'}>
                  {g.title}
                  <ArrowRight size={17} />
                </a>
              ))}
          </div>
        </aside>
      </div>
    </main>
  )
}
