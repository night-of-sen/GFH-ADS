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

[DAO.AD](https://dao.ad/traffic-volumes/) reports average prices paid during the previous 24 hours. Collect [push](https://dao.ad/traffic-volumes/), [in-page](https://dao.ad/traffic-volumes/?adFormat=inpage), [popunder](https://dao.ad/traffic-volumes/?adFormat=pops) and [video](https://dao.ad/traffic-volumes/?adFormat=video) separately, across platforms and categories. Push and in-page use CPC. Popunder and video use CPM. The operator publishes [billing currency information](https://wiki.dao.ad/books/billing/page/currencies-fees-exchange-rates). Its impression count cannot confirm click volume. Maximum prices are used only to check the published mean.

The importer checks the placement, headers, country identity, UTC timestamp, unit, price, row count and maximum. It rejects reports more than seven days old, future dates and regressing timestamps. A change above four times or below one quarter of the previous price puts that cell on hold with its original report date. The new observation stays in the pending field of the JSON export. Held prices cannot serve as comparisons. More than 10% on hold fails the entire placement. A later in-range observation releases a hold.

[MyBid’s chart guide](https://help.mybid.io/advertising-guides/traffic-chart-how-to-find-launchable-segments) defines its volumes as estimates and prices as bids. Neither qualifies here.

## Public platform reports

- [AdKit’s monthly dashboard](https://adkit.so/benchmarks) reports USD account medians and quartiles. The platform’s reported country breakdown determines the market. LinkedIn member locations can be approximate. Each advertiser has equal weight. The publisher suppresses metrics below ten advertisers. A country CPC based on 10–19 advertisers is marked as an early sample and excluded from the calculator and peer comparisons. This count measures advertisers, not clicks.
- Global monthly series remain pooled. A second importer uses an isolated Playwright session to select public country reports for Google, Meta, TikTok and LinkedIn. It verifies the completed month, USD, platform, visible country selection, table caption, country-specific sample, column order and repeated quartile values. An unfiltered server response or an inactive tab may show a global or previous table. Mismatches never create country rows. Zeroes below display precision and suppressed observations remain absent.
- Each country price links to the exact report filters. The current country confirmation date is exported separately. A same-day rerun reuses verified markets and rechecks the selector. The next weekly run revisits all available options. Older monthly editions retain their original dates. Failed checks retain the last validated snapshot with a warning. The weekly job runs serially and allows extra time for page rendering.
- [AdKit’s September Meta report](https://adkit.so/resources/how-much-do-facebook-ads-cost) publishes mixed-placement country CPC and CPM. [GIET](https://gietworldwide.com/ghana-facebook-instagram-ads-benchmarks-2026/) reports campaigns run by Ghanaian businesses in GHS. The audience location was not specified. The Chilean portfolio publishes separate Meta and Google lead prices.
- The [Google country report notes](google-country.md) document whether a study covers audience location, a store market or an agency portfolio. The [TikTok study notes](tiktok-country.md) identify historical samples and the original tables for spend and clicks. Neither report dates nor historical currencies are advanced on refresh.

For an individual observation use its source link, dataset ID and feed revision from [the JSON export](https://ads.globalfacthub.com/tools/rates/index.json). The source check date describes retrieval, not campaign delivery. When definitions or report editions change, review the published methodology before adapting the parser.
