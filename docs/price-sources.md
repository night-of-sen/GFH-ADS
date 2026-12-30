# Price collection and release

The [rates explorer](https://ads.globalfacthub.com/tools/rates/) separates the observation period, the last successful check of a source and the first date this project observed a price. A check of a 2022 rate card in 2026 leaves it a 2022 rate card. Program terms and network figures are reported by their respective sources. Confirm current terms before committing spend.

## What the importers read

The [country cost guide](country-costs.md) covers DAO.AD, AdKit, GIET, the additional Google and TikTok studies, country selector verification and the low-volume CSV.

| Source | Published scope | Limits |
| --- | --- | --- |
| [Lebesgue](https://lebesgue.io/facebook-ads/facebook-cpm-by-country) | Facebook ecommerce CPM by country | 2026 table only. Page metadata and summary rankings are excluded. |
| [ADSUX](https://www.adsux.com/traffic-inventory) | Average winning CPC by location over the network's stated 30-day period | Excludes anonymous proxies, missing bids and zero clicks. Listed inventory clicks can differ from the denominator for CPC. See the [USD convention](https://www.adsux.com/ecommerce-ads). |
| [AppTweak](https://www.apptweak.com/en/aso-blog/apple-ads-benchmarks), [AgencyAnalytics](https://agencyanalytics.com/blog/google-ads-cost) and [Gupta Media](https://www.guptamedia.com/insights/social-media-ads-cost) | Apple Ads, Google Ads and social campaign benchmarks | See [the report-specific inclusion criteria](buyer-sources.md). Country, category and monthly breakdowns are separate. |
| [PPCmate](https://ppcmate.com/pop-push-cpm-benchmarks-by-country/) | Pop and push campaign costs | Includes country and device summaries in separate groups. |
| [Kiin Labs](https://kiin.co/linkedin-ads-benchmarks) and [LinkedIn lead report](https://kiin.co/research/linkedin-cost-per-lead-by-industry) | LinkedIn cost by audience, region and format | Coverage includes B2B audiences and lead generation. Pooled regions stay pooled. |
| [Snap public archives](https://www.snap.com/political-ads) | Political and advocacy advertising only | Per target country, account currency and start-year archive, divide total spend by total impressions and multiply by 1,000. Use positive, non-duplicate entries and at least two ads per group. Cumulative delivery can extend beyond the archive year. |
| [Remoby](https://remoby.com/traffic-chart/) | Auction CPM and impression counts for the visible markets | The operator describes a rolling 24-hour window. The exact cutoff is unknown. Only public rows are used. |
| [Yandex Direct](https://yandex.com/support/direct/en/products-cpm-campaign-frontpage/min-bid) | New-tab banner floors by billing currency and geography | Excludes VAT. Moscow and other Russian regions stay separate. The seasonal ruble table is excluded. |
| [EZmob](https://helpdesk.ezmob.com/en/article/how-high-or-low-should-i-bid-1llkllw/) | CPC and CPM bid floors by format | Three tiers, with no inferred country mapping. |
| [AdFlex](https://adflex.network/pricing) | Publisher earnings per 1,000 confirmed views | A listing reflects an offered payout. Country coverage here describes the rate card only. |
| [Amazon Brasil](https://associados.amazon.com.br/help/node/topic/GRXPHT8U84RAYDXZ) | Fixed commissions for standard product categories | Excludes special bounties and overlapping labels. Retains explicit zero rates. |
| OpenAffiliate and AdToolBench | Named commission terms, caps, payout ranges and verified dates | See [commission checks](openaffiliate.md). Review the linked operator terms before joining. |
| AppsFlyer gaming and Adapty Meta | CPI, segmentation and CPM from named report editions | The structured public transcriptions link to the reports. New quarters need a separate review. |
| US benchmarks, Ivitskiy, Triple Whale and Amazon Ads datasets | Historical prices and industry panels | Archived publisher tables and attributed CSV compilations. Corrections also update corresponding monetary cells in the original industry explorer. |
| Other versioned sources | Japan and Brazil affiliate references, media kits, bids and regional industry research | Sources include third-party transcriptions. Follow the data reference to the actual file and the publisher link to check context. The WeChat card is a February 2022 archive. |

Choose **Observed ad costs** to restrict the table to reported campaign measurements. Bid floors, rate cards, affiliate payments and publisher earnings have separate classifications. Report dates and the details of each sample matter. The optional ADSUX filter hides markets with fewer than 30 listed clicks. These prices remain in the historical record and are always excluded from estimates and country comparisons. The cutoff does not certify statistical significance.

The Lebesgue importer tries the original article and its [publisher-provided JSON](https://lebesgue.io/wp-json/wp/v2/posts/305). It verifies the article ID, publication state, edition and table. It also compares all 52 markets against two separately maintained transcriptions at [Stackranked](https://marketingtoolsranked.com/benchmarks/facebook-cpm-by-country-2026.html) and [ADS Beast](https://adsbeast.pro/benchmarks). Both reproduce the same underlying study. If coverage is incomplete, three pinned GitHub references can check 30 of the markets. A conflict removes that market's corroboration and displays a review note.

The CSV records the matching transcription and date separately from the last successful publisher check. When both publisher formats are unavailable the prior amounts stay in place, even when a transcription has changed. Only a publisher read can advance the publisher date. The dataset and historical JSON include the number of matches per reference.

## Reproduce a price

1. In [the CSV](https://ads.globalfacthub.com/tools/rates/rates.csv), retain the rate ID, reporting period, statistic, unit, evidence link and feed revision. Percentage ceilings and ranges differ from guaranteed payouts. An unspecified market remains unspecified.
2. For a Git source, open the evidence file pinned to the referenced commit. For a publisher page the live URL may change. Use the matching version of [the stored tables](https://github.com/night-of-sen/GFH-ADS/commits/main/rates/collected.json) and `rates/checks.json` at the same project commit. The digest authenticates the internal consistency of the extracted snapshot. It is not a publisher signature.
3. In Node.js, recompute the table fingerprint with `createHash('sha256').update(JSON.stringify([checks[feed].parent, collected[feed]])).digest('hex')`. The initial parent is an empty string. Identical tables reuse the fingerprint. A return to a previous price follows the intervening fingerprint.
4. Open [price history](https://ads.globalfacthub.com/tools/trends/?view=updates) for observed changes, removals and relistings. A repeat check with an unchanged price does not create a price event. Git history preserves changes to terms and sample sizes as well.

## Weekly operation

The default branch checks all sources each Monday at 04:27 UTC. The other six days use a smaller check at the same time for ADSUX and both DAO.AD CPC placements. A manual dispatch can select either scope. It uses no connected ad accounts. Run `npm run rates:refresh` for a strict local batch. Scheduled runs use `--keep-last-good` so a failed feed keeps its earlier successful date and evidence. A warning identifies the feed, and the next valid import clears the failure marker.

Unexpected schemas, currencies, implausible changes or missing records need investigation. Inspect the linked evidence before adjusting a parser. Use a new series for a changed definition. To restore a prior release, revert the associated code and data together, then run the full checks.

The job tests, builds and exercises the browser before committing generated data. Hostinger follows the repository's main branch. No data commit is needed when all published files are identical. Confirm the latest revision on the [public JSON export](https://ads.globalfacthub.com/tools/rates/index.json) after a deployment.
