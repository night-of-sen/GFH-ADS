# Publishing English advertising reports

The Ads application uses the shared [Lumière frame](lumiere.zh-CN.md). The [daily desk](https://ads.globalfacthub.com/daily-reports/) is separate from the platform comparison library. No report, video, market observation or campaign example changes the price feeds or campaign budgets.

## Public editorial intake

Only public, rights-cleared English material belongs in this public repository. Never commit account information, raw conversations, private file links, unpublished media, access tokens or internal instructions. The daily-inbox branch carries data. The main branch carries the site, verification code and approved editions. Never merge the inbox branch.

Use a unique ID such as GFH-ADS-006. A later version needs another review if a proposed file changes. Previously published editions cannot be replaced through the automated importer.

| File in daily-inbox | Content |
| --- | --- |
| `incoming/reports/GFH-ADS-NNN.json` | One plain JSON object in the exact [report format](../content/daily/GFH-ADS-005.json), language en, English video status unavailable with public_url null. Keep the original issue number. |
| `incoming/reviews/GFH-ADS-NNN.json` | Independent editorial review with issue_id, report_sha (the precise 40-character GitHub file blob SHA), english_reviewed, sources_reviewed and rights_reviewed. Each check must be true. |
| `incoming/videos/GFH-ADS-NNN.json` | An optional English video public metadata record for a specific issue. A later submission is acceptable. |
| `incoming/video-reviews/GFH-ADS-NNN.json` | Separate review with issue_id, video_sha (metadata file blob SHA), english_reviewed, rights_reviewed and content_matched, all checks true. |

Receipts bind reviews to file versions. They are workflow checks within the same repository trust boundary. A hash cannot attest to the accuracy of a claim or the identity of a reviewer.

### Evidence

Each finding names the actual market, industry and platform. Use established English names such as United Kingdom or TikTok Ads. Use Market undisclosed for an unknown geography and Market data for retail context. Never infer campaign location from a corporate address. Distinguish year-over-year changes, absolute percentages and percentage points. Use a signed JSON number, with a separate unit such as %, pp, x or an ISO currency code. Include dates, observation window, denominator, sample (null when undisclosed), publisher, article URL, source date (null when unconfirmed), limitations and implications. Keep each publication's figures in context. A test recommendation must be identifiable as an idea.

The initial [domain and path list](../scripts/verify-daily-sources.mjs) covers selected original pages from Google, TikTok, Meta, LinkedIn, Amazon, Microsoft, Tinuiti, Mastercard, the Korean trade ministry, 365 Retail, the US Census Bureau and UK ONS. Check exact allowed hosts and article paths. Use directly accessible HTTPS pages with readable numbers and units. Unsupported hosts, redirects, unresolved citations, missing values, inaccessible pages and incompatible units stop a submission. The numeric check cannot determine whether a comparison is fair. The editorial reviewer must read the original evidence, verify the signed figures and their meaning, check English clarity and determine publication rights.

### Optional public English video

Provide only issue_id, language (en), title (including the full issue ID), description, public_url, thumbnail_url, upload_date (YYYY-MM-DD), duration_seconds (integer 1–180), english_verified and publication_rights. Confirm the spoken language, subtitles, issue match and publishing rights before setting either flag. A second review is required. Use a public, embeddable YouTube watch URL with the matching i.ytimg.com high-quality thumbnail, or a publicly served fast-start MP4 with audio and a valid JPG, PNG or WebP poster on ads.globalfacthub.com or cdn.globalfacthub.com. Both self-hosted filenames must include the issue ID and EN as distinct tokens. Do not submit expiring or private URLs.

The site references approved media. It does not upload private files to a host or create third-party posts. Unverified submissions stay hidden. The reader chooses whether to load the player. Only an accepted attachment generates VideoObject metadata.

For a self-hosted movie, supply an unencrypted, non-fragmented MP4 with a front-loaded index, real audio and video sample tables and a valid poster. Use a browser-compatible encoding such as H.264 with AAC. An editor must still play the clip and verify the language, captions and rights. For YouTube, check that public playback and embedding are enabled. A replaced or unavailable attachment is flagged for review. Existing articles are retained. Readers can retry playback, open the original video or continue reading.

## Cloud operation and checks

The research task and separate review run in the cloud. GitHub Actions checks the pinned inbox twice daily at 02:47 and 08:47 UTC. The scheduled times are targets. A manual run of **Publish reviewed Ads reports** on main also picks up pending files. Only regular JSON blobs in the approved directories are parsed. No code from daily-inbox is checked out. Valid additions are staged with evidence hashes under content/receipts. Invalid or unapproved items cannot replace earlier content. Verified articles can proceed without a video.

Tests, a clean build and headless browser checks run before publication. A final path check permits only additions paired with receipts. The existing Hostinger integration deploys main. The job checks public pages after a push. A failed public check requires inspecting the deployed commit before retrying. A concurrent push can reject publication safely. Start the job again on current main after resolving a conflict. Do not force-push. Inspect the Actions job summary for pending, withheld and accepted items.

Run these checks on Node 24 with installed dependencies.

```sh
npm test
npm run build
npm run test:browser
node scripts/check-daily.mjs --live
```

The offline build validates the public JSON index, per-country and per-platform routes, HTML metadata, archive links, RSS and the sitemap. Source rechecks are isolated from normal builds. The data-only importer can be tested against a previously fetched inbox commit with `node scripts/cloud-reports.mjs <commit> --replay`. Replay reads public sources and writes no editorial files.

## Publication monitoring

Both scheduled runs check production even with an empty inbox. A missing written edition or outstanding review generates a morning warning and an afternoon failure. The first scheduled issue is GFH-ADS-006. A missing optional English movie is informational. A failed recheck of a linked movie on one of the seven latest editions is an error. No article or video is silently removed. The audit compares the accepted JSON, original submission, exact approval, source hashes and per-finding references. Retain the inbox blobs. The original three articles predate these receipts.

Run `node scripts/check-daily.mjs --live --issue GFH-ADS-006` on current main to check a specific issue, including a delayed delivery. A missing ID fails. The manual replay option on GitHub checks historic evidence without applying changes. A normal manual run processes the inbox. Review both the public check and the receipt check before marking any delivery as verified.

The [reports sitemap](https://ads.globalfacthub.com/daily-reports/sitemap.xml) lists the archive, editions and topic pages. See [Search monitoring](ads-search.md) for private reporting and access requirements.
