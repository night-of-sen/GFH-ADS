# Advertiser cost reports

The weekly reader checks three public reports. An unchanged observation keeps its original reporting period. Changes to the two fixed editions require review when the publisher replaces a sample, heading, country list or edition. A failed read must never substitute a zero or a guessed price.

| Publisher | Scope | Rates at first import |
| --- | --- | ---: |
| [AppTweak](https://www.apptweak.com/en/aso-blog/apple-ads-benchmarks) | Apple Ads in 2025 | 255 |
| [AgencyAnalytics](https://agencyanalytics.com/blog/google-ads-cost) | Google Ads country and industry tables from 2025 | 40 |
| [Gupta Media](https://www.guptamedia.com/insights/social-media-ads-cost) | Paid social and video advertising, January 2024 through December 2025 | 167 |

## Reading the figures

AppTweak supplies median Apple Ads costs. Its Campaign Manager sample covers 38 markets. Each market has search results CPI and CPM for four placements. Only seven countries have explicit search results CPT. The US category and campaign-type tables use a separate advertiser population. Never combine those observations into a country-by-industry estimate.

AgencyAnalytics supplies averages by country as of October 2025 and by industry as of February 2025. The reader keeps the two reporting dates separate. It imports CPC and CPM only. Conversions in the original report can include leads, purchases and other events.

Gupta Media supplies monthly average CPM for Meta, TikTok, Snapchat and YouTube. Where available, CPC represents link clicks alone. The publisher gives no country breakdown for these series. All four overlap from January 2024. Later published months can be added automatically. The February 2024 Meta click-cost cell is ambiguous and its adjacent click-through rate uses a dollar sign. The reader retains the CPM and omits that click cost pending a source correction.

## Rechecking a change

Match the source URL, report period, table caption, metric, market and placement to the stored record. Check the exact dollar amount in the referenced row. Run the offline parser tests with `node --test test/buyer-feeds.test.js` before refreshing the sources.
