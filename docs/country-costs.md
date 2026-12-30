# Country-level advertiser costs

The [price explorer](https://ads.globalfacthub.com/tools/rates/) exposes the publisher, report period, currency, measurement basis, source check and revision. Use **Observed ad costs** for auction and campaign observations. Select a market before comparing numbers. Bid floors, suggested bids, publisher earnings and commissions are outside this comparison. No ad account is needed.

## Small inventory samples

[ADSUX](https://www.adsux.com/traffic-inventory) describes winning CPC over a trailing 30-day window. Its inventory click count may use a different cutoff. The limit of 30 is a product safeguard. It cannot establish the statistical significance of a price.

- Every positive inventory row retains the published CPC and listed clicks. Below 30 clicks the price remains visible, with no budget estimate or cross-country comparison. If the next validated count reaches 30 the safeguard lifts automatically. It returns if volume falls again.
- The price history records changes to inventory separately. It never adds clicks from overlapping reports or different networks. Zero-click cells have no supported winning price.
- [Download the low-volume CSV](https://ads.globalfacthub.com/tools/rates/low-volume.csv) for one row per flagged market. Placement means and account medians have separate columns. Empty cells mean no accepted comparison. A CPM can describe the same market but cannot establish CPC without a matching click count. No blended rate is computed.
- The [complete CSV](https://ads.globalfacthub.com/tools/rates/rates.csv) distinguishes listed inventory clicks, clicks in a published campaign, impressions, advertiser samples and reported spend. Check the period and source URL before using an observation. The table digest identifies the parsed data revision. The Git history preserves those snapshots.
- If the latest reports have CPM only, the explorer can show the most recent archived AdKit CPC for that country separately. The CSV keeps that observation in the archived columns. It never contributes to current CPC coverage or enables a budget estimate.

## Other network placements

DAO.AD describes daily impressions as estimated volume. These counts go in `estimated_daily_impressions` in the CSV. The campaign delivery column `sample_impressions` stays empty for this source. A second, undated push table on the operator's account site lacks a verifiable cutoff and is excluded.

The daily collector selects the [Push placement explicitly](https://dao.ad/traffic-volumes/?adFormat=push) because the unfiltered landing page can lag behind. It keeps the original URL as the feed identifier. The source link on each price points to its selected report.

Country membership changes with daily traffic. An absent country retains its last observation as an archive. Its old price is excluded from the latest CPC count, the calculator and peer comparisons. The small-sample export shows the archived placement under separate columns for seven days. The complete export retains the observation and the first missing report date. If over 10% of previously listed countries disappear, the importer requires a second matching view from the same publisher with all-device and all-category filters. Both views must match on report time and every parsed row. A same-edition loss or a loss above 25% blocks the update. A retained price with a fourfold change remains on hold even if both views agree.

[DAO.AD](https://dao.ad/traffic-volumes/) reports average prices paid during the previous 24 hours. Collect [push](https://dao.ad/traffic-volumes/), [in-page](https://dao.ad/traffic-volumes/?adFormat=inpage), [popunder](https://dao.ad/traffic-volumes/?adFormat=pops) and [video](https://dao.ad/traffic-volumes/?adFormat=video) separately, across platforms and categories. Push and in-page use CPC. Popunder and video use CPM. The operator publishes [billing currency information](https://wiki.dao.ad/books/billing/page/currencies-fees-exchange-rates). Its impression count cannot confirm click volume. Maximum prices are used only to check the published mean.

The importer checks the placement, headers, country identity, UTC timestamp, unit, price, row count and maximum. It rejects reports more than seven days old, future dates and regressing timestamps. A change above four times or below one quarter of the previous price puts that cell on hold with its original report date. The new observation stays in the pending field of the JSON export. Held prices cannot serve as comparisons. More than 10% on hold fails the entire placement. A later in-range observation releases a hold.

[MyBid’s chart guide](https://help.mybid.io/advertising-guides/traffic-chart-how-to-find-launchable-segments) defines its volumes as estimates and prices as bids. Neither qualifies here.

## Public platform reports

The weekly job checks Google and Meta for 14 priority markets and adds new markets with limited CPC evidence. It checks TikTok and LinkedIn across their available country menus. [French Saint Martin](https://adkit.so/benchmarks?period=2026-12&platform=google&country=MF) uses MF. Dutch Sint Maarten uses SX. [Anguilla](https://adkit.so/benchmarks?period=2026-12&platform=google&country=AI) uses AI. Locations and campaign periods remain distinct.

### CPC evidence for small markets

The [CPC evidence CSV](https://ads.globalfacthub.com/tools/rates/cpc-watch.csv) follows AG, AI, BM, GF, KN, LC, MF, SC, SX, TC, VC, VI, WS and YT even when their inventory changes. The other six days of the week check ADSUX and both DAO.AD CPC placements so a short-lived price can enter the history before the next full sweep. The ADSUX count remains a single observation. Missing rows, held prices and suppressed CPC cells have blank prices in this export. A dash in the country timeline means the table was unavailable or unverified. A “No CPC” link points to a country report where CPM was available but CPC could not be verified.

For a market with no eligible current platform median, the explorer can show one earlier completed month per platform from the last six full calendar months. The code requires a published sample of at least 20 advertisers, keeps the original quartiles, and favors the newest eligible month. The six-month limit is a display rule. These references stay archived, never contribute to current coverage and cannot be used in the calculator. Months can contain the same advertisers. There is no combined mean, click count or inferred unique account count.

The initial archive checks earlier months in descending order and prioritizes markets without a qualifying month. The regular monthly refresh preserves old editions. Source checks remain separate from delivery periods. The daily inventory job leaves all other verification dates alone.

The CSV exposes the feed revision and, where available, a separate SHA-256 evidence digest. For AdKit countries the latter hashes the normalized rendered table text. For daily inventory it hashes the text of the public table body after removing tags and collapsing whitespace. For a pinned PDF it hashes the entire file. The digest supports a comparison to the same snapshot. The source can publish new data at the same URL.

The month-to-date feed uses the selected platform's visible USD date range. It requires the first day of the current month, a cutoff within the last seven days, and matching country, platform and period throughout the table. Each platform can report through a different day. All provisional observations are for reference only. Neither the calculator nor cross-country comparisons use them. Empty or suppressed cells stay empty. A later missing cell retains the last verified date in the archive.

The complete CSV exports `reporting_window`, `reported_through`, `provisional` and quartiles. The small-sample CSV separates current-month medians in columns such as `google_mtd_cpc_median_usd`. Its `separate_cpc_reference_only` flag indicates when all CPC alternatives are early or provisional. Historical Facebook survey columns document campaign spend and link clicks separately. The survey has no effect on the current coverage count. A source retrieval date does not change the underlying campaign dates.

### Additional cost evidence

- [LinkedIn studies](social-evidence.md) report single-country targeting. Each metric uses its own eligible account count and spend base.
- [TikTok and government campaign reports](tiktok-evidence.md) include individual campaigns and retain original currencies.
- [Facebook recruitment campaigns](meta-survey.md) report the costs of a 2022 survey. These archived observations have no budget calculator.
- [Additional TikTok campaigns](tiktok-more.md) distinguish link clicks, destination clicks and attributed orders.
- [LinkedIn and ChatGPT Ads campaigns](linkedin-more.md) include approximate costs and small samples. Their individual campaign results are reference only.

### Collection and source checks

- [AdKit’s monthly dashboard](https://adkit.so/benchmarks) reports USD account medians and quartiles. The platform’s reported country breakdown determines the market. LinkedIn member locations can be approximate. Each advertiser has equal weight. The publisher suppresses metrics below ten advertisers. A country CPC based on 10–19 advertisers is marked as an early sample and excluded from the calculator and peer comparisons. This count measures advertisers, not clicks.
- Global monthly series remain pooled. A second importer uses an isolated Playwright session to select public country reports for Google, Meta, TikTok and LinkedIn. It verifies the completed month, USD, platform, visible country selection, table caption, country-specific sample, column order and repeated quartile values. An unfiltered server response or an inactive tab may show a global or previous table. Mismatches never create country rows. Zeroes below display precision and suppressed observations remain absent.
- Each country price links to the exact report filters. The current country confirmation date is exported separately. A same-day rerun reuses verified markets and rechecks the selector. The next weekly run revisits all available options. Older monthly editions retain their original dates. Failed checks retain the last validated snapshot with a warning. The weekly job runs serially and allows extra time for page rendering.
- [AdKit’s September Meta report](https://adkit.so/resources/how-much-do-facebook-ads-cost) publishes mixed-placement country CPC and CPM. [GIET](https://gietworldwide.com/ghana-facebook-instagram-ads-benchmarks-2026/) reports campaigns run by Ghanaian businesses in GHS. The audience location was not specified. The Chilean portfolio publishes separate Meta and Google lead prices.
- The [Google country report notes](google-country.md) document whether a study covers audience location, a store market or an agency portfolio. The [TikTok study notes](tiktok-country.md) identify historical samples and the original tables for spend and clicks. Neither report dates nor historical currencies are advanced on refresh.

For an individual observation use its source link, dataset ID and feed revision from [the JSON export](https://ads.globalfacthub.com/tools/rates/index.json). The source check date describes retrieval, not campaign delivery. When definitions or report editions change, review the published methodology before adapting the parser.
