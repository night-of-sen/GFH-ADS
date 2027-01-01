# GlobalFactHub Ads

The English directory and campaign tools are built as static pages for ads.globalfacthub.com. The browser handles filtering, planning, calculations and CSV imports without credentials. Optionally run the Node server for on-demand, read-only reporting from authorized ad accounts. No tool can publish ads or update provider budgets.

## Development

See the [Lumière UI guide](docs/lumiere.zh-CN.md) for the shared navigation, tool templates, 3D fallback and responsive checks. After building, run `node scripts/check-lumiere.mjs` to verify local links and the shared site frame.

Use Node.js 22.12 or later for the site. Use Node.js 24.5 or later for the public feed refresh.

```sh
npm ci
npm test
npm run dev
```

For a production build, run `npm run build` and verify it with `npm run preview`. The build generates icons, license notices, page HTML, a sitemap, a 404 document and the reports feed. To host at the designated subdomain, serve the contents of `dist/` from its web root. All asset and directory URLs start at the root.

Each tool has a loader in `src/Tools.jsx`. The HTML generator and the browser use the same loader for each path. During development and builds, `scripts/assets.mjs` generates a small link index for channel profiles. Restart the dev server to regenerate that index after changing source data. Keep the full price tables out of directory imports.

The build checks rendered routes, internal targets, the sitemap, indexing tags and price exports. After a build, run `npx playwright install --only-shell chromium` once and `npm run test:browser` to check all tool routes, country comparisons, deep links and recovery from failed script downloads. Set `CHROMIUM_PATH` to an existing Chromium executable to skip the browser download. The checks run in GitHub Actions on pull requests, pushes to main and scheduled rate refreshes.

## Research, review and optimization

- Use `/tools/creatives/` to open public ad libraries with the supported search fields. Record verified links, observations and optional local thumbnails. Compare two to four references and start a test brief from a creative pattern. The tool does not crawl libraries or estimate competitor performance.
- Use `/tools/policy/` or **Review policy** on a saved brief for English copy checks, audience and URL warnings and a manual review list. Rules in `src/policyRules.js` and `src/policyReview.js` cover selected risks. Verify the cited guidance, language, market and actual media before launch. Update the editorial rules as policies change.
- Use `/tools/accounts/` to try a fictional report or import from authorized Google Ads, Meta Ads or TikTok Ads accounts when configured. Search for comparable campaigns. Filters apply to all totals, CSV rows, audits and optimizer transfers. Confirm that Google conversion value measures sales revenue before including it in ROAS.
- Use `/tools/optimize/` to allocate a budget from an account report, an audit, a CSV or manual inputs. Use one period, currency and outcome definition. Group by channel or use one complete row per campaign. The model ranks the estimated marginal return in three spending bands, with adjustable discounts for sparse data and incremental spend. It respects locks, minimums, caps, change limits, new-channel limits and an optional marginal ROAS floor. Review unallocated funds, missing evidence and the cautious scenario before acting.

### Optional account service

Follow [the operator guide](docs/ad-accounts.md) for credentials, scopes, Hostinger Node hosting, HTTPS callbacks and provider tests. After building, run `npm start` for a single-process server on `127.0.0.1:3000`. Without provider credentials, the tools remain available in local analysis mode. The browser test suite intercepts provider consent pages and tests the complete flow using synthetic responses. Verify production apps and consent separately.

Run `npm run package:node` with the `zip` command installed to generate a standalone `GFH-Ads-Node.zip`. Unpack it into a private Node application directory. Use `server/index.mjs` as the entry point. It serves the built site and account API without npm dependencies. For static hosting, publish only the contents of `dist/`.

## Campaign workflow

1. Use `/tools/match/` to compare up to three profiles for one target country and objective. Product and audience preferences rank matching profiles using editorial rules in `src/match.js`. The tool shows which criteria apply. Market examples do not establish account eligibility. An optional total test budget funds one pick by default. Enter a minimum per test to divide the budget across up to three matching channels. Flat-fee, sponsorship or custom-only profiles need quotes and receive no daily allocation. Daily amounts round down to the currency's minor unit. The unallocated remainder stays visible. No bids or charges are submitted.
2. On `/tools/forecast/`, select the revenue model and replace the sample assumptions. Use the same currency for every cost and value. The calculator does not convert currencies or fetch live bids.
3. Generate a brief from the shortlist, forecast or channel profile. The planner replaces the source, medium and campaign tags for ads and preserves approved affiliate links. Check links in `/tools/tracking/` and use the original URL for signed destinations.
4. Save a brief explicitly to keep its notes, destination and checklist in browser storage. Reopen it from `/tools/`. Changes to the brief reset its checks. Review all settings and approve delivery in the provider portal.
5. Choose **Audit spend** on a saved paid campaign to load the planned currency, spend and duration. Enter elapsed days and actual results in `/tools/performance/`. Upload only one reporting period and one currency. Leave missing outcomes blank.
6. Use `/tools/reconcile/` to compare the store ledger with platform and affiliate claims. Use pseudonymous order IDs, with one order total per ID and one claim per channel per order. This checks overlap and discrepancies. It cannot estimate incremental lift.
7. Review a randomized fixed-horizon test at `/tools/experiment/`. Enter unique visitors and converters. The approximation is unavailable for sparse outcomes.

## Data and maintenance

The campaign and order CSV tools process data in browser memory. Saved creative references use `gfh-creative-library-v1`. Their CSV backups exclude thumbnails. Do not include customer details or credentials. Saved briefs use `gfh-campaigns-v1` and bookmarks use `gfh-bookmarks`. Local storage is specific to the browser and origin. Clearing site data removes these records. Transferring a report temporarily uses `gfh-report-in-transit` in this tab’s session storage. The destination removes it on read and rejects transfers older than two minutes. Interrupted transfers can remain until cleared. See `/guides/account-data/` for deletion instructions.

If a different tab has already saved edits to a brief, review the latest version or save your changes as a new brief. The check detects stale drafts but browser storage cannot guarantee atomic simultaneous writes. Review the selected click metric when importing platform exports. Where Meta provides both link clicks and all clicks, the audit uses link clicks.

The five `data-*.json` files contain channel profiles. Update `guides.json` and `reports.json` for editorial pages. Rebuild to refresh `/reports/index.json`. The feed has no automatic connection to a private chat. Keep unique slugs, valid country codes and working official links. Tests check schema and internal references. Reconfirm provider terms and market eligibility separately.

See `/tools/research/` for primary sources and [the Chinese research memo](docs/advertiser-research.zh-CN.md) for the product rationale.

## Ad cost trends and affiliate earnings

- `/tools/trends/` compares US search, Meta lead and Meta traffic campaigns using complete, consecutive editions from `benchmarks.json`. Matching requires the same industry, objective, network, market, statistic and monetary measure. Years indicate the published edition. The chart shows each sample period and flags overlapping Meta dates. CSV exports retain source references and license details.
- `/tools/trends/?view=updates` displays the change log in `rates/history.json`, also published under `/tools/trends/history.json`. The source history bundle loads on demand. Each successful refresh updates the check date. Only an initial observation, changes in amount, bounds or statistic, removal, or relisting create an event. Effective dates may be earlier. Historical corrections can update a published rate without reflecting new market activity. A price needs more than one observation to show movement. Keep all previous revisions and commit history with the feed snapshots and checks. The build verifies all current feed observations against the log.
- Feed reminders appear after 14 days without a check. Affiliate program terms carrying an exact check date receive a reminder after 90 days. Both thresholds are display rules and do not establish a contractual expiration.
- `/tools/commissions/` compares two published offers. Both use the same approved event and click counts. One period of gross earnings is modeled. Percentage commissions use the entered eligible sale and currency. Fixed payouts use the program currency. No exchange rate is assumed. The tool applies the caps, tiers and assumptions shown beside each example. A single explicit minimum in the same currency can trigger a shortfall note. Actual withdrawals depend on account balance, validation, reversals and program rules.
- Public offer IDs can be shared in the `rate` and `other` parameters. Scenario inputs stay out of the address bar. Where verified, `trackingWindow`, `payoutMinimum` and `payoutSchedule` are editorial fields extracted from the pinned OpenAffiliate program records referenced in `rates/commissions.json`. The AdToolBench feed can also supply explicit cookie or tracking durations in its terms. Unknown or conflicting conditions remain unspecified.

## Ad cost benchmarks

The directory, relevant channel profiles and reports point to `/tools/benchmarks/`. Visitors can look up industries across datasets, change the edition, sort the industry table, calculate a budget or target volume, and download the selected report or all data. A selected CPC can start a USD forecast. All other forecast inputs start as examples. To compare an audit, choose a channel or row and confirm that the market, attribution window and metric definitions match.

`benchmarks.json` holds historical USD observations. The build also publishes this file at `/tools/benchmarks/index.json`. The refresh job synchronizes the monetary columns and their evidence links. Review new editions and non-monetary metrics separately. The report year identifies the edition. The period identifies when the data was collected. Keep each source, objective, geography and time window separate. Place the preferred edition first for each channel. Only include an overall row when reported. Keep missing values absent and preserve numeric precision. Use percentages in percentage points (6.64 means 6.64%), ROAS as a multiple and CPM per 1,000 impressions.

Each dataset records the report link, public table used, sample size when known, method and limitations. For the 2025 and 2026 US search, Meta traffic and Meta lead datasets, 386 industry values were checked against four archived publisher pages linked in the data. The 2026 median and sample details use supplementary method notes. Other datasets rely on public transcriptions. Overall and industry samples may differ. Do not infer a CPC from purchase rates or combine publisher samples. The panel mainly covers Eastern Europe, and its 2026 edition covers only half the year. The US search figures combine Google and Microsoft. The site compares editions only for the same industry in comparable series. Consecutive Meta editions have overlapping dates.

Selected data from [Ivitskiy Ads Lab, Google Ads Benchmarks 2026](https://ivitskiy.com/blog/en/google-ads-benchmarks-2026/) and [Luckee, amazon-ppc-benchmarks](https://github.com/LuckeeAI/amazon-ppc-benchmarks) is adapted under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Category names and columns are normalized. Source links and credit travel with each applicable CSV row. See the individual publishers for terms on other data.

## Global ad costs and commissions

Open `/tools/rates/` to filter by category, region, market, industry, channel, pricing unit and placement. The page exports the current selection. The production build creates the full `/tools/rates/rates.csv` and `/tools/rates/index.json` with source records and feed metadata. The older industry explorer remains at `/tools/benchmarks/`. Its monetary observations are also included in the global table. Count each price once across both views.

Selecting a row adds its `rate_id` to the address as `?rate=...`. The link follows the offer across price corrections and row reordering. A retired offer triggers a warning. Keep dataset IDs stable for corrections and use a new ID for a new edition. Distinguish tiers in each row's `format`. Local ad prices can be compared across countries only within the same dataset, channel, industry, format, unit, currency, period and statistic. Quantities entered in the calculator stay out of the URL.

- Prices retain their original currency. Commission percentages apply to eligible sales for a single commission period. Payouts use qualifying events. Confirm order approval, refunds, tiers, caps and settlement windows with the operator.
- Country filtering includes only that exact market. Geographic bundles, global totals and unknown markets stay separate. The region selector uses editorial country groupings. For a published bundle, choose **Regions & pooled markets** and its exact market name.
- Apple Ads reports downloads and taps for subscription apps. CPI uses attributed installs from distinct sources. App genres and markets are crossed only where the publisher broke them out together. The older Tencent card is for historical comparisons.
- The original paid, commission, traffic and install files seed the first migration. The live datasets use the four original feed files and `rates/collected.json`. Use a new dataset ID for a new edition. Existing studies accept corrections to the same observation period only.
- AdFlex lists publisher earnings per thousand confirmed views. Keep that category separate from the advertiser costs when quoting market coverage. Listed territories do not imply observed traffic. Only published market rows count toward country totals. Never infer countries from currencies, tiers or affiliate signup pages.

### Refresh and release

Read the [country cost and small-sample guide](docs/country-costs.md) for the public advertiser sources, survey periods, exclusion rules and CSV fields. The monthly country selector runs in an isolated Chromium session. Set `CHROMIUM_PATH` to use an installed browser or install the Playwright browser below.

Run these commands in the repository root using Node 24.5 or later.

```sh
npm ci
npx playwright install --only-shell chromium
npm run rates:refresh
npm test
npm run build
```

The job reads public HTTPS tables and GitHub archives. No advertiser credentials are needed. GitHub files are pinned to the same commit within each feed. The optional `RATES_GITHUB_TOKEN` is sent only to the GitHub API to increase the request limit in Actions. Direct tables use a SHA-256 digest of the previous digest and the exact parsed group array. See [the data verification guide](docs/price-sources.md).

| Generated file | Input and limitations |
| --- | --- |
| `rates/adapty.json` | [Adapty Apple Ads](https://github.com/adaptyteam/apple-ads-benchmarks) 2026 edition, 2025 campaign data. Refreshes publisher corrections within this edition. Review new editions before changing the adapter. The MIT notice accompanies the data. |
| `rates/affiliate-feed.json` | [AdToolBench](https://adtoolbench.com/) affiliate commission data, adapted from [tools.csv](https://github.com/adtoolbench/ai-ad-tools-dataset) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Retains dated, parseable rates and terms. |
| `rates/ethicalads.json` | [EthicalAds](https://github.com/readthedocs/ethicalads.io) base CPM matrix before discounts. The adapter reads a data literal without executing remote code. |
| `rates/spots.json` | [Awesome Ad Spots](https://github.com/atharvtathe/awesome-ad-spots) selected public sponsored posts, placements and packages. New placements require a pricing rule in the adapter. |

New adapters write to `rates/collected.json` by feed. [OpenAffiliate eligibility and manual review](docs/openaffiliate.md) describes the per-program evidence checks, supported commission formulas and remaining exceptions.

`rates/checks.json` records the latest successful checks. Strict local refresh rejects the whole batch on failure. CI uses `--keep-last-good` to preserve a previously validated feed on network, parsing or pricing errors. The site flags failed checks without advancing the successful date. Missing datasets, currency changes, loss of more than 10% of rows or changes beyond fourfold in either price bound require review. Corrupt local archives and an outage affecting all sources stop publication. A caught file replacement failure triggers rollback from staged backups. After an abrupt interruption, check the working tree against the last verified commit before retrying. Tests and the production build must pass before CI commits updated snapshots.

`.github/workflows/refresh-rates.yml` checks all sources on Mondays at 04:27 UTC. On other days at 04:27 UTC it checks the public ADSUX, DAO.AD Push and DAO.AD In Page CPC tables. Run `npm run rates:refresh -- --inventory` locally for that subset. Manual runs from the default branch use the full pipeline unless `inventory_only` is selected. Both modes run the test suite, build and browser checks before committing verified JSON files. Each successful build saves the complete web root as the **GlobalFactHub-Ads** artifact. The published site changes when the new build is deployed. A standalone HTML download or manually uploaded ZIP remains a snapshot.
