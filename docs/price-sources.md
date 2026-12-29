# Price collection and release

The [rates explorer](https://ads.globalfacthub.com/tools/rates/) separates the observation period, the last successful check of a source and the first date this project observed a price. A check of a 2022 rate card in 2026 leaves it a 2022 rate card. Program terms and network figures are reported by their respective sources. Confirm current terms before committing spend.

## What the importers read

| Source | Published scope | Limits |
| --- | --- | --- |
| [Lebesgue](https://lebesgue.io/facebook-ads/facebook-cpm-by-country) | Facebook ecommerce CPM by country | 2026 table only. Page metadata and summary rankings are excluded. |
| [Remoby](https://remoby.com/traffic-chart/) | Auction CPM and impression counts for the visible markets | The operator describes a rolling 24-hour window. The exact cutoff is unknown. Only public rows are used. |
| [Yandex Direct](https://yandex.com/support/direct/en/products-cpm-campaign-frontpage/min-bid) | New-tab banner floors by billing currency and geography | Excludes VAT. Moscow and other Russian regions stay separate. The seasonal ruble table is excluded. |
| [EZmob](https://helpdesk.ezmob.com/en/article/how-high-or-low-should-i-bid-1llkllw/) | CPC and CPM bid floors by format | Three tiers, with no inferred country mapping. |
| [AdFlex](https://adflex.network/pricing) | Publisher earnings per 1,000 confirmed views | A listing reflects an offered payout. Country coverage here describes the rate card only. |
| [Amazon Brasil](https://associados.amazon.com.br/help/node/topic/GRXPHT8U84RAYDXZ) | Fixed commissions for standard product categories | Excludes special bounties and overlapping labels. Retains explicit zero rates. |
| OpenAffiliate and AdToolBench | Named commission terms, caps, payout ranges and verified dates | See [commission checks](openaffiliate.md). Review the linked operator terms before joining. |
| AppsFlyer gaming and Adapty Meta | CPI, segmentation and CPM from named report editions | The structured public transcriptions link to the reports. New quarters need a separate review. |
| US benchmarks, Ivitskiy, Triple Whale and Amazon Ads datasets | Historical prices and industry panels | Archived publisher tables and attributed CSV compilations. Corrections also update corresponding monetary cells in the original industry explorer. |
| Other versioned sources | Japan and Brazil affiliate references, media kits, bids and regional industry research | Sources include third-party transcriptions. Follow the data reference to the actual file and the publisher link to check context. The WeChat card is a February 2022 archive. |

If the Lebesgue page cannot be checked, three versioned public transcriptions provide secondary checks for 30 markets. The CSV records matching evidence and its date separately. A discrepancy requires review. These checks never replace a publisher amount or advance its check date.

## Reproduce a price

1. In [the CSV](https://ads.globalfacthub.com/tools/rates/rates.csv), retain the rate ID, reporting period, statistic, unit, evidence link and feed revision. Percentage ceilings and ranges differ from guaranteed payouts. An unspecified market remains unspecified.
2. For a Git source, open the evidence file pinned to the referenced commit. For a publisher page the live URL may change. Use the matching version of [the stored tables](https://github.com/night-of-sen/GFH-ADS/commits/main/rates/collected.json) and `rates/checks.json` at the same project commit. The digest authenticates the internal consistency of the extracted snapshot. It is not a publisher signature.
3. In Node.js, recompute the table fingerprint with `createHash('sha256').update(JSON.stringify([checks[feed].parent, collected[feed]])).digest('hex')`. The initial parent is an empty string. Identical tables reuse the fingerprint. A return to a previous price follows the intervening fingerprint.
4. Open [price history](https://ads.globalfacthub.com/tools/trends/?view=updates) for observed changes, removals and relistings. A repeat check with an unchanged price does not create a price event. Git history preserves changes to terms and sample sizes as well.

## Weekly operation

The default branch runs the refresh workflow each Monday at 04:27 UTC. A manual dispatch runs the same pipeline. It uses no connected ad accounts. Run `npm run rates:refresh` for a strict local batch. Scheduled runs use `--keep-last-good` so a failed feed keeps its earlier successful date and evidence. A warning identifies the feed, and the next valid import clears the failure marker.

Unexpected schemas, currencies, implausible changes or missing records need investigation. Inspect the linked evidence before adjusting a parser. Use a new series for a changed definition. To restore a prior release, revert the associated code and data together, then run the full checks.

The job tests, builds and exercises the browser before committing generated data. Hostinger follows the repository's main branch. No data commit is needed when all published files are identical. Confirm the latest revision on the [public JSON export](https://ads.globalfacthub.com/tools/rates/index.json) after a deployment.
