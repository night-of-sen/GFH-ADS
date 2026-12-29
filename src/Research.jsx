import React from 'react'
import { External } from './ui'

const projects = [
  [
    'Google Ads Python client',
    'googleads/google-ads-python/blob/main/examples/basic_operations/add_campaigns.py',
    'Create a search campaign with a budget and network settings. The example starts paused so targeting and creative can be checked first.',
  ],
  [
    'Google for WooCommerce',
    'woocommerce/google-listings-and-ads',
    'Connect a product feed and Performance Max campaigns to a store. Product eligibility and account linking are separate checks.',
  ],
  [
    'Google Analytics Demos & Tools',
    'googleanalytics/ga-dev-tools/blob/main/src/pages/campaign-url-builder/index.tsx',
    'Build tagged links to distinguish campaign traffic. A separate event is needed to measure a purchase.',
  ],
  [
    'Dub',
    'dubinc/dub',
    'Short links and conversion tracking. Shortening and attribution require a working redirect and event setup.',
  ],
  [
    'Google Ads API Report Fetcher',
    'google/ads-api-report-fetcher',
    'Run reusable reporting queries and write results for analysis. API access is required for live imports.',
  ],
  [
    'Matomo',
    'matomo-org/matomo',
    'Follow campaigns, goals and ecommerce activity on the destination site. Compare orders with ad reports.',
  ],
  [
    'Umami',
    'umami-software/umami',
    'Analyze acquisition, behavior and conversions. Confirm how your deployment classifies paid traffic.',
  ],
  [
    'GrowthBook',
    'growthbook/growthbook',
    'Define experiment metrics and compare variants. Its open core and commercial features have separate licensing.',
  ],
  [
    'Meridian',
    'google/meridian',
    'Model marketing mix and explore allocation with historical data. A single campaign report is insufficient.',
  ],
  [
    'Robyn',
    'facebookexperimental/Robyn',
    'Estimate response curves and explore budget allocations through marketing mix modeling. Results depend on the model and inputs.',
  ],
  [
    'Revive Adserver',
    'revive-adserver/revive-adserver',
    'Serve and measure campaigns on publisher inventory. Useful for direct placements managed by a publisher.',
  ],
  [
    'Prebid.js',
    'prebid/Prebid.js',
    'Run publisher-side header bidding auctions. This serves a different purpose from an advertiser buying portal.',
  ],
  [
    'Meta Business SDK',
    'facebook/facebook-nodejs-business-sdk',
    'Manage campaigns and access reporting with an authorized app. This publicly visible SDK has a platform-specific license.',
  ],
]
const cases = [
  [
    'Before launch',
    '2021-03-09',
    'plausible/analytics/discussions/822',
    'Will tagged links measure my sales?',
    'A new advertiser planning Facebook and Google campaigns asked whether UTM codes alone could track sales. Check the arrival URL and test the purchase event separately.',
    'tracking',
    'Check tracking links',
  ],
  [
    'Before launch',
    '2021-06-15',
    'woocommerce/google-listings-and-ads/issues/786',
    'Is the budget in the right currency?',
    'A relayed merchant report described a daily amount entered in dollars but shown in rubles. The cause was unconfirmed. Read back account currency and total spend before approval.',
    'forecast',
    'Model a budget',
  ],
  [
    'Before launch',
    '2023-07-01',
    'woocommerce/google-listings-and-ads/issues/2005',
    'Which items should enter the feed?',
    'A merchant with thousands of products wanted to exclude ineligible categories before syncing. Review restrictions and confirm the eligible subset in the destination account.',
    'checklist',
    'Review requirements',
  ],
  [
    'Before launch',
    '2025-01-27',
    'meta/facebook-python-business-sdk/issues/692',
    'Does this creative work with my objective?',
    'An advertiser reported a rejected booking call to action in a dynamic sales creative. Test the combination of objective, format and placement in the actual account.',
    'checklist',
    'Review creative',
  ],
  [
    'Before launch',
    '2026-08-25',
    'woocommerce/google-listings-and-ads/issues/3734',
    'Can we ship to every advertised market?',
    'A merchant reported successful shipping sync for only 13 of 20 intended markets. Check feed and shipping eligibility independently of channel audience reach.',
    'match',
    'Compare channels',
  ],
  [
    'Running campaigns',
    '2024-05-10',
    'matomo-org/matomo/issues/22204',
    'Can I compare traffic and spend?',
    'A feature request summarized demand for Google Ads costs and click-through rates alongside site reporting. Start with aligned dates and one currency.',
    'performance',
    'Audit campaign totals',
  ],
  [
    'Running campaigns',
    '2025-02-23',
    'umami-software/umami/issues/3264',
    'Why is paid search missing?',
    'An advertiser saw different channel classifications in two analytics tools for the same campaign. Inspect source, medium and each reporting system’s rules.',
    'tracking',
    'Inspect existing links',
  ],
  [
    'Running campaigns',
    '2025-06-06',
    'matomo-org/matomo/issues/23349',
    'How can I find duplicate conversions?',
    'A request for transaction IDs in exports highlighted the need to connect credited conversions with original orders. Use a stable order reference across systems.',
    'reconcile',
    'Reconcile orders',
  ],
  [
    'Running campaigns',
    '2025-06-11',
    'facebookexperimental/Robyn/issues/1279',
    'Why do cost and return figures differ?',
    'A model user reported different efficiency estimates at comparable spend. Separate modeled returns from observed revenue and recompute blended metrics from totals.',
    'performance',
    'Review calculations',
  ],
  [
    'Running campaigns',
    '2026-03-10',
    'woocommerce/google-listings-and-ads/issues/3290',
    'Did a variant reach the purchase event?',
    'A store reported item IDs that did not match the product feed. Compare the variant identifiers in a test order with those actually sent.',
    'checklist',
    'Verify a test order',
  ],
  [
    'Running campaigns',
    '2026-10-07',
    'matomo-org/matomo/issues/25458',
    'Why are orders missing in site analytics?',
    'A practitioner saw Meta-attributed visits but no corresponding ecommerce orders in one report. Compare order IDs and attribution windows before drawing conclusions.',
    'reconcile',
    'Compare claims',
  ],
]
export default function Research() {
  return (
    <div className="wk-research">
      <section className="panel wk-pane">
        <h2>What existing software can do</h2>
        <p>
          These public repositories informed the workflows. They include open-source, open-core and
          platform-specific projects. Check each license and self-hosting terms before adopting
          code. The tools on this site run locally and have no live connection to these services.
        </p>
        {projects.map(([name, url, body]) => (
          <article key={name}>
            <External href={'https://github.com/' + url}>{name}</External>
            <p>{body}</p>
          </article>
        ))}
        <External href="https://github.com/facebook/facebook-nodejs-business-sdk/blob/main/LICENSE">
          Meta SDK license
        </External>
      </section>
      <section className="panel wk-pane">
        <h2>What advertisers reported</h2>
        <p>
          We reviewed individual GitHub discussions, bug reports and feature requests. This sample
          favors merchants and technical users. Cases show what to check, not how often a problem
          occurs or whether it persists. The recommended actions are our interpretation.
        </p>
        {['Before launch', 'Running campaigns'].map((group) => (
          <section key={group}>
            <h3>{group}</h3>
            {cases
              .filter((r) => r[0] === group)
              .map(([, date, url, title, body, path, link]) => (
                <article key={url}>
                  <h4>{title}</h4>
                  <p>{body}</p>
                  <div className="actions">
                    <External href={'https://github.com/' + url}>
                      {date} · #{url.split('/').at(-1)}
                    </External>
                    <a className="external" href={'/tools/' + path + '/'}>
                      {link}
                    </a>
                  </div>
                </article>
              ))}
          </section>
        ))}
      </section>
    </div>
  )
}
