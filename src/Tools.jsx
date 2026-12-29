import RateExplorer from './RateExplorer'
import { marketCount } from './rates.js'
import React, { useState } from 'react'
import {
  ArrowRight,
  ClipboardCheck,
  Link2,
  Scale,
  Calculator,
  ChartColumn,
  Globe2,
  MapPin,
  ChartNoAxesCombined,
  FlaskConical,
  BookOpen,
  Plus,
} from 'lucide-react'
import { byId, country } from './catalog'
import { Mark } from './ui'
import Match from './Match.jsx'
import Performance from './Performance.jsx'
import Reconcile from './Reconcile.jsx'
import { Forecast, Experiment, Tracking } from './PlanningTools'
import Checklist, { checksFor } from './Checklist'
import Research from './Research'
import BenchmarkExplorer from './BenchmarkExplorer'
import { studies } from './benchmarks.js'

const groups = ['Before launch', 'Running campaigns']
const features = [
  [
    'rates',
    'Global ad costs & commissions',
    'Find prices by country, industry and channel. Select a rate to check its source and estimate spend or earnings.',
    Globe2,
    RateExplorer,
    2,
    'Global rates',
  ],
  [
    'benchmarks',
    'Ad cost benchmarks',
    'Compare historical ad costs by industry and estimate what your budget could buy. All prices are in USD.',
    ChartColumn,
    BenchmarkExplorer,
    2,
    'Benchmarks',
  ],
  [
    'match',
    'Channel finder',
    'Shortlist channels for your market and objective. Compare pricing models, account requirements and restrictions.',
    MapPin,
    Match,
    0,
    'Find channels',
  ],
  [
    'forecast',
    'Budget forecast',
    'Model sales, leads or affiliate commissions. Find the click price you can afford before funding a test.',
    Calculator,
    Forecast,
    0,
    'Forecast',
  ],
  [
    'tracking',
    'Tracking links',
    'Build campaign links in bulk or check existing URLs for missing tags, conflicts and copied click IDs.',
    Link2,
    Tracking,
    0,
    'Tracking',
  ],
  [
    'checklist',
    'Launch checklist',
    'Check eligibility, creative, billing and measurement against a channel or a saved campaign brief.',
    ClipboardCheck,
    Checklist,
    0,
    'Checklist',
  ],
  [
    'performance',
    'Performance audit',
    'Bring campaign totals or a CSV. Compare spend, conversion costs, return and budget pacing.',
    ChartNoAxesCombined,
    Performance,
    1,
    'Performance',
  ],
  [
    'reconcile',
    'Order reconciliation',
    'Match store orders against ad and affiliate claims. Find duplicate credit and differences in value.',
    Scale,
    Reconcile,
    1,
    'Orders',
  ],
  [
    'experiment',
    'A/B test review',
    'Compare two conversion rates after a randomized test. Inspect uncertainty before shifting spend.',
    FlaskConical,
    Experiment,
    1,
    'A/B test',
  ],
  [
    'research',
    'Research & sources',
    'Explore public project documentation and the advertiser reports that informed these tools.',
    BookOpen,
    Research,
    1,
    'Sources',
  ],
].map(([slug, title, description, Icon, Page, group, short]) => ({
  href: '/tools/' + slug + '/',
  title,
  description,
  Icon,
  Page,
  group,
  short,
}))

export const toolPages = {
  '/tools/': {
    title: 'Ad tools',
    description: 'Plan a launch or check results. Your campaign data stays in this browser.',
  },
  ...Object.fromEntries(features.map((t) => [t.href, t])),
}

function Campaigns({ campaigns, plan }) {
  const [deleting, confirmDelete] = useState('')
  return (
    <section className="panel wk-campaigns">
      <div className="wk-row">
        <h2>My campaign briefs</h2>
        <button className="outline" onClick={() => plan()}>
          <Plus size={16} />
          New brief
        </button>
      </div>
      <p className="wk-note">
        Generate a brief and choose “Save brief on this device” to keep it here with its checklist.
        Clearing browser data removes saved briefs.
      </p>
      {campaigns.error && <p role="alert">{campaigns.error}</p>}
      {campaigns.list.map((row) => {
        const item = byId.get(row.channel)
        const tasks = checksFor(item, row.fields.goal)
        return (
          <article className="wk-row wk-campaign" key={row.id}>
            <div className="identity">
              <Mark item={item} />
              <div>
                <h3>{row.fields.name}</h3>
                <p className="wk-note">
                  {item.name} · {country(row.fields.country)} · {row.fields.goal} ·{' '}
                  {tasks.filter(([key]) => row.checks[key]).length}/{tasks.length} checked
                </p>
              </div>
            </div>
            <div className="actions">
              {deleting === row.id ? (
                <>
                  <button className="outline" onClick={() => confirmDelete('')}>
                    Cancel
                  </button>
                  <button
                    className="outline"
                    onClick={() => {
                      campaigns.remove(row.id)
                      confirmDelete('')
                    }}
                  >
                    Confirm deletion
                  </button>
                </>
              ) : (
                <>
                  <a className="outline" href={'/tools/checklist/?draft=' + row.id}>
                    Checklist
                  </a>
                  {row.fields.budget ? (
                    <a className="outline" href={'/tools/performance/?draft=' + row.id}>
                      Audit spend
                    </a>
                  ) : (
                    <a className="outline" href="/tools/reconcile/">
                      Review orders
                    </a>
                  )}
                  <button className="outline" onClick={() => plan(item, row.fields, row.id)}>
                    Edit brief
                  </button>
                  <button className="text-button" onClick={() => confirmDelete(row.id)}>
                    Delete
                  </button>
                </>
              )}
            </div>
          </article>
        )
      })}
    </section>
  )
}

export default function Tools(props) {
  const { path } = props
  const { title, description, Page } = toolPages[path]
  return (
    <main className="wrap workshop">
      {Page && (
        <nav aria-label="Ad tools" className="wk-nav">
          <a href="/tools/">All tools</a>
          {features.map((t) => (
            <a key={t.href} href={t.href} aria-current={path === t.href ? 'page' : undefined}>
              {t.short}
            </a>
          ))}
        </nav>
      )}
      <div className="wk-head">
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {Page ? (
        <Page {...props} />
      ) : (
        <>
          <div className="rate-entries">
            <a href="/tools/rates/" className="panel bench-entry">
              <Globe2 size={30} />
              <div>
                <h2>Global ad costs &amp; commissions</h2>
                <p className="wk-note">
                  Browse rates for {marketCount} countries and territories, app installs, affiliate
                  payouts and niche placements.
                </p>
              </div>
              <ArrowRight size={20} />
            </a>
            <a href="/tools/benchmarks/" className="panel bench-entry">
              <ChartColumn size={30} />
              <div>
                <h2>Ad cost benchmarks</h2>
                <p className="wk-note">
                  Explore {studies.length} datasets across paid search, Meta, TikTok and Amazon.
                  Estimate click, lead and purchase costs by industry.
                </p>
              </div>
              <ArrowRight size={20} />
            </a>
          </div>
          {groups.map((label, i) => (
            <section key={label} className="wk-group">
              <h2>{label}</h2>
              <div className="wk-grid">
                {features
                  .filter((t) => t.group === i)
                  .map(({ href, title, description, Icon }) => (
                    <a key={href} href={href} className="panel wk-card">
                      <div className="wk-row">
                        <Icon size={25} />
                        <ArrowRight size={18} />
                      </div>
                      <h3>{title}</h3>
                      <p>{description}</p>
                    </a>
                  ))}
              </div>
            </section>
          ))}
          <Campaigns {...props} />
        </>
      )}
    </main>
  )
}
