# LinkedIn country benchmarks

Both sources report campaigns or ad sets targeting exactly one country. The country describes targeting. An advertiser may operate in several countries, and its billing address may be elsewhere. Each source and reporting period stays separate. Avoid summing the account counts or averaging together the rates.

Both feeds export the reported account count for each observation. GlobalFactHub flags samples under 20 accounts as reference only. ZenABM's spend, impressions and clicks are exported separately for each eligible subset. The same totals can support multiple metrics.

## Kiin Labs

The [Kiin country study](https://kiin.co/research/linkedin-cpm-by-country) covers 8 September 2025 through 7 September 2026. It excludes LinkedIn Audience Network and uses ECB rates to convert account currencies to USD. Its country table reports medians across advertiser accounts. The single-image CPM, website-click CPC and CPL columns each have their own eligible account count.

The collector reads 14 CPM, 10 CPC and 6 CPL observations. A dot denotes fewer than ten eligible accounts and produces no observation. The collector checks the edition, country list, sample threshold, table headings and column coverage before accepting corrections. A new study edition requires review.

## ZenABM

The [ZenABM dashboard](https://zenabm.com/linkedin-abm-benchmarks-report) and its [published methodology](https://zenabm.com/linkedin-abm-benchmarks-report/report.md) cover B2B LinkedIn advertisers. The collector uses the dashboard's rolling 12-month data window and excludes the global row. It retains each window by its final month. Successive windows overlap.

The visible country table and the embedded `targetCountries` data must agree. For each country, the collector uses the single `report.ads` total where `month`, `bucket` and `objective` are all null. It checks the account count, rounded spend, click-through rate and costs. The minimum is five accounts. Samples with fewer than 15 accounts carry a caution.

| Metric | Recalculation |
| --- | --- |
| CPM | USD spend × 1,000 / impressions |
| All-click CPC | USD spend / clicks |
| Landing-page CPC | Landing-page subset spend / landing-page clicks |

For December 2025 through November 2026 the collector accepted 12 CPM, 12 all-click CPC and 6 landing-page CPC observations. The Netherlands landing-page subset reported $144,280.05 of spend and 7,907,215 impressions, exceeding the country totals of $138,944.56 and 7,833,998 impressions. The collector omits that subset and retains the verified all-click CPC and CPM. The same consistency check applies to every country on future refreshes.

Run `node --test test/social-evidence.test.js` to check parsing, rejection of changed source definitions, reconciliation and preservation of earlier windows.
