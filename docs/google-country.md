# Google Ads country reports and Chilean Meta lead costs

The weekly refresh reads public HTML tables from the [country adapters](../scripts/google-country.mjs). The reporting period belongs to the source. The refresh date is a separate record of when the page was checked. Each row retains its original currency.

| Source | Scope and interpretation |
| --- | --- |
| [AdKit](https://adkit.so/resources/how-much-do-google-ads-cost) | September 2026 Search CPC by audience country and six US sectors. The parser checks the heading immediately before each table because the worldwide and US sectors have the same column names. Account medians require at least ten advertisers per cell. |
| [Scaley AI](https://scaleyai.com/google-ads-benchmarks) | Google product clicks for single-market stores. Only the country table is used. The publisher converts spending to USD with a fixed exchange rate. The Shopping group can contain Demand Gen product ads. |
| [Marktech](https://www.marktech.tech/blog/benchmark-google-ads-brasil/) | Keyword Search CPC and CPM for Brazilian accounts, including device medians. Search is click-billed. The CPM expresses incurred spend per thousand impressions. |
| [1stplace.pl](https://1stplace.pl/raporty/benchmark-google-ads/) | Median CPC across 105 Polish agency accounts with at least 200 clicks and PLN 1,000 in spend per account. Each published sector has at least five accounts. The overall figure includes accounts outside the published industry groups. |
| [PremiumAds](https://premiumads.pl/premiumblog/benchmark-koszt-konwersji-google-ads-polska/) | The Polish portfolio's click-weighted CPC and the median campaign's CPC are distinct measures. The second requires at least 100 clicks per campaign. |
| [Piotr Ożóg](https://www.piotrozog.pl/blog/ile-kosztuje-reklama-w-google/) | Ten examples from managed Polish search accounts. The source discloses no account count for each sector. |
| [Prezart](https://prezart.sk/google-ads-benchmark-slovensko-2026/) | Eight accounts targeting Slovakia. The detailed methodology specifies 4 November through 3 December 2026, covering Black Friday. |
| [Peter Kocúr](https://peterkocur.sk/kolko-stoji-reklama-na-google/) | Six examples of Slovak campaigns for different client businesses. |
| [SEM Manager](https://semmanager.es/cpc-coste-por-lead-google-ads-por-sector/) | Spanish user clicks, 72 lead acquisition accounts. CPL requires lead activity. The study excludes contact button clicks. |
| [Csabai Online Marketing](https://csabaionlinemarketing.hu/google-ads-benchmark/) | Hungarian ecommerce accounts. Only seven provide overall CPC and six provide Performance Max CPC. |
| [Muller y Pérez](https://agencia.mulleryperez.cl/investigacion/estudio-performance-marketing-chile-2026) | The Chilean report covers 2024 through part of Q1 2026. It appeared on 3 March 2026 without an exact observation cutoff. The agency describes averages over the middle half of the portfolio and reports CPL separately for Google and Meta across 15 sectors. The adapter omits keyword-calibrated CPC and blended acquisition costs. |
| [Talyco](https://www.talyco.io/blog/media/observatoire-cout-google-ads-france-2026/) | France portfolio sector averages and monthly Search CPC. The number of active accounts changes each month. |

Geography can refer to an audience, a store's market or the reporting portfolio. Use the source notes before comparing countries. Samples can overlap. Do not sum their account counts or treat small agency samples as national averages.

Run `node --test test/google-country.test.js` for offline checks. When a table changes, confirm the publication period, sample filters, currency and metric definitions before revising its adapter. Preserve previous editions where the period changes.
