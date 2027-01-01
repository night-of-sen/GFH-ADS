import React from 'react'
import {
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
  TrendingUp,
  HandCoins,
  Images,
  ShieldCheck,
  SlidersHorizontal,
  Cable,
} from 'lucide-react'

const features = [
  [
    'rates',
    'Global ad costs & commissions',
    'Find prices by country, industry and channel. Select a rate to check its source and estimate spend or earnings.',
    Globe2,
    async () => (await import('./RateExplorer.jsx')).default,
    2,
    'Global rates',
  ],
  [
    'benchmarks',
    'Ad cost benchmarks',
    'Compare historical ad costs by industry and estimate what your budget could buy. All prices are in USD.',
    ChartColumn,
    async () => (await import('./BenchmarkExplorer.jsx')).default,
    2,
    'Benchmarks',
  ],
  [
    'trends',
    'Ad cost trends',
    'Compare published advertising costs across report editions and estimate the impact on your budget. Track price changes from public sources.',
    TrendingUp,
    async () => (await import('./PriceTrends.jsx')).default,
    2,
    'Trends',
  ],
  [
    'commissions',
    'Affiliate earnings comparison',
    'Compare two offers using your approved referrals, sales and clicks. Check the payout rules before choosing a program.',
    HandCoins,
    async () => (await import('./AffiliateCompare.jsx')).default,
    2,
    'Commissions',
  ],
  [
    'creatives',
    'Competitor ad research',
    'Search public ad libraries, compare creative approaches and save references for your next test.',
    Images,
    async () => (await import('./CreativeResearch.jsx')).default,
    3,
    'Creatives',
  ],
  [
    'policy',
    'Ad policy review',
    'Check ad copy, targeting and landing page details for common risks. Review flagged items against the provider’s policies.',
    ShieldCheck,
    async () => (await import('./PolicyReview.jsx')).default,
    3,
    'Policy',
  ],
  [
    'optimize',
    'Budget optimizer',
    'Use past performance and spending limits to compare a proposed allocation with your current plan.',
    SlidersHorizontal,
    async () => (await import('./BudgetOptimizer.jsx')).default,
    3,
    'Optimize',
  ],
  [
    'accounts',
    'Ad account reports',
    'Import campaign results from Google Ads, Meta Ads or TikTok Ads. Review the numbers before sending them to an audit or budget plan.',
    Cable,
    async () => (await import('./AdAccounts.jsx')).default,
    3,
    'Accounts',
  ],
  [
    'match',
    'Channel finder',
    'Find channels for your market, product and objective. Plan a test budget and compare account requirements.',
    MapPin,
    async () => (await import('./Match.jsx')).default,
    0,
    'Find channels',
  ],
  [
    'forecast',
    'Budget forecast',
    'Model sales, leads or affiliate commissions. Find the click price you can afford before funding a test.',
    Calculator,
    async () => (await import('./PlanningTools.jsx')).Forecast,
    0,
    'Forecast',
  ],
  [
    'tracking',
    'Tracking links',
    'Build campaign links in bulk or check existing URLs for missing tags, conflicts and copied click IDs.',
    Link2,
    async () => (await import('./PlanningTools.jsx')).Tracking,
    0,
    'Tracking',
  ],
  [
    'checklist',
    'Launch checklist',
    'Check eligibility, creative, billing and measurement against a channel or a saved campaign brief.',
    ClipboardCheck,
    async () => (await import('./Checklist.jsx')).default,
    0,
    'Checklist',
  ],
  [
    'performance',
    'Performance audit',
    'Bring campaign totals or a CSV. Compare spend, conversion costs, return and budget pacing.',
    ChartNoAxesCombined,
    async () => (await import('./Performance.jsx')).default,
    1,
    'Performance',
  ],
  [
    'reconcile',
    'Order reconciliation',
    'Match store orders against ad and affiliate claims. Find duplicate credit and differences in value.',
    Scale,
    async () => (await import('./Reconcile.jsx')).default,
    1,
    'Orders',
  ],
  [
    'experiment',
    'A/B test review',
    'Compare two conversion rates after a randomized test. Inspect uncertainty before shifting spend.',
    FlaskConical,
    async () => (await import('./PlanningTools.jsx')).Experiment,
    1,
    'A/B test',
  ],
  [
    'research',
    'Research & sources',
    'Explore public project documentation and the advertiser reports that informed these tools.',
    BookOpen,
    async () => (await import('./Research.jsx')).default,
    1,
    'Sources',
  ],
].map(([slug, title, description, Icon, load, group, short]) => ({
  href: '/tools/' + slug + '/',
  title,
  description,
  Icon,
  load,
  group,
  short,
}))

export const toolPages = {
  '/tools/': {
    title: 'Ad tools',
    load: async () => (await import('./ToolHub.jsx')).default,
    description:
      'Research ads, prepare a launch and improve performance. You choose when to connect an account.',
  },
  ...Object.fromEntries(features.map((t) => [t.href, t])),
}

export function loadTool(path) {
  return toolPages[path]?.load()
}

export default function Tools({ Page, ...props }) {
  const { path } = props
  const { title, description } = toolPages[path]
  return (
    <main className="wrap workshop">
      {path !== '/tools/' && (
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
        <h1>{path === '/tools/' ? <>Ad <em>tools</em></> : title}</h1>
        <p>{description}</p>
      </div>
      <Page {...props} features={features} />
    </main>
  )
}
