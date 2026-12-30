# Archived LinkedIn and ChatGPT Ads evidence

These records describe individual advertisers or agency case studies. Every group has `archived` and `referenceOnly` set. A weekly refresh checks whether the source has changed. The dates and targeting boundaries of the original campaign stay attached to each observation.

## LinkedIn Ads

### Japan

[IT Communications](https://www.it-comm.co.jp/case/202410201500) published a case study on 20 October 2024 about a manufacturer adapting a document ad for domestic delivery in Japan. The collector reads the approximate CPL from the results section and converts units of ten thousand yen to JPY. The publisher provides neither a campaign date nor the number of leads. The record uses the publication date with an explicit qualification.

### Czechia

The [Effie case study](https://www.effie.cz/vysledky-effie/rocnik-2022/budeme-si-rozumet/) identifies experienced developers in Prague, Brno and Plzeň as the main target. On [page 8 of ANT studio's report](https://www.effie.cz/app/uploads/2022/11/siemensvyvojar.cz-reportkampanezabrezen-cerven2022.pdf#page=8), the March–June 2022 LinkedIn dashboard shows EUR 1,341.43 and 1,318,597 impressions. CPM uses that ratio multiplied by 1,000. The 635 clicks imply a different CPC from the narrative, so the feed excludes CPC.

The dashboard is a manually reviewed image. The weekly job verifies the SHA-256 of the complete report and blocks changes until review. Before accepting a new revision, confirm the target, dates, currency, spend and delivery against the dashboard and reconcile the surrounding text.

## ChatGPT Ads

- [Synter](https://synterai.com/blog/chatgpt-ads-real-data) exported its own account on 11 June 2026. The US test started on 2 June and the four other countries started on 7 June. Both windows end on 10 June. Each country must reconcile its CPC and CPM with actual spend, impressions and clicks to the nearest cent. The five countries must also sum to the published account totals. The Australian CTR is shown as 0.17% for 10 clicks on 5,714 impressions. The collector uses the underlying counts and publishes only the reconciled costs.
- [Zoopa](https://zoopa.es/en/geo-ai-visibility/chatgpt-ads-experiment-1124-euros/) tested four ads during 5–15 October 2026. The collector checks the targeting and results tables together. It reconciles both the worldwide total and the Spain subtotal. Only the latter supplies CPC and CPM. The three Spain campaigns spent EUR 807.63 across 628 clicks and 79,640 impressions. Analytics sessions play no role in the calculations.

Run `node --test test/linkedin-more.test.js` to check campaign scope, dates, currency, rejection of changed evidence and cost calculations.
