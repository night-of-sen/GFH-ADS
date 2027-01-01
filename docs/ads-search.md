# Ads search monitoring

The public job checks the Ads site every Monday at 01:17 UTC. It reads the [reports sitemap](https://ads.globalfacthub.com/daily-reports/sitemap.xml), the site sitemap, robots.txt, the written editions, navigation, RSS, topic links and structured data. This checks discovery paths. Only a Google URL inspection can establish the stored index state.

## Private metrics

The Google step stays disabled until configured. No Google reports, tokens or private workbook links belong in this public repository. Run on main in the Ads repository only. The scheduled workflow has no repository write permission.

1. Use the dedicated [Ads URL-prefix property](https://search.google.com/search-console?resource_id=https%3A%2F%2Fads.globalfacthub.com%2F). A verified parent owner can also inspect individual Ads URLs in the existing browser session. A separate automated identity should only have access to the Ads property. Do not grant it access to the entire domain.
2. Use an authorized Google Cloud project with the Search Console and Sheets APIs. If available, configure an Ads-only GA4 property with Analytics Data API access. The collector does not install tracking code.
3. Use [GitHub OIDC and Google Workload Identity Federation](https://github.com/google-github-actions/auth). Restrict the provider and impersonation binding to the repository owner ID, repository ID, main branch and the exact ads-search.yml workflow. Limit allowed events to schedule and workflow_dispatch. Give the reporting service identity read access to Ads search data, optional GA4 Viewer and edit access to the single private workbook. Do not upload a service account key. Obtain approval for any new access before configuring it.
4. Set the Actions secrets ADS_GCP_PROVIDER, ADS_GCP_ACCOUNT and ADS_PRIVATE_SHEET_ID. ADS_GA4_PROPERTY is an optional numeric property ID. The Google job requests short-lived credentials. Keep credentials, raw results and reports out of build artifacts and logs.
5. Run **Ads private search metrics** manually. Confirm the Google job ran and check the private workbook. A skipped job or a successful public probe provides no proof of API access. If Google access fails, inspect authorization, API quotas, selected property and workbook permissions before retrying. Retain previous weeks.

The private workbook has two data tabs, 周报 (week ending, start, checked, page count, indexed, impressions, clicks, CTR, organic sessions, status, findings, actions) and 页面明细 (week ending, start, checked, type, name, URL, index state, impressions, clicks, CTR, position, sessions, GSC status, GA status, notes). The first cell in each header is 周末日期. Use literal ISO date text. Keys are the week ending and, for details, the canonical URL. Unknowns stay blank. A rerun can complete missing rows and fill a technical-only summary while preserving editorial notes.

## Interpretation

Use a stable Friday–Thursday window ending four days before the Monday run. [Web search results](https://developers.google.com/webmaster-tools/v1/searchanalytics/query) use Pacific dates and final data. Compare with the preceding seven days. Page totals cover returned rows only. Missing rows are unknown. CTR uses total clicks divided by total impressions. Position is weighted by impressions. The [inspection API](https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect) gives a snapshot on the date checked. Recent stories and topic hubs get priority, with up to 240 inspections per week and rotating coverage for older pages. Show the denominator and unknowns.

GA4 reports Organic Search sessions by landing page filtered to the Ads hostname. Property dates can differ from Search Console. Never treat clicks as sessions. Thresholded, sampled or truncated GA4 results require review. A low CTR prompt uses a minimum of 100 impressions, a top-ten position and CTR under 2%. These thresholds guide editorial review and do not predict rankings.
